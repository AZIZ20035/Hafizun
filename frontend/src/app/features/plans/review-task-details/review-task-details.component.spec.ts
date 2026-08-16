import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { ReviewTaskDetailsComponent } from './review-task-details.component';
import { PlanService } from '../services/plan.service';
import { QuranMetadataService } from '../services/quran-metadata.service';
import { MutashabihatService } from '../services/mutashabihat.service';
import { PlanItemStatus, PlanStatus, ReviewType } from '../models/plan.models';

describe('ReviewTaskDetailsComponent', () => {
  let component: ReviewTaskDetailsComponent;
  let fixture: ComponentFixture<ReviewTaskDetailsComponent>;
  let planServiceSpy: jasmine.SpyObj<PlanService>;
  let quranMetadataSpy: jasmine.SpyObj<QuranMetadataService>;
  let mutashabihatSpy: jasmine.SpyObj<MutashabihatService>;
  let router: Router;

  const mockPlanDetailsResponse = {
    success: true,
    isSuccess: true,
    data: {
      planId: 'plan-123',
      planName: 'خطة حفظ جزء تبارك',
      status: PlanStatus.Active,
      createdAt: '2026-08-01T00:00:00Z',
      nextGenerationDate: '2026-08-15T00:00:00Z',
      updatedAt: '2026-08-01T00:00:00Z',
      memorizationSessionDays: [0, 2, 4],
      pagesCountPerSession: 2,
      memorizationPageNumbers: [562, 563],
      reviewPageNumbers: [562, 563],
      memorizationSessions: [],
      reviewTasks: [
        {
          taskId: 'task-456',
          reviewType: ReviewType.NearReview,
          status: PlanItemStatus.Completed,
          pages: [562, 563],
          completedAt: '2026-08-05T10:00:00Z',
        },
      ],
    },
  };

  const mockMistakesResponse = {
    success: true,
    isSuccess: true,
    data: {
      currentPlanId: 'plan-123',
      totalMistakes: 2,
      pages: [
        {
          pageNumber: 562,
          hasErrors: true,
          emptyMessage: '',
          ayahs: [
            {
              surahNumber: 67,
              surahNameArabic: 'الملك',
              ayahNumber: 2,
              words: [
                {
                  globalIndex: 10,
                  wordNumber: 5,
                  expectedWord: 'خَلَقَ',
                  occurrences: [
                    {
                      recitationResultId: 'result-999',
                      sourceType: 'Memorization',
                      sourceTypeArabic: 'جلسة حفظ',
                      planId: 'plan-123',
                      isCurrentPlan: true,
                      occurredAt: '2026-08-03T10:00:00Z',
                      spokenWord: 'جَعَلَ',
                      status: 2,
                    },
                    {
                      recitationResultId: 'result-888',
                      sourceType: 'Review',
                      sourceTypeArabic: 'مهمة مراجعة',
                      planId: 'plan-old-999',
                      isCurrentPlan: false,
                      occurredAt: '2026-07-20T10:00:00Z',
                      spokenWord: 'خَلَقْنا',
                      status: 2,
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  };

  const mockQuranMetadata = {
    juzs: [],
    surahs: [
      {
        id: 67,
        name: 'Al-Mulk',
        nameSimple: 'Al-Mulk',
        nameArabic: 'الملك',
        revelationOrder: 77,
        revelationPlace: 'makkah',
        versesCount: 30,
        bismillahPre: 1,
        startPage: 562,
        endPage: 564,
        pageCount: 3,
      },
    ],
  };

  const mockMutashabihatResponse = {
    success: true,
    isSuccess: true,
    data: {
      pageNumber: 562,
      ayahs: [
        {
          surahNumber: 67,
          surahNameArabic: 'الملك',
          ayahNumber: 2,
          ayahTextArabic: 'الَّذِي خَلَقَ الْمَوْتَ وَالْحَيَاةَ لِيَبْلُوَكُمْ أَيُّكُمْ أَحْسَنُ عَمَلًا',
          phrases: [
            {
              phraseId: 201,
              phraseTextArabic: 'أَيُّكُمْ أَحْسَنُ عَمَلًا',
              statistics: {
                surahCount: 3,
                ayahCount: 3,
                totalOccurrenceCount: 3,
              },
              source: {
                surahNumber: 11,
                ayahNumber: 7,
                fromWordIndex: 10,
                toWordIndex: 12,
                sourcePhraseTextArabic: 'أَيُّكُمْ أَحْسَنُ عَمَلًا',
              },
              occurrencesInRequestedAyah: [{ fromWordIndex: 5, toWordIndex: 7 }],
              similarOccurrences: [
                {
                  surahNumber: 11,
                  surahNameArabic: 'هود',
                  ayahNumber: 7,
                  ayahTextArabic: 'وَهُوَ الَّذِي خَلَقَ السَّمَاوَاتِ وَالْأَرْضَ فِي سِتَّةِ أَيَّامٍ... لِيَبْلُوَكُمْ أَيُّكُمْ أَحْسَنُ عَمَلًا',
                  ranges: [{ fromWordIndex: 10, toWordIndex: 12 }],
                },
              ],
            },
          ],
        },
      ],
    },
  };

  beforeEach(async () => {
    planServiceSpy = jasmine.createSpyObj('PlanService', ['getPlanById', 'getReviewTaskMistakes']);
    quranMetadataSpy = jasmine.createSpyObj('QuranMetadataService', ['getQuranMetadata']);
    mutashabihatSpy = jasmine.createSpyObj('MutashabihatService', ['getPageMutashabihat', 'getCachedPage']);

    planServiceSpy.getPlanById.and.returnValue(of(mockPlanDetailsResponse as any));
    planServiceSpy.getReviewTaskMistakes.and.returnValue(of(mockMistakesResponse as any));
    quranMetadataSpy.getQuranMetadata.and.returnValue(of(mockQuranMetadata as any));
    mutashabihatSpy.getPageMutashabihat.and.returnValue(of(mockMutashabihatResponse as any));
    mutashabihatSpy.getCachedPage.and.returnValue(undefined);

    await TestBed.configureTestingModule({
      imports: [ReviewTaskDetailsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: {
                get: (key: string) => {
                  if (key === 'planId') return 'plan-123';
                  if (key === 'taskId') return 'task-456';
                  return null;
                },
              },
            },
          },
        },
        { provide: PlanService, useValue: planServiceSpy },
        { provide: QuranMetadataService, useValue: quranMetadataSpy },
        { provide: MutashabihatService, useValue: mutashabihatSpy },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate');

    fixture = TestBed.createComponent(ReviewTaskDetailsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the component and load review task details & mistakes', () => {
    expect(component).toBeTruthy();
    expect(component.plan?.planId).toBe('plan-123');
    expect(component.task?.taskId).toBe('task-456');
    expect(component.totalMistakesCount).toBe(2);
    expect(component.totalMistakesAllPlans).toBe(2);
    expect(component.totalMistakesCurrentPlan).toBe(1);
    expect(component.isLoading).toBeFalse();
  });

  it('should initialize pages state and auto-fetch first page mutashabihat', () => {
    expect(component.pagesState.length).toBe(2);
    expect(component.pagesState[0].pageNumber).toBe(562);
    expect(component.pagesState[0].isExpanded).toBeTrue();
    expect(component.pagesState[0].hasMistakes).toBeTrue();
    expect(component.pagesState[0].ayahMistakes.length).toBe(1);
    expect(component.pagesState[0].ayahMistakes[0].words[0].occurrences.length).toBe(2);
    expect(mutashabihatSpy.getPageMutashabihat).toHaveBeenCalledWith(562);
    expect(component.pagesState[0].mutashabihatState).toBe('loaded');
  });

  it('should filter mistakes when switching between all and currentPlan filter', () => {
    // Initially 'all'
    expect(component.mistakesFilter).toBe('all');
    expect(component.totalMistakesCount).toBe(2);
    expect(component.pagesState[0].ayahMistakes[0].words[0].occurrences.length).toBe(2);

    // Switch to currentPlan
    component.setMistakesFilter('currentPlan');
    expect(component.mistakesFilter).toBe('currentPlan');
    expect(component.totalMistakesCount).toBe(1);
    expect(component.pagesState[0].ayahMistakes[0].words[0].occurrences.length).toBe(1);
    expect(component.pagesState[0].ayahMistakes[0].words[0].occurrences[0].recitationResultId).toBe('result-999');

    // Switch back to all
    component.setMistakesFilter('all');
    expect(component.mistakesFilter).toBe('all');
    expect(component.totalMistakesCount).toBe(2);
    expect(component.pagesState[0].ayahMistakes[0].words[0].occurrences.length).toBe(2);
  });

  it('should correctly identify whether an occurrence is from the current plan', () => {
    const currentOcc = mockMistakesResponse.data.pages[0].ayahs[0].words[0].occurrences[0];
    const otherOcc = mockMistakesResponse.data.pages[0].ayahs[0].words[0].occurrences[1];

    expect(component.isOccurrenceFromCurrentPlan(currentOcc)).toBeTrue();
    expect(component.isOccurrenceFromCurrentPlan(otherOcc)).toBeFalse();
  });

  it('should derive Arabic task labels, status, and formatted values', () => {
    expect(component.taskTypeLabel).toBe('مراجعة قريبة');
    expect(component.taskStatusLabel).toBe('مكتملة');
    expect(component.pagesCountFormatted).toBe('صفحتان');
    expect(component.toArabicDigits(562)).toBe('٥٦٢');
  });

  it('should lazy load second page mutashabihat when page is toggled', () => {
    component.togglePage(563);
    const secondPage = component.pagesState.find((p) => p.pageNumber === 563);
    expect(secondPage?.isExpanded).toBeTrue();
    expect(mutashabihatSpy.getPageMutashabihat).toHaveBeenCalledWith(563);
  });

  it('should navigate back to plan details when goBack is called', () => {
    component.goBack();
    expect(router.navigate).toHaveBeenCalledWith(['/app/plans', 'plan-123']);
  });

  it('should handle task not found error', () => {
    const route = TestBed.inject(ActivatedRoute);
    spyOn(route.snapshot.paramMap, 'get').and.callFake((key: string) => {
      if (key === 'planId') return 'plan-123';
      if (key === 'taskId') return 'non-existent-task';
      return null;
    });

    component.ngOnInit();
    expect(component.taskNotFound).toBeTrue();
    expect(component.error).toContain('لم يتم العثور');
  });
});
