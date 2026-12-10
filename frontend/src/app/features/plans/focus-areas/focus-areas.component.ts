import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ActivePlanService } from '@core/services/active-plan.service';
import { PlanService } from '../services/plan.service';
import { QuranMetadataService } from '../services/quran-metadata.service';
import { ThemeService } from '@core/services/theme.service';
import {
  GetPlanDetailsResponse,
  PlanReviewTask,
  PlanItemStatus,
  ReviewType,
  ReviewTaskPageErrors,
  ReviewTaskAyahErrors,
  ReviewTaskWordError,
  MistakeOccurrence,
  GetReviewTaskMistakesResponse,
} from '../models/plan.models';
import { SurahMetadata } from '../models/plan-wizard.models';
import { ApiResponse } from '@shared/models/api-response.model';

export interface FocusPageMistakes {
  pageNumber: number;
  surahNames: string;
  hasErrors: boolean;
  emptyMessage: string;
  ayahs: ReviewTaskAyahErrors[];
  totalMistakes: number;
  isExpanded: boolean;
  associatedTaskIds: string[];
}

export type MistakeStatusFilter = 'all' | 'wrong' | 'missing' | 'extra';

@Component({
  selector: 'app-focus-areas',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './focus-areas.component.html',
  styleUrl: './focus-areas.component.css'
})
export class FocusAreasComponent implements OnInit, OnDestroy {
  readonly themeService = inject(ThemeService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly activePlanService = inject(ActivePlanService);
  private readonly planService = inject(PlanService);
  private readonly quranMetadataService = inject(QuranMetadataService);

  planId = signal<string | null>(null);
  plan = signal<GetPlanDetailsResponse | null>(null);
  isLoading = signal<boolean>(true);
  error = signal<string | null>(null);

  // Filters and Search
  searchQuery = signal<string>('');
  selectedMistakeFilter = signal<MistakeStatusFilter>('all');
  selectedTaskId = signal<string>('all');

  // Data signals
  completedReviewTasks = signal<PlanReviewTask[]>([]);
  pagesMistakes = signal<FocusPageMistakes[]>([]);
  surahsMetadata: SurahMetadata[] = [];

  private routeSub?: Subscription;

  // ─── Computed Statistics ──────────────────────────────────────────────────

  totalMistakesCount = computed(() => {
    let count = 0;
    for (const page of this.pagesMistakes()) {
      for (const ayah of page.ayahs) {
        for (const word of ayah.words) {
          count += word.occurrences?.length || 0;
        }
      }
    }
    return count;
  });

  wrongPronunciationCount = computed(() => {
    let count = 0;
    for (const page of this.pagesMistakes()) {
      for (const ayah of page.ayahs) {
        for (const word of ayah.words) {
          count += (word.occurrences || []).filter(o => o.status === 2).length;
        }
      }
    }
    return count;
  });

  missingWordsCount = computed(() => {
    let count = 0;
    for (const page of this.pagesMistakes()) {
      for (const ayah of page.ayahs) {
        for (const word of ayah.words) {
          count += (word.occurrences || []).filter(o => o.status === 3).length;
        }
      }
    }
    return count;
  });

  extraWordsCount = computed(() => {
    let count = 0;
    for (const page of this.pagesMistakes()) {
      for (const ayah of page.ayahs) {
        for (const word of ayah.words) {
          count += (word.occurrences || []).filter(o => o.status === 4).length;
        }
      }
    }
    return count;
  });

  pagesWithMistakesCount = computed(() => {
    return this.pagesMistakes().filter(p => p.hasErrors && p.ayahs.length > 0).length;
  });

  // ─── Filtered Pages Mistakes ──────────────────────────────────────────────

  filteredPagesMistakes = computed(() => {
    const rawPages = this.pagesMistakes();
    const query = this.searchQuery().trim().toLowerCase();
    const filter = this.selectedMistakeFilter();
    const taskId = this.selectedTaskId();

    if (!query && filter === 'all' && taskId === 'all') {
      return rawPages;
    }

    return rawPages
      .map((page) => {
        // Filter by selected completed task if specific task is picked
        if (taskId !== 'all' && !page.associatedTaskIds.includes(taskId)) {
          return null;
        }

        // Filter ayahs and words based on search and status filter
        const filteredAyahs = page.ayahs
          .map((ayah) => {
            const filteredWords = ayah.words
              .map((word) => {
                let occurrences = word.occurrences || [];

                // If specific task is selected, filter occurrences belonging to that task or review type
                if (taskId !== 'all') {
                  occurrences = occurrences.filter(o => !o.sourceReviewTaskId || o.sourceReviewTaskId === taskId);
                }

                // Filter by mistake status
                if (filter === 'wrong') {
                  occurrences = occurrences.filter(o => o.status === 2);
                } else if (filter === 'missing') {
                  occurrences = occurrences.filter(o => o.status === 3);
                } else if (filter === 'extra') {
                  occurrences = occurrences.filter(o => o.status === 4);
                }

                if (occurrences.length === 0 && filter !== 'all') {
                  return null;
                }

                // Filter by search query if present
                if (query) {
                  const matchWord = word.expectedWord?.toLowerCase().includes(query);
                  const matchSpoken = occurrences.some(o => o.spokenWord?.toLowerCase().includes(query));
                  const matchAyahNum = String(ayah.ayahNumber).includes(query);
                  const matchSurah = ayah.surahNameArabic?.toLowerCase().includes(query);
                  const matchPage = String(page.pageNumber).includes(query);

                  if (!matchWord && !matchSpoken && !matchAyahNum && !matchSurah && !matchPage) {
                    return null;
                  }
                }

                return {
                  ...word,
                  occurrences
                };
              })
              .filter((w): w is ReviewTaskWordError => w !== null);

            if (filteredWords.length === 0) {
              return null;
            }

            return {
              ...ayah,
              words: filteredWords
            };
          })
          .filter((a): a is ReviewTaskAyahErrors => a !== null);

        if (filteredAyahs.length === 0) {
          // If page didn't have errors and matches query on page / surah names
          if (!page.hasErrors && query) {
            const matchPageNum = String(page.pageNumber).includes(query);
            const matchSurah = page.surahNames?.toLowerCase().includes(query);
            if (matchPageNum || matchSurah) {
              return page;
            }
          }
          return null;
        }

        const totalMistakes = filteredAyahs.reduce(
          (acc, a) => acc + a.words.reduce((wAcc, w) => wAcc + w.occurrences.length, 0),
          0
        );

        return {
          ...page,
          ayahs: filteredAyahs,
          hasErrors: filteredAyahs.length > 0,
          totalMistakes
        };
      })
      .filter((p): p is FocusPageMistakes => p !== null);
  });

  ngOnInit(): void {
    this.routeSub = this.route.paramMap.subscribe(params => {
      let id = params.get('planId');
      if (!id) {
        id = this.activePlanService.currentPlanId();
      }
      this.planId.set(id);
      if (id) {
        this.loadFocusAreas(id);
      } else {
        this.error.set('معرّف الخطة غير صالح.');
        this.isLoading.set(false);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.routeSub) {
      this.routeSub.unsubscribe();
    }
  }

  isTaskCompleted(task: PlanReviewTask): boolean {
    if (!task) return false;
    return task.status === PlanItemStatus.Completed ||
           (task.status as any) === 2 ||
           (task.status as any) === 'Completed' ||
           !!task.completedAt;
  }

  loadFocusAreas(id: string): void {
    this.isLoading.set(true);
    this.error.set(null);

    forkJoin({
      planRes: this.planService.getPlanById(id).pipe(
        catchError((err) => {
          console.error('Failed to load plan by id:', err);
          return of({ isSuccess: false, data: null, message: 'تعذر تحميل بيانات الخطة.' });
        })
      ),
      metadataRes: this.quranMetadataService.getQuranMetadata().pipe(
        catchError((err) => {
          console.error('Failed to load Quran metadata:', err);
          return of({ surahs: [], juzs: [] });
        })
      ),
    }).subscribe({
      next: ({ planRes, metadataRes }) => {
        this.surahsMetadata = metadataRes?.surahs || [];

        const isPlanSuccess = (planRes as any)?.isSuccess ?? (planRes as any)?.success;
        if (isPlanSuccess && planRes.data) {
          const planData = planRes.data as GetPlanDetailsResponse;
          this.plan.set(planData);

          // Filter ONLY Completed Review Tasks
          const allReviewTasks = planData.reviewTasks || [];
          const completedTasks = allReviewTasks.filter(t => this.isTaskCompleted(t));
          this.completedReviewTasks.set(completedTasks);

          if (completedTasks.length > 0) {
            // ONLY send requests to get mistakes for COMPLETED review tasks
            const taskMistakeRequests = completedTasks.map(t =>
              this.planService.getReviewTaskMistakes(t.taskId).pipe(
                catchError(err => {
                  console.error(`Failed to load mistakes for completed task ${t.taskId}:`, err);
                  return of({ isSuccess: false, success: false, data: null, message: 'Error' } as unknown as ApiResponse<GetReviewTaskMistakesResponse>);
                })
              )
            );

            forkJoin(taskMistakeRequests).subscribe({
              next: (mistakesResponses) => {
                this.aggregatePlanMistakes(completedTasks, mistakesResponses);
                this.isLoading.set(false);
              },
              error: (err) => {
                console.error('Error fetching review tasks mistakes:', err);
                this.aggregatePlanMistakes(completedTasks, []);
                this.isLoading.set(false);
              }
            });
          } else {
            // No completed review tasks yet
            this.pagesMistakes.set([]);
            this.isLoading.set(false);
          }
        } else {
          this.error.set((planRes as any)?.message || 'تعذر تحميل تفاصيل الخطة.');
          this.isLoading.set(false);
        }
      },
      error: (err) => {
        console.error('Error loading focus areas data:', err);
        this.error.set('تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت وإعادة المحاولة.');
        this.isLoading.set(false);
      }
    });
  }

  private aggregatePlanMistakes(
    completedTasks: PlanReviewTask[],
    mistakesResponses: (ApiResponse<GetReviewTaskMistakesResponse> | any)[]
  ): void {
    const pagesMap = new Map<number, FocusPageMistakes>();

    // Map each task's pages and task IDs
    completedTasks.forEach((task, index) => {
      const taskPages: number[] = [];
      if (task.pages) {
        task.pages.forEach((p: any) => {
          if (typeof p === 'number') {
            taskPages.push(p);
          } else if (p && p.pageNumbers) {
            p.pageNumbers.forEach((pn: number) => taskPages.push(pn));
          }
        });
      }

      // Initialize page entries for this completed task
      taskPages.forEach(pageNum => {
        if (!pagesMap.has(pageNum)) {
          pagesMap.set(pageNum, {
            pageNumber: pageNum,
            surahNames: this.getSurahNamesForPage(pageNum),
            hasErrors: false,
            emptyMessage: 'لا توجد أخطاء مسجلة في هذه الصفحة.',
            ayahs: [],
            totalMistakes: 0,
            isExpanded: true,
            associatedTaskIds: [task.taskId]
          });
        } else {
          const entry = pagesMap.get(pageNum)!;
          if (!entry.associatedTaskIds.includes(task.taskId)) {
            entry.associatedTaskIds.push(task.taskId);
          }
        }
      });

      // Process mistakes response corresponding to this task
      const res = mistakesResponses[index];
      const isSuccess = res?.isSuccess ?? res?.success;
      if (isSuccess && res.data?.pages) {
        res.data.pages.forEach((pageErr: ReviewTaskPageErrors) => {
          const pageNum = pageErr.pageNumber;
          if (!pagesMap.has(pageNum)) {
            pagesMap.set(pageNum, {
              pageNumber: pageNum,
              surahNames: this.getSurahNamesForPage(pageNum),
              hasErrors: pageErr.hasErrors,
              emptyMessage: pageErr.emptyMessage || 'لا توجد أخطاء مسجلة في هذه الصفحة.',
              ayahs: [],
              totalMistakes: 0,
              isExpanded: true,
              associatedTaskIds: [task.taskId]
            });
          }

          const pageEntry = pagesMap.get(pageNum)!;
          if (!pageEntry.associatedTaskIds.includes(task.taskId)) {
            pageEntry.associatedTaskIds.push(task.taskId);
          }

          if (pageErr.hasErrors && pageErr.ayahs && pageErr.ayahs.length > 0) {
            pageEntry.hasErrors = true;
            this.mergeAyahsIntoPage(pageEntry, pageErr.ayahs, task.taskId);
          }
        });
      }
    });

    // Convert map to sorted array: Pages with errors first, then by pageNumber ascending
    const sortedPages = Array.from(pagesMap.values()).sort((a, b) => {
      if (a.hasErrors && !b.hasErrors) return -1;
      if (!a.hasErrors && b.hasErrors) return 1;
      return a.pageNumber - b.pageNumber;
    });

    // Calculate total mistakes for each page
    sortedPages.forEach(p => {
      p.totalMistakes = p.ayahs.reduce(
        (acc, a) => acc + a.words.reduce((wAcc, w) => wAcc + (w.occurrences?.length || 0), 0),
        0
      );
    });

    this.pagesMistakes.set(sortedPages);
  }

  private mergeAyahsIntoPage(
    targetPage: FocusPageMistakes,
    incomingAyahs: ReviewTaskAyahErrors[],
    taskId: string
  ): void {
    incomingAyahs.forEach(inAyah => {
      let existingAyah = targetPage.ayahs.find(
        a => a.surahNumber === inAyah.surahNumber && a.ayahNumber === inAyah.ayahNumber
      );

      if (!existingAyah) {
        existingAyah = {
          surahNumber: inAyah.surahNumber,
          surahNameArabic: inAyah.surahNameArabic,
          ayahNumber: inAyah.ayahNumber,
          words: []
        };
        targetPage.ayahs.push(existingAyah);
      }

      // Merge words
      inAyah.words.forEach(inWord => {
        let existingWord = existingAyah!.words.find(
          w => w.globalIndex === inWord.globalIndex || w.expectedWord === inWord.expectedWord
        );

        if (!existingWord) {
          existingWord = {
            globalIndex: inWord.globalIndex,
            wordNumber: inWord.wordNumber,
            expectedWord: inWord.expectedWord,
            occurrences: []
          };
          existingAyah!.words.push(existingWord);
        }

        // Merge occurrences with deduplication
        inWord.occurrences.forEach(inOcc => {
          const occWithTaskId = {
            ...inOcc,
            sourceReviewTaskId: inOcc.sourceReviewTaskId || taskId
          };
          const exists = existingWord!.occurrences.some(
            o => o.recitationResultId === inOcc.recitationResultId ||
                 (o.occurredAt === inOcc.occurredAt && o.status === inOcc.status && o.spokenWord === inOcc.spokenWord)
          );
          if (!exists) {
            existingWord!.occurrences.push(occWithTaskId);
          }
        });
      });
    });
  }

  // ─── UI Actions & Helpers ─────────────────────────────────────────────────

  togglePage(pageNumber: number): void {
    const list = this.pagesMistakes().map(p => {
      if (p.pageNumber === pageNumber) {
        return { ...p, isExpanded: !p.isExpanded };
      }
      return p;
    });
    this.pagesMistakes.set(list);
  }

  expandAllPages(): void {
    const list = this.pagesMistakes().map(p => ({ ...p, isExpanded: true }));
    this.pagesMistakes.set(list);
  }

  collapseAllPages(): void {
    const list = this.pagesMistakes().map(p => ({ ...p, isExpanded: false }));
    this.pagesMistakes.set(list);
  }

  setMistakeFilter(filter: MistakeStatusFilter): void {
    this.selectedMistakeFilter.set(filter);
  }

  setTaskFilter(taskId: string): void {
    this.selectedTaskId.set(taskId);
  }

  onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.searchQuery.set(input?.value || '');
  }

  clearSearch(): void {
    this.searchQuery.set('');
  }

  retryLoad(): void {
    const id = this.planId();
    if (id) {
      this.loadFocusAreas(id);
    }
  }

  goBack(): void {
    const id = this.planId();
    if (id) {
      this.router.navigate(['/app/plans', id]);
    } else {
      this.router.navigate(['/app/plans']);
    }
  }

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

  getTaskLabel(task: PlanReviewTask): string {
    const type = task.reviewType === ReviewType.FarReview ? 'مراجعة بعيدة' : 'مراجعة قريبة';
    const flatPages: number[] = [];
    if (task.pages) {
      task.pages.forEach((p: any) => {
        if (typeof p === 'number') flatPages.push(p);
        else if (p && p.pageNumbers) flatPages.push(...p.pageNumbers);
      });
    }
    const pageText = flatPages.length > 0
      ? `(صفحة ${this.toArabicDigits(Math.min(...flatPages))} - ${this.toArabicDigits(Math.max(...flatPages))})`
      : '';
    return `${type} #${this.toArabicDigits(task.orderIndex + 1 || 1)} ${pageText}`;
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
        return 'خطأ غير محدد';
    }
  }

  getWordStatusClass(status: number): string {
    switch (status) {
      case 2:
        return 'badge-wrong';
      case 3:
        return 'badge-missing';
      case 4:
        return 'badge-extra';
      default:
        return 'badge-unknown';
    }
  }

  formatDate(dateStr: string): string {
    try {
      const d = new Date(dateStr);
      return new Intl.DateTimeFormat('ar-SA', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    } catch {
      return dateStr;
    }
  }

  toArabicDigits(val: number | string): string {
    return String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }
}
