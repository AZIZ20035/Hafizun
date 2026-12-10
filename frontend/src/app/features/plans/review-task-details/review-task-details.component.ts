import { Component, OnInit, OnDestroy, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, finalize } from 'rxjs/operators';
import { PlanService } from '../services/plan.service';
import { QuranMetadataService } from '../services/quran-metadata.service';
import { MutashabihatService } from '../services/mutashabihat.service';
import { RecitationSessionService, SessionConfig } from '../../../core/services/recitation-session.service';
import { RecitationApiError } from '../../../core/services/recitation-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { ThemeService } from '../../../core/services/theme.service';
import { SidebarService } from '../../../core/services/sidebar.service';
import {
  GetPlanDetailsResponse,
  PlanReviewTask,
  PlanItemStatus,
  ReviewType,
  MistakeOccurrence,
  ReviewTaskAyahErrors,
  ReviewTaskWordError,
  GetReviewTaskMistakesResponse,
  TaskRecitationResultData,
} from '../models/plan.models';
import { SurahMetadata } from '../models/plan-wizard.models';
import {
  GetPageMutashabihatResponse,
  PhraseMutashabihat,
} from '../models/mutashabihat.models';
import { CompletedSessionViewComponent } from '../components/completed-session-view/completed-session-view.component';

/** A single phrase flattened with its parent ayah context */
export interface FlatPhrase {
  phrase: PhraseMutashabihat;
  surahNameArabic: string;
  surahNumber: number;
  ayahNumber: number;
  ayahTextArabic: string;
  pageNumber: number;
}

/** A single recitation mistake flattened with its parent ayah & word context */
export interface FlatMistake {
  pageNumber: number;
  surahNumber: number;
  surahNameArabic: string;
  ayahNumber: number;
  ayahTextArabic?: string;
  word: ReviewTaskWordError;
}

export interface PageGroupedReview {
  pageNumber: number;
  surahNumber?: number;
  surahNameArabic: string;
  isExpanded: boolean;
  phrases: {
    flatIndex: number;
    phrase: FlatPhrase;
  }[];
  mistakes: {
    flatIndex: number;
    mistake: FlatMistake;
  }[];
}

export interface OccurrenceModalData {
  surahNameArabic: string;
  ayahNumber: number;
  ayahTextArabic: string;
  phraseTextArabic?: string;
  pageNumber?: number;
}

export type ReviewViewMode = 'summary' | 'mutashabihat' | 'mic-check';

