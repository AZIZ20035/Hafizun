import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { FocusAreasComponent } from './focus-areas.component';
import { PlanService } from '../services/plan.service';
import { QuranMetadataService } from '../services/quran-metadata.service';
import { ActivePlanService } from '@core/services/active-plan.service';
import { PlanItemStatus, PlanStatus, ReviewType } from '../models/plan.models';

describe('FocusAreasComponent', () => {
  let component: FocusAreasComponent;
  let fixture: ComponentFixture<FocusAreasComponent>;
  let planServiceSpy: jasmine.SpyObj<PlanService>;
  let quranMetadataSpy: jasmine.SpyObj<QuranMetadataService>;
  let activePlanServiceSpy: jasmine.SpyObj<ActivePlanService>;
  let router: Router;

  const mockPlanDetailsResponse = {
    success: true,
    isSuccess: true,
    data: {
      planId: 'plan-123',
      planName: 'خطة حفظ جزء تبارك',
      status: PlanStatus.Active,
      createdAt: '2026-08-01T00:00:00Z',
      estimatedEndDate: '2026-09-01T00:00:00Z',
      currentStreak: 5,
      longestStreak: 10,
      completedDays: 12,
      totalDays: 30,
      completedSessions: 8,
      totalSessions: 20,
      absenceDaysCount: 1,
      maxAllowedAbsenceDays: 4,
      memorizationSessions: [],
      reviewTasks: [
        {
          taskId: 'task-completed-1',
          reviewType: ReviewType.NearReview,
          status: PlanItemStatus.Completed,
          pages: [562, 563],
          completedAt: '2026-08-05T10:00:00Z',
        },
        {
          taskId: 'task-locked-2',
          reviewType: ReviewType.FarReview,
          status: PlanItemStatus.Locked,
          pages: [564, 565],
          completedAt: null,
        },
        {
          taskId: 'task-available-3',
          reviewType: ReviewType.NearReview,
          status: PlanItemStatus.Available,
          pages: [566],
          completedAt: null,
        },
      ],
    },
  };

  const mockMistakesResponse = {
    success: true,
    isSuccess: true,
    data: {
      totalMistakes: 2,
      pages: [
        {
          pageNumber: 562,
          hasErrors: true,
          emptyMessage: '',
          ayahs: [
            {
              surahNumber: 67,
              surahNameArabic: 'سورة الملك',
              ayahNumber: 2,
              words: [
                {
                  globalIndex: 12,
                  wordNumber: 3,
                  expectedWord: 'لِيَبْلُوَكُمْ',
                  occurrences: [
                    {
                      recitationResultId: 'res-1',
                      sourceType: 'Review',
                      sourceTypeArabic: 'مراجعة',
                      sourceReviewTaskId: 'task-completed-1',
                      occurredAt: '2026-08-05T10:00:00Z',
                      spokenWord: 'ليبتليكم',
                      status: 2, // wrong pronunciation
                    },
                    {
                      recitationResultId: 'res-2',
                      sourceType: 'Memorization',
                      sourceTypeArabic: 'حفظ جديد',
                      occurredAt: '2026-08-04T10:00:00Z',
                      spokenWord: null,
                      status: 3, // missing
                    }
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  };

  const mockQuranMetadataResponse = {
    surahs: [
      {
        id: 67,
        name: 'Al-Mulk',
        nameArabic: 'الملك',
        startPage: 562,
        endPage: 564,
      },
    ],
    juzs: [],
  };

  beforeEach(async () => {
    planServiceSpy = jasmine.createSpyObj('PlanService', ['getPlanById', 'getReviewTaskMistakes']);
    quranMetadataSpy = jasmine.createSpyObj('QuranMetadataService', ['getQuranMetadata']);
    activePlanServiceSpy = jasmine.createSpyObj('ActivePlanService', ['currentPlanId']);

    planServiceSpy.getPlanById.and.returnValue(of(mockPlanDetailsResponse as any));
    planServiceSpy.getReviewTaskMistakes.and.returnValue(of(mockMistakesResponse as any));
    quranMetadataSpy.getQuranMetadata.and.returnValue(of(mockQuranMetadataResponse as any));

    await TestBed.configureTestingModule({
      imports: [FocusAreasComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: () => 'plan-123' } },
            paramMap: of({ get: () => 'plan-123' }),
          },
        },
        { provide: PlanService, useValue: planServiceSpy },
        { provide: QuranMetadataService, useValue: quranMetadataSpy },
        { provide: ActivePlanService, useValue: activePlanServiceSpy },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate');

    fixture = TestBed.createComponent(FocusAreasComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should only send requests to get mistakes for COMPLETED review tasks', () => {
    expect(component).toBeTruthy();
    expect(component.completedReviewTasks().length).toBe(1);
    expect(component.completedReviewTasks()[0].taskId).toBe('task-completed-1');

    // Verify only task-completed-1 was requested, NOT locked or available tasks
    expect(planServiceSpy.getReviewTaskMistakes).toHaveBeenCalledTimes(1);
    expect(planServiceSpy.getReviewTaskMistakes).toHaveBeenCalledWith('task-completed-1');
  });

  it('should filter mistakes by selected completed task', () => {
    component.setTaskFilter('task-completed-1');
    expect(component.selectedTaskId()).toBe('task-completed-1');
    expect(component.filteredPagesMistakes().length).toBe(1);

    component.setTaskFilter('non-existent-task');
    expect(component.filteredPagesMistakes().length).toBe(0);
  });

  it('should filter mistakes by status', () => {
    component.setMistakeFilter('wrong');
    expect(component.selectedMistakeFilter()).toBe('wrong');

    const filtered = component.filteredPagesMistakes();
    expect(filtered.length).toBe(1);
    const ayah = filtered[0].ayahs[0];
    expect(ayah.words[0].occurrences.length).toBe(1);
    expect(ayah.words[0].occurrences[0].status).toBe(2);
  });

  it('should search mistakes by text', () => {
    component.searchQuery.set('الملك');
    expect(component.filteredPagesMistakes().length).toBe(1);

    component.searchQuery.set('غير موجود');
    expect(component.filteredPagesMistakes().length).toBe(0);
  });

  it('should expand and collapse pages', () => {
    component.collapseAllPages();
    expect(component.pagesMistakes().every(p => !p.isExpanded)).toBeTrue();

    component.expandAllPages();
    expect(component.pagesMistakes().every(p => p.isExpanded)).toBeTrue();

    component.togglePage(562);
    expect(component.pagesMistakes().find(p => p.pageNumber === 562)?.isExpanded).toBeFalse();
  });

  it('should format numbers to Arabic digits', () => {
    expect(component.toArabicDigits(123)).toBe('١٢٣');
  });

  it('should return correct badge class and text for word statuses', () => {
    expect(component.getWordStatusText(2)).toBe('خطأ نطق');
    expect(component.getWordStatusClass(2)).toBe('badge-wrong');
    expect(component.getWordStatusText(3)).toBe('نسيان');
    expect(component.getWordStatusClass(3)).toBe('badge-missing');
    expect(component.getWordStatusText(4)).toBe('زيادة');
    expect(component.getWordStatusClass(4)).toBe('badge-extra');
  });
});
