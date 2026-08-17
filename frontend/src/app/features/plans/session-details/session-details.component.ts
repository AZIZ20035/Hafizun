import { Component, OnInit, OnDestroy, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, finalize } from 'rxjs/operators';
import { PlanService } from '../services/plan.service';
import { QuranMetadataService } from '../services/quran-metadata.service';
import { MutashabihatService } from '../services/mutashabihat.service';
import { ThemeService } from '../../../core/services/theme.service';
import { RecitationSessionService, SessionConfig } from '../../../core/services/recitation-session.service';
import { RecitationApiError } from '../../../core/services/recitation-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { SidebarService } from '../../../core/services/sidebar.service';
import {
  GetPlanDetailsResponse,
  PlanMemorizationSession,
  PlanItemStatus,
  ReviewType,
  PlanStatus,
  TaskRecitationResultData,
} from '../models/plan.models';
import { SurahMetadata } from '../models/plan-wizard.models';
import { CompletedSessionViewComponent } from '../components/completed-session-view/completed-session-view.component';
import {
  checkSessionGating,
  getAbsenceBalanceInfo,
  AbsenceBalanceInfo,
  SessionGatingResult,
} from '../utils/egypt-date.util';
import {
  GetPageMutashabihatResponse,
  PageMutashabihatState,
  AyahMutashabihat,
  PhraseMutashabihat,
  SimilarOccurrence,
} from '../models/mutashabihat.models';

/** A single phrase flattened with its parent ayah context */
export interface FlatPhrase {
  phrase: PhraseMutashabihat;
  surahNameArabic: string;
  surahNumber: number;
  ayahNumber: number;
  ayahTextArabic: string;
  pageNumber: number;
}

/** Page-grouped mutashabihat container for sidebar categorization */
export interface PageGroupedPhrases {
  pageNumber: number;
  surahNumber?: number;
  surahNameArabic: string;
  isExpanded: boolean;
  items: {
    flatIndex: number;
    phrase: FlatPhrase;
  }[];
}

export interface OccurrenceModalData {
  surahNameArabic: string;
  ayahNumber: number;
  ayahTextArabic: string;
  phraseTextArabic?: string;
  pageNumber?: number;
}

export type SessionViewMode = 'summary' | 'mutashabihat' | 'mic-check';