@Component({
  selector: 'app-review-task-details',
  standalone: true,
  imports: [CommonModule, RouterLink, CompletedSessionViewComponent],
  templateUrl: './review-task-details.component.html',
  styleUrls: ['./review-task-details.component.css'],
})
export class ReviewTaskDetailsComponent implements OnInit, OnDestroy {
  readonly themeService = inject(ThemeService);
  public readonly sidebarService = inject(SidebarService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly planService = inject(PlanService);
  private readonly quranMetadataService = inject(QuranMetadataService);
  private readonly mutashabihatService = inject(MutashabihatService);
  private readonly sessionService = inject(RecitationSessionService);
  private readonly toast = inject(ToastService);

  planId: string | null = null;
  taskId: string | null = null;

  plan: GetPlanDetailsResponse | null = null;
  task: PlanReviewTask | null = null;
  surahsMetadata: SurahMetadata[] = [];
  totalMistakesCount = 0;
  taskResultData: TaskRecitationResultData | null = null;
  isLoadingResult = false;

  isLoading = true;
  error: string | null = null;
  taskNotFound = false;

  // View Mode ('summary' | 'mutashabihat' | 'mic-check')
  viewMode: ReviewViewMode = 'summary';

  // Grouped review data (by page)
  pageGroupedReview: PageGroupedReview[] = [];
  flatPhrases: FlatPhrase[] = [];
  flatMistakes: FlatMistake[] = [];

  // Selected item in explorer
  selectedItemType: 'mutashabihat' | 'mistake' = 'mutashabihat';
  selectedPhraseIndex = 0;
  selectedMistakeIndex = 0;

  // Modal inspection
  selectedOccurrenceModal: OccurrenceModalData | null = null;

  // Filter state for explorer ('all' | 'mutashabihat' | 'mistakes')
  activeFilter: 'all' | 'mutashabihat' | 'mistakes' = 'all';

  // Scope filter for mistakes ('allPlans' | 'currentPlan')
  mistakesScope: 'allPlans' | 'currentPlan' = 'allPlans';

  // Fullscreen state
  isFullscreenMode = false;
  showMicCheck = false;

  // Mic Check State
  isStartingSession = false;
  isTestingMic = false;
  micAudioLevel = 0;
  micErrorMessage: string | null = null;
  micPermissionState: 'idle' | 'testing' | 'granted' | 'denied' | 'success' = 'idle';

  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private animFrameId: number | null = null;

  ngOnInit(): void {
    this.planId = this.route.snapshot.paramMap.get('planId');
    this.taskId = this.route.snapshot.paramMap.get('taskId');

    // Collapse sidebar for comfortable viewing
    if (this.sidebarService.expanded()) {
      this.sidebarService.collapse();
    }

    if (this.planId && this.taskId) {
      this.loadTaskData(this.planId, this.taskId);
    } else {
      this.error = 'معرّف الخطة أو المهمة غير صالح.';
      this.isLoading = false;
    }
  }

  ngOnDestroy(): void {
    this.stopMicTest();
    this.exitNativeFullscreen();
    if (typeof document !== 'undefined') {
      document.body.classList.remove('session-fullscreen-active');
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

  @HostListener('document:fullscreenchange', ['$event'])
  @HostListener('document:webkitfullscreenchange', ['$event'])
  @HostListener('document:msfullscreenchange', ['$event'])
  onFullscreenChange(): void {
    if (typeof document !== 'undefined') {
      const doc = document as any;
      this.isFullscreenMode = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);
    }
  }

  // ─── Data Loading ────────────────────────────────────────────────────────────

  loadTaskData(planId: string, taskId: string): void {
    this.isLoading = true;
    this.error = null;
    this.taskNotFound = false;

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

          let found = (planRes.data.reviewTasks || []).find(
            (t) => t.taskId === taskId || 
                   t.recitationResult?.id === taskId || 
                   (t as any).recitationResultId === taskId ||
                   (queryRecitationResultId && (t.recitationResult?.id === queryRecitationResultId || (t as any).recitationResultId === queryRecitationResultId))
          );

          if (!found && (planRes.data.reviewTasks || []).length > 0) {
            const completedRevs = (planRes.data.reviewTasks || []).filter(
              (t) => t.status === PlanItemStatus.Completed || !!t.completedAt || !!t.recitationResult
            );
            if (completedRevs.length > 0) {
              found = completedRevs[0];
            }
          }

          if (found) {
            const actualTaskId = found.taskId || taskId;
            const flatPages: number[] = [];
            if (found.pages) {
              found.pages.forEach((p: any) => {
                if (typeof p === 'number') {
                  flatPages.push(p);
                } else if (p && p.pageNumbers) {
                  flatPages.push(...p.pageNumbers);
                }
              });
            }

            this.task = {
              ...found,
              pages: flatPages,
            };

            const isCompleted = found.status === PlanItemStatus.Completed || (found.status as any) === 'Completed' || (found.status as any) === 2 || !!found.completedAt || !!found.recitationResult;
            if (isCompleted) {
              const taskType = queryTaskType || (found.reviewType === ReviewType.FarReview ? 'FarReview' : 'NearReview');
              this.isLoadingResult = true;
              this.planService.getTaskResult(actualTaskId, taskType).pipe(
                catchError((err) => {
                  console.warn('Could not fetch review task recitation result:', err);
                  return of(null);
                }),
                finalize(() => {
                  this.isLoadingResult = false;
                })
              ).subscribe((res) => {
                if (res && (res.isSuccess ?? (res as any).success) && res.data) {
                  this.taskResultData = res.data;
                  if (res.data.recitationResult) {
                    this.task!.recitationResult = res.data.recitationResult;
                  }
                  if (res.data.taskCompletedAt) {
                    this.task!.completedAt = res.data.taskCompletedAt;
                  }
                  if (res.data.report || res.data.recitationResult?.report) {
                    this.task!.report = res.data.report || res.data.recitationResult?.report;
                  }
                }
              });
            } else {
              this.planService.getReviewTaskMistakes(taskId).pipe(
                catchError((err) => {
                  console.error('Failed to load review task mistakes:', err);
                  return of({ isSuccess: false, data: null, message: 'تعذر تحميل تفاصيل أخطاء المهمة.' });
                })
              ).subscribe((mistakesRes) => {
                const mistakesData: GetReviewTaskMistakesResponse | null = mistakesRes.isSuccess ? mistakesRes.data : null;
                this.totalMistakesCount = mistakesData?.totalMistakes || 0;

                // Flatten mistakes
                const mistakesList: FlatMistake[] = [];
                if (mistakesData && mistakesData.pages) {
                  mistakesData.pages.forEach((page) => {
                    if (page.ayahs) {
                      page.ayahs.forEach((ayah) => {
                        if (ayah.words) {
                          ayah.words.forEach((word) => {
                            mistakesList.push({
                              pageNumber: page.pageNumber,
                              surahNumber: ayah.surahNumber,
                              surahNameArabic: ayah.surahNameArabic,
                              ayahNumber: ayah.ayahNumber,
                              word,
                            });
                          });
                        }
                      });
                    }
                  });
                }
                this.flatMistakes = mistakesList;

                // Fetch Mutashabihat for all task pages
                this.loadMutashabihatAndBuildGroups(flatPages);
              });
            }
          } else {
            let foundMem = (planRes.data.memorizationSessions || []).find(
              (s) => s.sessionId === taskId || 
                     s.recitationResult?.id === taskId ||
                     (s as any).recitationResultId === taskId ||
                     (queryRecitationResultId && (s.recitationResult?.id === queryRecitationResultId || (s as any).recitationResultId === queryRecitationResultId))
            );

            if (!foundMem && (planRes.data.memorizationSessions || []).length > 0) {
              const completedMems = (planRes.data.memorizationSessions || []).filter(
                (s) => s.status === PlanItemStatus.Completed || !!s.completedAt || !!s.recitationResult
              );
              if (completedMems.length > 0) {
                foundMem = completedMems[0];
              }
            }

            if (foundMem) {
              const actualTaskId = foundMem.sessionId || taskId;
              this.task = {
                taskId: actualTaskId,
                orderIndex: foundMem.orderIndex || 1,
                reviewType: ReviewType.NearReview,
                pages: foundMem.pages || [],
                status: foundMem.status || PlanItemStatus.Completed,
                completedAt: foundMem.completedAt,
                recitationResult: foundMem.recitationResult,
                report: foundMem.report
              };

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
                    this.task!.recitationResult = res.data.recitationResult;
                  }
                  if (res.data.taskCompletedAt) {
                    this.task!.completedAt = res.data.taskCompletedAt;
                  }
                  if (res.data.report || res.data.recitationResult?.report) {
                    this.task!.report = res.data.report || res.data.recitationResult?.report;
                  }
                }
              });
            } else {
              // Attempt to load as a historical completed review task directly via getTaskResult
              this.isLoadingResult = true;
              const resolvedType = queryTaskType || 'NearReview';
              this.planService.getTaskResult(taskId, resolvedType).pipe(
                catchError((err) => {
                  console.warn('Could not fetch historical review task recitation result:', err);
                  return of(null);
                }),
                finalize(() => {
                  this.isLoadingResult = false;
                })
              ).subscribe((res) => {
                if (res && (res.isSuccess ?? (res as any).success) && res.data) {
                  this.taskResultData = res.data;
                  const isFar = res.data.taskType === 'FarReview';
                  this.task = {
                    taskId: res.data.taskId || taskId,
                    orderIndex: 1,
                    reviewType: isFar ? ReviewType.FarReview : ReviewType.NearReview,
                    pages: res.data.pages || [],
                    status: PlanItemStatus.Completed,
                    completedAt: res.data.taskCompletedAt,
                    recitationResult: res.data.recitationResult,
                    report: res.data.report || res.data.recitationResult?.report || (res.data as any).latestReport
                  };
                } else {
                  this.taskNotFound = true;
                  this.error = 'لم يتم العثور على مهمة المراجعة المحددة في هذه الخطة.';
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
        console.error('Error loading task details:', err);
        this.error = 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت وإعادة المحاولة.';
        this.isLoading = false;
      },
    });
  }

  private loadMutashabihatAndBuildGroups(pages: number[]): void {
    if (!pages || pages.length === 0) {
      this.flatPhrases = [];
      this.buildPageGroupedReview(pages);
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
        const allFlatPhrases: FlatPhrase[] = [];

        pages.forEach((pageNum, idx) => {
          const res = responses[idx];
          const isSuccess = res?.isSuccess ?? res?.success;
          const data: GetPageMutashabihatResponse | null = isSuccess ? res.data : null;

          if (data && data.ayahs) {
            for (const ayah of data.ayahs) {
              if (ayah.phrases && ayah.phrases.length > 0) {
                for (const phrase of ayah.phrases) {
                  allFlatPhrases.push({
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

        this.flatPhrases = allFlatPhrases;
        this.buildPageGroupedReview(pages);

        // Selection defaults
        if (this.flatPhrases.length > 0) {
          this.selectedItemType = 'mutashabihat';
          this.selectedPhraseIndex = 0;
        } else if (this.flatMistakes.length > 0) {
          this.selectedItemType = 'mistake';
          this.selectedMistakeIndex = 0;
        }

        this.isLoading = false;
      },
      error: (err) => {
        console.error('Error fetching mutashabihat pages for review task:', err);
        this.flatPhrases = [];
        this.buildPageGroupedReview(pages);
        this.isLoading = false;
      },
    });
  }

  private buildPageGroupedReview(pages: number[]): void {
    const sortedPages = Array.from(new Set(pages)).sort((a, b) => a - b);
    const groups: PageGroupedReview[] = [];

    sortedPages.forEach((pageNum, index) => {
      const pagePhrases: { flatIndex: number; phrase: FlatPhrase }[] = [];
      this.flatPhrases.forEach((fp, fIdx) => {
        if (fp.pageNumber === pageNum) {
          pagePhrases.push({ flatIndex: fIdx, phrase: fp });
        }
      });

      const pageMistakes: { flatIndex: number; mistake: FlatMistake }[] = [];
      this.flatMistakes.forEach((fm, mIdx) => {
        if (fm.pageNumber === pageNum) {
          pageMistakes.push({ flatIndex: mIdx, mistake: fm });
        }
      });

      // Only include page if it has mutashabihat or mistakes, or show all assigned pages
      const surahName = this.getSurahNamesForPage(pageNum);

      groups.push({
        pageNumber: pageNum,
        surahNameArabic: surahName,
        isExpanded: index === 0, // only first page open by default
        phrases: pagePhrases,
        mistakes: pageMistakes,
      });
    });

    this.pageGroupedReview = groups;
  }

  // ─── Sub-view Navigation ───────────────────────────────────────────────────

  goToSummaryView(): void {
    this.viewMode = 'summary';
    this.showMicCheck = false;
  }

  goToReviewExplorerView(): void {
    this.viewMode = 'mutashabihat';
    this.showMicCheck = false;
  }

  goToMicCheckView(): void {
    this.viewMode = 'mic-check';
    this.showMicCheck = true;
  }

  // ─── Selection Handlers ────────────────────────────────────────────────────

  selectPhrase(index: number): void {
    this.selectedItemType = 'mutashabihat';
    this.viewMode = 'mutashabihat';
    this.showMicCheck = false;
    if (index >= 0 && index < this.flatPhrases.length) {
      this.selectedPhraseIndex = index;
      const target = this.flatPhrases[index];
      const grp = this.pageGroupedReview.find((g) => g.pageNumber === target.pageNumber);
      if (grp) grp.isExpanded = true;
    }
  }

  selectMistake(index: number): void {
    this.selectedItemType = 'mistake';
    this.viewMode = 'mutashabihat';
    this.showMicCheck = false;
    if (index >= 0 && index < this.flatMistakes.length) {
      this.selectedMistakeIndex = index;
      const target = this.flatMistakes[index];
      const grp = this.pageGroupedReview.find((g) => g.pageNumber === target.pageNumber);
      if (grp) grp.isExpanded = true;
    }
  }

  togglePageGroup(group: PageGroupedReview, event?: Event): void {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    const real = this.pageGroupedReview.find((g) => g.pageNumber === group.pageNumber);
    if (real) {
      real.isExpanded = !real.isExpanded;
    }
    group.isExpanded = !group.isExpanded;
  }

  get selectedFlat(): FlatPhrase | null {
    if (this.selectedPhraseIndex >= 0 && this.selectedPhraseIndex < this.flatPhrases.length) {
      return this.flatPhrases[this.selectedPhraseIndex];
    }
    return null;
  }

  get selectedMistake(): FlatMistake | null {
    if (this.selectedMistakeIndex >= 0 && this.selectedMistakeIndex < this.flatMistakes.length) {
      return this.flatMistakes[this.selectedMistakeIndex];
    }
    return null;
  }

  get totalReviewItemsCount(): number {
    return this.flatPhrases.length + this.flatMistakes.length;
  }

  isOccurrenceFromCurrentPlan(occ: MistakeOccurrence): boolean {
    return !!(occ.isCurrentPlan || (this.planId && occ.planId === this.planId));
  }

  get currentPlanMistakes(): FlatMistake[] {
    return this.flatMistakes.filter((m) =>
      (m.word.occurrences || []).some((occ) => this.isOccurrenceFromCurrentPlan(occ))
    );
  }

  get currentPlanMistakesCount(): number {
    let count = 0;
    for (const m of this.flatMistakes) {
      for (const occ of m.word.occurrences || []) {
        if (this.isOccurrenceFromCurrentPlan(occ)) {
          count++;
        }
      }
    }
    return count;
  }

  getWordStatusClass(status: number): string {
    switch (status) {
      case 1:
        return 'status-correct';
      case 2:
        return 'status-wrong';
      case 3:
        return 'status-missing';
      case 4:
        return 'status-extra';
      default:
        return 'status-hidden';
    }
  }

  setFilter(filter: 'all' | 'mutashabihat' | 'mistakes'): void {
    this.activeFilter = filter;
    if (filter === 'mutashabihat') {
      this.selectedItemType = 'mutashabihat';
      if (this.flatPhrases.length > 0) {
        this.selectPhrase(0);
      }
    } else if (filter === 'mistakes') {
      this.selectedItemType = 'mistake';
      const activeList = this.currentActiveMistakes;
      if (activeList.length > 0) {
        const idx = this.flatMistakes.indexOf(activeList[0]);
        this.selectMistake(idx >= 0 ? idx : 0);
      }
    }
  }

  setMistakesScope(scope: 'allPlans' | 'currentPlan'): void {
    if (this.mistakesScope === scope) return;
    this.mistakesScope = scope;

    // If currently viewing a mistake that isn't in currentPlan, select first valid one
    if (this.selectedItemType === 'mistake') {
      const activeList = this.currentActiveMistakes;
      if (activeList.length > 0) {
        const currentSelected = this.selectedMistake;
        const stillPresent = currentSelected && activeList.includes(currentSelected);
        if (!stillPresent) {
          const idx = this.flatMistakes.indexOf(activeList[0]);
          this.selectMistake(idx >= 0 ? idx : 0);
        }
      }
    }
  }

  get currentActiveMistakes(): FlatMistake[] {
    return this.mistakesScope === 'currentPlan' ? this.currentPlanMistakes : this.flatMistakes;
  }

  get filteredPageGroups(): PageGroupedReview[] {
    return this.pageGroupedReview
      .map((group) => {
        const phrases = this.activeFilter === 'mistakes' ? [] : group.phrases;
        let mistakes = this.activeFilter === 'mutashabihat' ? [] : group.mistakes;
        if (this.mistakesScope === 'currentPlan' && this.activeFilter !== 'mutashabihat') {
          mistakes = mistakes.filter((m) =>
            (m.mistake.word.occurrences || []).some((occ) => this.isOccurrenceFromCurrentPlan(occ))
          );
        }
        return {
          ...group,
          phrases,
          mistakes,
        };
      })
      .filter((g) => g.phrases.length > 0 || g.mistakes.length > 0);
  }

  get currentFilteredTotalCount(): number {
    if (this.activeFilter === 'mutashabihat') return this.flatPhrases.length;
    if (this.activeFilter === 'mistakes') return this.currentActiveMistakes.length;
    return this.flatPhrases.length + this.currentActiveMistakes.length;
  }

  // ─── Modal Inspection ──────────────────────────────────────────────────────

  openOccurrenceModal(data: OccurrenceModalData): void {
    this.selectedOccurrenceModal = data;
  }

  closeOccurrenceModal(): void {
    this.selectedOccurrenceModal = null;
  }

  // ─── Fullscreen Management ─────────────────────────────────────────────────

  toggleNativeFullscreen(): void {
    if (typeof document === 'undefined') return;
    const doc = document as any;
    if (!doc.fullscreenElement && !doc.webkitFullscreenElement && !doc.msFullscreenElement) {
      this.enterNativeFullscreen();
    } else {
      this.exitNativeFullscreen();
    }
  }

  enterNativeFullscreen(): void {
    if (typeof document === 'undefined') return;
    this.isFullscreenMode = true;
    document.body.classList.add('session-fullscreen-active');
    const elem = document.documentElement as any;
    if (elem.requestFullscreen) {
      elem.requestFullscreen().catch(() => {});
    } else if (elem.webkitRequestFullscreen) {
      elem.webkitRequestFullscreen().catch(() => {});
    } else if (elem.msRequestFullscreen) {
      elem.msRequestFullscreen().catch(() => {});
    }
  }

  exitNativeFullscreen(): void {
    if (typeof document === 'undefined') return;
    this.isFullscreenMode = false;
    document.body.classList.remove('session-fullscreen-active');
    const doc = document as any;
    if (doc.exitFullscreen && doc.fullscreenElement) {
      doc.exitFullscreen().catch(() => {});
    } else if (doc.webkitExitFullscreen && doc.webkitFullscreenElement) {
      doc.webkitExitFullscreen().catch(() => {});
    } else if (doc.msExitFullscreen && doc.msFullscreenElement) {
      doc.msExitFullscreen().catch(() => {});
    }
  }

  // ─── Microphone Testing ────────────────────────────────────────────────────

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
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.audioContext) {
      void this.audioContext.close();
      this.audioContext = null;
    }
  }

  // ─── Start Recitation ──────────────────────────────────────────────────────

  async startRecitation(): Promise<void> {
    if (!this.canStartReview || this.isStartingSession) return;
    this.stopMicTest();
    this.isStartingSession = true;

    try {
      const pages = this.task?.pages || [];
      const flatPages: number[] = [];
      pages.forEach((p: any) => {
        if (typeof p === 'number') {
          flatPages.push(p);
        } else if (p && p.pageNumbers) {
          flatPages.push(...p.pageNumbers);
        }
      });

      const uniqueSurahs = Array.from(
        new Set(
          flatPages.flatMap((pg) =>
            this.surahsMetadata
              .filter((s) => s.startPage <= pg && s.endPage >= pg)
              .map((s) => s.nameArabic || s.name)
          )
        )
      );

      const firstPage = flatPages[0] || 1;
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
        taskId: this.taskId || this.task?.taskId || '',
        taskType: this.resolvedTaskType,
        taskSurahNames: uniqueSurahs,
      };

      this.sessionService.activeConfig = config;

      await this.sessionService.startLiveSession(config);
      await this.router.navigate(['/session']);
    } catch (err) {
      console.error('Failed to start live review session:', err);
      const apiErr = RecitationApiError.fromHttp(
        err,
        'تعذر الاتصال بالخادم لبدء التسميع. يرجى التحقق من الاتصال بالإنترنت وإعادة المحاولة.'
      );
      this.micErrorMessage = apiErr.message;
      this.toast.error(apiErr.message, { durationMs: 6000 });
    } finally {
      this.isStartingSession = false;
    }
  }

  // ─── Helper / Computed Properties ──────────────────────────────────────────

  getSurahNamesForPage(pageNumber: number): string {
    if (!this.surahsMetadata || this.surahsMetadata.length === 0) {
      return `صفحة ${this.toArabicDigits(pageNumber)}`;
    }
    const matching = this.surahsMetadata.filter(
      (s) => s.startPage <= pageNumber && s.endPage >= pageNumber
    );
    if (matching.length === 0) {
      return `صفحة ${this.toArabicDigits(pageNumber)}`;
    }
    return matching.map((s) => s.nameArabic || s.name).join(' • ');
  }

  get taskSurahsText(): string {
    if (!this.task || !this.task.pages || this.task.pages.length === 0) {
      return 'غير محدد';
    }
    const minPage = Math.min(...this.task.pages);
    const maxPage = Math.max(...this.task.pages);

    if (!this.surahsMetadata || this.surahsMetadata.length === 0) {
      return minPage === maxPage
        ? `صفحة ${this.toArabicDigits(minPage)}`
        : `الصفحات ${this.toArabicDigits(minPage)} - ${this.toArabicDigits(maxPage)}`;
    }

    const matching = this.surahsMetadata.filter(
      (s) => s.startPage <= maxPage && s.endPage >= minPage
    );
    if (matching.length === 0) {
      return `الصفحات ${this.toArabicDigits(minPage)} - ${this.toArabicDigits(maxPage)}`;
    }
    return matching.map((s) => s.nameArabic || s.name).join(' • ');
  }

  get isFarReview(): boolean {
    if (!this.task) return false;
    const typeVal = this.task.reviewType;
    return (
      typeVal === ReviewType.FarReview ||
      (typeVal as any) === 1 ||
      (typeVal as any) === '1' ||
      String(typeVal || '').toLowerCase().includes('far')
    );
  }

  get taskTypeLabel(): string {
    if (!this.task) return '';
    return this.isFarReview ? 'مراجعة بعيدة' : 'مراجعة قريبة';
  }

  get resolvedTaskType(): 'FarReview' | 'NearReview' {
    return this.isFarReview ? 'FarReview' : 'NearReview';
  }

  get computedStatus(): 'completed' | 'active' | 'locked' {
    if (this.taskResultData) return 'completed';
    if (!this.task) return 'locked';
    const s = this.task.status;
    const now = new Date();
    const availableDate = this.task.availableAt ? new Date(this.task.availableAt) : null;
    const expireDate = this.task.expireAt ? new Date(this.task.expireAt) : null;

    if (
      s === PlanItemStatus.Completed ||
      (s as any) === 'Completed' ||
      (s as any) === 2 ||
      !!this.task.completedAt ||
      !!this.task.recitationResult
    ) {
      return 'completed';
    }

    if (availableDate || expireDate) {
      let isAvailable = true;
      if (availableDate && now < availableDate) {
        isAvailable = false;
      }
      if (expireDate && now > expireDate) {
        isAvailable = false;
      }
      return isAvailable ? 'active' : 'locked';
    }

    if (s === PlanItemStatus.Available || (s as any) === 'Available' || (s as any) === 1) {
      return 'active';
    }

    return 'locked';
  }

  get taskStatusLabel(): string {
    const st = this.computedStatus;
    if (st === 'completed') return 'مكتملة';
    if (st === 'active') return 'متاحة الآن';
    return 'مغلقة';
  }

  get taskStatusClass(): string {
    const st = this.computedStatus;
    if (st === 'completed') return 'status-completed';
    if (st === 'active') return 'status-active';
    return 'status-locked';
  }

  get canStartReview(): boolean {
    return this.computedStatus === 'active';
  }

  get isTaskCompleted(): boolean {
    return this.computedStatus === 'completed';
  }

  get pageRangeText(): string {
    if (!this.task || !this.task.pages || this.task.pages.length === 0) {
      return 'لا توجد صفحات';
    }
    const minPage = Math.min(...this.task.pages);
    const maxPage = Math.max(...this.task.pages);
    if (minPage === maxPage) {
      return `صفحة ${this.toArabicDigits(minPage)}`;
    }
    return `من صفحة ${this.toArabicDigits(minPage)} إلى ${this.toArabicDigits(maxPage)}`;
  }

  get pagesCountFormatted(): string {
    const count = this.task?.pages?.length || 0;
    if (count === 0) return 'لا يوجد';
    if (count === 1) return 'صفحة واحدة';
    if (count === 2) return 'صفحتان';
    if (count >= 3 && count <= 10) return `${this.toArabicDigits(count)} صفحات`;
    return `${this.toArabicDigits(count)} صفحة`;
  }

  toArabicDigits(val: number | string): string {
    return String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }

  getCleanAyahText(text: string): string {
    if (!text) return '';
    return text.replace(/[\s\d٠-٩]+$/, '').trim();
  }

  getAyahEndSymbol(ayahNum: number | string): string {
    return `﴿ ${this.toArabicDigits(ayahNum)} ﴾`;
  }

  getWordStatusText(status: number): string {
    switch (status) {
      case 2:
        return 'خطأ نطق';
      case 3:
        return 'نسيان';
      case 4:
        return 'زيادة';
      default:
        return 'خطأ تلاوة';
    }
  }

  getMistakeWordStatus(occurrences: any[] | undefined): string {
    if (!occurrences || occurrences.length === 0) return 'خطأ تلاوة';
    const status = occurrences[0]?.status ?? 2;
    return this.getWordStatusText(status);
  }

  formatOccDate(dateStr: string): string {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}/${m}/${day}`;
    } catch {
      return dateStr;
    }
  }

  retryLoad(): void {
    if (this.planId && this.taskId) {
      this.loadTaskData(this.planId, this.taskId);
    }
  }

  goBack(): void {
    if (this.planId) {
      this.router.navigate(['/app/plans', this.planId]);
    } else {
      this.router.navigate(['/app/plans']);
    }
  }
}