@Component({
  selector: 'app-session-details',
  standalone: true,
  imports: [CommonModule, RouterLink, CompletedSessionViewComponent],
  templateUrl: './session-details.component.html',
  styleUrls: ['./session-details.component.css'],
})
export class SessionDetailsComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly planService = inject(PlanService);
  public readonly themeService = inject(ThemeService);
  private readonly quranMetadataService = inject(QuranMetadataService);
  private readonly mutashabihatService = inject(MutashabihatService);
  private readonly sessionService = inject(RecitationSessionService);
  private readonly toast = inject(ToastService);
  public readonly sidebarService = inject(SidebarService);

  planId: string | null = null;
  sessionId: string | null = null;

  plan: GetPlanDetailsResponse | null = null;
  session: PlanMemorizationSession | null = null;
  surahsMetadata: SurahMetadata[] = [];
  taskResultData: TaskRecitationResultData | null = null;
  isLoadingResult = false;

  // Inside view mode: 'summary' (Session Details) | 'mutashabihat' | 'mic-check'
  viewMode: SessionViewMode = 'summary';

  // Old page-based state (kept for spec compatibility)
  pagesState: PageMutashabihatState[] = [];

  // Flat phrase list & selection
  flatPhrases: FlatPhrase[] = [];
  pageGroupedPhrases: PageGroupedPhrases[] = [];
  selectedPhraseIndex = 0;
  showMicCheck = false;

  // Selected occurrence for ultra-clear modal inspection
  selectedOccurrenceModal: OccurrenceModalData | null = null;

  isLoading = true;
  error: string | null = null;
  sessionNotFound = false;
  isFullscreenMode = false;
  isStartingSession = false;

  // Microphone Check State
  isTestingMic = false;
  micAudioLevel = 0;
  micErrorMessage: string | null = null;
  micPermissionState: 'idle' | 'testing' | 'granted' | 'denied' | 'success' = 'idle';

  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private animFrameId: number | null = null;

  // ─── Lifecycle ──────────────────────────────────────────────────────────────

  ngOnInit(): void {
    this.planId = this.route.snapshot.paramMap.get('planId');
    this.sessionId = this.route.snapshot.paramMap.get('sessionId');

    // Collapse the sidebar if open so mutashabihat has full comfortable room
    if (this.sidebarService.expanded()) {
      this.sidebarService.collapse();
    }

    if (this.planId && this.sessionId) {
      this.loadSessionData(this.planId, this.sessionId);
    } else {
      this.error = 'معرّف الخطة أو الجلسة غير صالح.';
      this.isLoading = false;
    }
  }

  ngOnDestroy(): void {
    this.stopMicTest();
    if (typeof document !== 'undefined') {
      document.body.classList.remove('session-fullscreen-active');
    }
    if (!this.isStartingSession) {
      this.exitNativeFullscreen();
    }
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.selectedOccurrenceModal) {
        this.closeOccurrenceModal();
      } else if (this.viewMode !== 'summary') {
        this.goToSummaryView();
      }
    }
  }

  openOccurrenceModal(data: OccurrenceModalData): void {
    this.selectedOccurrenceModal = data;
  }

  closeOccurrenceModal(): void {
    this.selectedOccurrenceModal = null;
  }

  // ─── Full-screen Sub-view Navigation ───────────────────────────────────────

  goToSummaryView(): void {
    this.viewMode = 'summary';
    this.showMicCheck = false;
  }

  goToMutashabihatView(): void {
    this.viewMode = 'mutashabihat';
    this.showMicCheck = false;
    if (this.flatPhrases.length === 0 && this.session?.pages) {
      this.initAndFlatten(this.session.pages);
    }
  }

  goToMicCheckView(): void {
    this.viewMode = 'mic-check';
    this.showMicCheck = true;
  }

  // ─── Data Loading ────────────────────────────────────────────────────────────

  loadSessionData(planId: string, sessionId: string): void {
    this.isLoading = true;
    this.error = null;
    const queryTaskType = this.route.snapshot.queryParams['taskType'] as string | undefined;
    const queryRecitationResultId = this.route.snapshot.queryParams['recitationResultId'] as string | undefined;

    forkJoin({
      planRes: this.planService.getPlanById(planId),
      metadata: this.quranMetadataService.getQuranMetadata().pipe(
        catchError((err) => {
          console.error('Failed to load Quran metadata:', err);
          return of({ surahs: [], juzs: [] });
        })
      ),
    }).subscribe({
      next: ({ planRes, metadata }) => {
        const isSuccess = planRes.isSuccess ?? planRes.success;
        if (isSuccess && planRes.data) {
          this.plan = planRes.data;
          this.surahsMetadata = metadata?.surahs || [];

          let found = (planRes.data.memorizationSessions || []).find(
            (s) => s.sessionId === sessionId || 
                   s.recitationResult?.id === sessionId ||
                   (s as any).recitationResultId === sessionId ||
                   (queryRecitationResultId && (s.recitationResult?.id === queryRecitationResultId || (s as any).recitationResultId === queryRecitationResultId))
          );

          if (!found && (planRes.data.memorizationSessions || []).length > 0) {
            const completedMems = (planRes.data.memorizationSessions || []).filter(
              (s) => s.status === PlanItemStatus.Completed || !!s.completedAt || !!s.recitationResult
            );
            if (completedMems.length > 0) {
              found = completedMems[0];
            }
          }

          if (found) {
            this.session = found;
            const actualTaskId = found.sessionId || sessionId;
            const isCompleted = found.status === PlanItemStatus.Completed || (found.status as any) === 'Completed' || (found.status as any) === 2 || !!found.completedAt || !!found.recitationResult;
            if (isCompleted) {
              this.isLoadingResult = true;
              this.planService.getTaskResult(actualTaskId, 'NewMemorization').pipe(
                catchError((err) => {
                  console.warn('Could not fetch task recitation result:', err);
                  return of(null);
                }),
                finalize(() => {
                  this.isLoadingResult = false;
                })
              ).subscribe((res) => {
                if (res && (res.isSuccess ?? (res as any).success) && res.data) {
                  this.taskResultData = res.data;
                  if (res.data.recitationResult) {
                    this.session!.recitationResult = res.data.recitationResult;
                  }
                  if (res.data.taskCompletedAt) {
                    this.session!.completedAt = res.data.taskCompletedAt;
                  }
                  if (res.data.report || res.data.recitationResult?.report) {
                    this.session!.report = res.data.report || res.data.recitationResult?.report;
                  }
                }
              });
            } else {
              this.initAndFlatten(found.pages || []);
            }
          } else {
            let foundReview = (planRes.data.reviewTasks || []).find(
              (t) => t.taskId === sessionId || 
                     t.recitationResult?.id === sessionId ||
                     (t as any).recitationResultId === sessionId ||
                     (queryRecitationResultId && (t.recitationResult?.id === queryRecitationResultId || (t as any).recitationResultId === queryRecitationResultId))
            );

            if (!foundReview && (planRes.data.reviewTasks || []).length > 0) {
              const completedRevs = (planRes.data.reviewTasks || []).filter(
                (t) => t.status === PlanItemStatus.Completed || !!t.completedAt || !!t.recitationResult
              );
              if (completedRevs.length > 0) {
                foundReview = completedRevs[0];
              }
            }

            if (foundReview) {
              const actualTaskId = foundReview.taskId || sessionId;
              this.session = {
                sessionId: actualTaskId,
                orderIndex: foundReview.orderIndex || 1,
                pages: (foundReview.pages as any) || [],
                status: foundReview.status || PlanItemStatus.Completed,
                completedAt: foundReview.completedAt,
                recitationResult: foundReview.recitationResult,
                report: foundReview.report
              };

              const taskType = queryTaskType || (foundReview.reviewType === ReviewType.FarReview ? 'FarReview' : 'NearReview');
              this.isLoadingResult = true;
              this.planService.getTaskResult(actualTaskId, taskType).pipe(
                catchError((err) => {
                  console.warn('Could not fetch task recitation result:', err);
                  return of(null);
                }),
                finalize(() => {
                  this.isLoadingResult = false;
                })
              ).subscribe((res) => {
                if (res && (res.isSuccess ?? (res as any).success) && res.data) {
                  this.taskResultData = res.data;
                  if (res.data.recitationResult) {
                    this.session!.recitationResult = res.data.recitationResult;
                  }
                  if (res.data.taskCompletedAt) {
                    this.session!.completedAt = res.data.taskCompletedAt;
                  }
                  if (res.data.report || res.data.recitationResult?.report) {
                    this.session!.report = res.data.report || res.data.recitationResult?.report;
                  }
                }
              });
            } else {
              // Attempt to load as a historical completed session directly via getTaskResult (auto-detects type)
              this.isLoadingResult = true;
              const resolvedType = queryTaskType || 'NewMemorization';
              this.planService.getTaskResult(sessionId, resolvedType).pipe(
                catchError((err) => {
                  console.warn('Could not fetch historical task recitation result:', err);
                  return of(null);
                }),
                finalize(() => {
                  this.isLoadingResult = false;
                })
              ).subscribe((res) => {
                if (res && (res.isSuccess ?? (res as any).success) && res.data) {
                  this.taskResultData = res.data;
                  this.session = {
                    sessionId: res.data.taskId || sessionId,
                    orderIndex: 1,
                    pages: res.data.pages || [],
                    status: PlanItemStatus.Completed,
                    completedAt: res.data.taskCompletedAt,
                    recitationResult: res.data.recitationResult,
                    report: res.data.report || res.data.recitationResult?.report || (res.data as any).latestReport
                  };
                } else {
                  this.sessionNotFound = true;
                  this.error = 'لم يتم العثور على جلسة الحفظ المحددة في هذه الخطة.';
                  this.isLoading = false;
                }
              });
            }
          }
          this.isLoading = false;
        } else {
          this.error = planRes.message || 'تعذر تحميل تفاصيل الخطة.';
          this.isLoading = false;
        }
      },
      error: (err) => {
        console.error('Failed to load plan data:', err);
        this.error = 'تعذر تحميل تفاصيل الخطة. يرجى التحقق من اتصالك بالإنترنت.';
        this.isLoading = false;
      },
    });
  }

  private initAndFlatten(pages: number[]): void {
    if (!pages || pages.length === 0) {
      this.flatPhrases = [];
      this.pageGroupedPhrases = [];
      this.isLoading = false;
      return;
    }

    const requests = pages.map((pageNum) =>
      this.mutashabihatService.getPageMutashabihat(pageNum).pipe(
        catchError((err) => {
          console.error(`Error loading mutashabihat for page ${pageNum}:`, err);
          return of({ success: false, isSuccess: false, data: null, message: 'Error' });
        })
      )
    );

    forkJoin(requests).subscribe({
      next: (responses) => {
        const allFlat: FlatPhrase[] = [];

        pages.forEach((pageNum, idx) => {
          const res = responses[idx];
          const isSuccess = res?.isSuccess ?? res?.success;
          const data: GetPageMutashabihatResponse | null = isSuccess ? res.data : null;

          if (data && data.ayahs) {
            for (const ayah of data.ayahs) {
              if (ayah.phrases && ayah.phrases.length > 0) {
                for (const phrase of ayah.phrases) {
                  allFlat.push({
                    phrase,
                    surahNameArabic: ayah.surahNameArabic,
                    surahNumber: ayah.surahNumber,
                    ayahNumber: ayah.ayahNumber,
                    ayahTextArabic: ayah.ayahTextArabic,
                    pageNumber: pageNum,
                  });
                }
              }
            }
          }
        });

        this.flatPhrases = allFlat;
        this.buildPageGroupedPhrases();
        this.selectedPhraseIndex = 0;
        this.isLoading = false;
      },
      error: (err) => {
        console.error('Error fetching mutashabihat pages:', err);
        this.flatPhrases = [];
        this.pageGroupedPhrases = [];
        this.isLoading = false;
      },
    });
  }

  private buildPageGroupedPhrases(): void {
    const pageMap = new Map<number, {
      pageNumber: number;
      surahNameArabic: string;
      isExpanded: boolean;
      items: { flatIndex: number; phrase: FlatPhrase }[];
    }>();

    this.flatPhrases.forEach((fp, index) => {
      if (!pageMap.has(fp.pageNumber)) {
        const surahName = this.getSurahNamesForPage(fp.pageNumber) || fp.surahNameArabic;
        pageMap.set(fp.pageNumber, {
          pageNumber: fp.pageNumber,
          surahNameArabic: surahName,
          isExpanded: false,
          items: [],
        });
      }
      pageMap.get(fp.pageNumber)!.items.push({
        flatIndex: index,
        phrase: fp,
      });
    });

    const sortedGroups = Array.from(pageMap.values()).sort(
      (a, b) => a.pageNumber - b.pageNumber
    );

    // Default: keep all closed except the first page
    if (sortedGroups.length > 0) {
      sortedGroups[0].isExpanded = true;
    }

    this.pageGroupedPhrases = sortedGroups;
  }

  togglePageGroup(group: PageGroupedPhrases, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    group.isExpanded = !group.isExpanded;
  }

  // ─── Selection ──────────────────────────────────────────────────────────────

  selectPhrase(index: number): void {
    this.showMicCheck = false;
    this.viewMode = 'mutashabihat';
    if (index >= 0 && index < this.flatPhrases.length) {
      this.selectedPhraseIndex = index;
      const targetPhrase = this.flatPhrases[index];
      const group = this.pageGroupedPhrases.find((g) => g.pageNumber === targetPhrase.pageNumber);
      if (group) {
        group.isExpanded = true;
      }
    }
  }

  get selectedFlat(): FlatPhrase | null {
    if (this.selectedPhraseIndex >= 0 && this.selectedPhraseIndex < this.flatPhrases.length) {
      return this.flatPhrases[this.selectedPhraseIndex];
    }
    return null;
  }

  openMicCheck(): void {
    this.goToMicCheckView();
  }

  @HostListener('document:fullscreenchange', ['$event'])
  @HostListener('document:webkitfullscreenchange', ['$event'])
  @HostListener('document:msfullscreenchange', ['$event'])
  onFullscreenChange(): void {
    if (typeof document !== 'undefined') {
      const doc = document as any;
      this.isFullscreenMode = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);
    }
  }

  // ─── Fullscreen ─────────────────────────────────────────────────────────────

  toggleNativeFullscreen(): void {
    if (typeof document !== 'undefined') {
      const doc = document as any;
      const isFull = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);
      if (isFull) {
        this.exitNativeFullscreen();
      } else {
        this.enterNativeFullscreen();
      }
    }
  }

  enterNativeFullscreen(): void {
    this.isFullscreenMode = true;
    if (typeof document !== 'undefined') {
      document.body.classList.add('session-fullscreen-active');
      const elem = document.documentElement as any;
      if (elem.requestFullscreen) {
        void elem.requestFullscreen().catch(() => {});
      } else if (elem.webkitRequestFullscreen) {
        void elem.webkitRequestFullscreen();
      } else if (elem.msRequestFullscreen) {
        void elem.msRequestFullscreen();
      }
    }
  }

  exitNativeFullscreen(): void {
    this.isFullscreenMode = false;
    if (typeof document !== 'undefined') {
      const doc = document as any;
      if (doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement) {
        if (doc.exitFullscreen) {
          void doc.exitFullscreen().catch(() => {});
        } else if (doc.webkitExitFullscreen) {
          void doc.webkitExitFullscreen();
        } else if (doc.msExitFullscreen) {
          void doc.msExitFullscreen();
        }
      }
    }
  }

  exitFullscreenMode(): void {
    if (typeof document !== 'undefined') {
      document.body.classList.remove('session-fullscreen-active');
    }
    this.exitNativeFullscreen();
    this.goBack();
  }

  // ─── Microphone Testing ─────────────────────────────────────────────────────

  async toggleMicTest(): Promise<void> {
    if (this.isTestingMic) {
      this.stopMicTest();
      return;
    }
    try {
      this.isTestingMic = true;
      this.micErrorMessage = null;
      this.micPermissionState = 'testing';

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.mediaStream = stream;
      this.micPermissionState = 'granted';

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.audioContext = new AudioCtx();
        const source = this.audioContext.createMediaStreamSource(stream);
        const analyser = this.audioContext.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const updateLevel = () => {
          if (!this.isTestingMic) return;
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          this.micAudioLevel = Math.min(100, Math.round((sum / dataArray.length / 128) * 100));
          this.animFrameId = requestAnimationFrame(updateLevel);
        };
        updateLevel();
      }
      this.micPermissionState = 'success';
    } catch (err: any) {
      this.isTestingMic = false;
      this.micPermissionState = 'denied';
      this.micErrorMessage = 'لم يتم السماح بالوصول للميكروفون. يرجى تفعيل الإذن من إعدادات المتصفح.';
    }
  }

  stopMicTest(): void {
    this.isTestingMic = false;
    this.micAudioLevel = 0;
    if (this.animFrameId) { cancelAnimationFrame(this.animFrameId); this.animFrameId = null; }
    if (this.mediaStream) { this.mediaStream.getTracks().forEach((t) => t.stop()); this.mediaStream = null; }
    if (this.audioContext) { void this.audioContext.close(); this.audioContext = null; }
  }

  // ─── Gating & Absence State ────────────────────────────────────────────────
  get isPlanClosed(): boolean {
    const status = this.plan?.status as any;
    const balance = this.plan?.consecutiveAbsenceBalance;
    return status === PlanStatus.Closed || status === 'Closed' || status === 4 || (balance !== undefined && balance <= -3);
  }

  get absenceInfo(): AbsenceBalanceInfo {
    return getAbsenceBalanceInfo(this.plan?.consecutiveAbsenceBalance, this.plan?.status);
  }

  get gatingResult(): SessionGatingResult {
    return checkSessionGating(this.session, this.plan?.status);
  }

  get canStartSession(): boolean {
    return this.gatingResult.canStart;
  }

  get sessionGatingMessage(): string {
    return this.gatingResult.message || '';
  }

  get sessionGatingReason(): string {
    return this.gatingResult.reason || '';
  }

  async startRecitation(): Promise<void> {
    if (!this.canStartSession || this.isStartingSession) return;
    this.stopMicTest();
    this.isStartingSession = true;

    // Request fullscreen immediately while the user click gesture is active
    this.enterNativeFullscreen();

    try {
      const uniqueSurahs = Array.from(
        new Set(
          (this.session?.pages || []).flatMap((p) =>
            this.surahsMetadata
              .filter((s) => s.startPage <= p && s.endPage >= p)
              .map((s) => s.nameArabic || s.name)
          )
        )
      );

      const firstPage = this.session?.pages?.[0] || 1;
      const matchingSurah = this.surahsMetadata.find(
        (s) => s.startPage <= firstPage && s.endPage >= firstPage
      );

      const config: SessionConfig = {
        surahId: matchingSurah?.id || 1,
        startAyah: 1,
        endAyah: 999,
        mode: 'revision',
        showText: false,
        isLiveTask: true,
        taskId: this.sessionId || '',
        taskType: 'NewMemorization',
        taskSurahNames: uniqueSurahs,
      };

      this.sessionService.activeConfig = config;

      await this.sessionService.startLiveSession(config);
      await this.router.navigate(['/session']);
    } catch (err) {
      console.error('Failed to start live recitation session:', err);
      const apiErr = RecitationApiError.fromHttp(
        err,
        'تعذر الاتصال بالخادم لبدء التسميع. يرجى التحقق من الاتصال بالإنترنت وإعادة المحاولة.'
      );
      this.micErrorMessage = apiErr.message;
      this.toast.error(apiErr.message, { durationMs: 6000 });
      this.isStartingSession = false;
    }
  }

  // ─── Actions ────────────────────────────────────────────────────────────────

  retryLoad(): void {
    if (this.planId && this.sessionId) this.loadSessionData(this.planId, this.sessionId);
  }

  goBack(): void {
    if (this.planId) this.router.navigate(['/app/plans', this.planId]);
    else this.router.navigate(['/app/plans']);
  }

  // ─── Spec Compatibility ─────────────────────────────────────────────────────

  get sessionOrderArabic(): string {
    if (!this.session) return '١';
    return this.toArabicDigits(this.session.orderIndex + 1);
  }

  get isSessionCompleted(): boolean {
    if (this.taskResultData) return true;
    if (!this.session) return false;
    const s = this.session.status;
    return s === PlanItemStatus.Completed || (s as any) === 'Completed' || (s as any) === 2 || !!this.session.completedAt || !!this.session.recitationResult;
  }

  get sessionStatusLabel(): string {
    if (!this.session) return 'غير محدد';
    if (this.isPlanClosed) return 'خطة مغلقة';
    const s = this.session.status;
    if (s === PlanItemStatus.Completed || (s as any) === 'Completed' || (s as any) === 2 || !!this.session.completedAt) return 'مكتملة';
    if (s === PlanItemStatus.Available || (s as any) === 'Available' || (s as any) === 1) {
      if (!this.canStartSession) {
        if (this.gatingResult.reason === 'early_first_attempt') return 'مجدولة لموعدها';
        return 'غير متاحة للبدء';
      }
      return this.gatingResult.isRetryWindow ? 'فرصة إعادة' : 'مستحقة للبدء';
    }
    return 'مغلقة';
  }

  get sessionStatusClass(): string {
    if (!this.session) return 'status-locked';
    if (this.isPlanClosed) return 'status-closed';
    const s = this.session.status;
    if (s === PlanItemStatus.Completed || (s as any) === 'Completed' || (s as any) === 2 || !!this.session.completedAt) return 'status-completed';
    if (s === PlanItemStatus.Available || (s as any) === 'Available' || (s as any) === 1) {
      if (!this.canStartSession) return 'status-scheduled';
      return 'status-active';
    }
    return 'status-locked';
  }

  togglePage(pageNumber: number): void {
    const p = this.pagesState.find((x) => x.pageNumber === pageNumber);
    if (p) p.isExpanded = !p.isExpanded;
  }

  // ─── Quran Text Helpers ─────────────────────────────────────────────────────

  getCleanAyahText(text: string): string {
    if (!text) return '';
    return text.replace(/[\s\d٠-٩]+$/, '').trim();
  }

  getAyahEndSymbol(ayahNumber: number): string {
    return `﴿ ${this.toArabicDigits(ayahNumber)} ﴾`;
  }

  toArabicDigits(val: number | string): string {
    return String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }

  get sessionSurahsText(): string {
    if (!this.session || !this.session.pages || this.session.pages.length === 0) return 'غير محدد';
    const minP = Math.min(...this.session.pages);
    const maxP = Math.max(...this.session.pages);
    if (!this.surahsMetadata || this.surahsMetadata.length === 0) {
      return minP === maxP ? `صفحة ${this.toArabicDigits(minP)}` : `الصفحات ${this.toArabicDigits(minP)} - ${this.toArabicDigits(maxP)}`;
    }
    const m = this.surahsMetadata.filter((s) => s.startPage <= maxP && s.endPage >= minP);
    return m.length === 0 ? `الصفحات ${this.toArabicDigits(minP)} - ${this.toArabicDigits(maxP)}` : m.map((s) => s.nameArabic || s.name).join(' • ');
  }

  get pageRangeText(): string {
    if (!this.session || !this.session.pages || this.session.pages.length === 0) return 'لا توجد صفحات';
    const minP = Math.min(...this.session.pages);
    const maxP = Math.max(...this.session.pages);
    if (minP === maxP) return `صفحة ${this.toArabicDigits(minP)}`;
    return `من صفحة ${this.toArabicDigits(minP)} إلى ${this.toArabicDigits(maxP)}`;
  }

  get pagesCountFormatted(): string {
    const c = this.session?.pages?.length || 0;
    if (c === 0) return 'لا يوجد';
    if (c === 1) return 'صفحة واحدة';
    if (c === 2) return 'صفحتان';
    if (c >= 3 && c <= 10) return `${this.toArabicDigits(c)} صفحات`;
    return `${this.toArabicDigits(c)} صفحة`;
  }

  getSurahNamesForPage(pageNumber: number): string {
    if (!this.surahsMetadata || this.surahsMetadata.length === 0) return `صفحة ${this.toArabicDigits(pageNumber)}`;
    const m = this.surahsMetadata.filter((s) => s.startPage <= pageNumber && s.endPage >= pageNumber);
    return m.length === 0 ? `صفحة ${this.toArabicDigits(pageNumber)}` : m.map((s) => s.nameArabic || s.name).join(' • ');
  }

  getAyahsWithPhrases(pageData: GetPageMutashabihatResponse | null): AyahMutashabihat[] {
    if (!pageData || !pageData.ayahs) return [];
    return pageData.ayahs.filter((a) => a.phrases && a.phrases.length > 0);
  }

  getTotalPhrasesCount(pageData: GetPageMutashabihatResponse | null): number {
    if (!pageData || !pageData.ayahs) return 0;
    return pageData.ayahs.reduce((acc, a) => acc + (a.phrases?.length || 0), 0);
  }
}
