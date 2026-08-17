import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { SessionDetailsComponent } from './session-details.component';
import { PlanService } from '../services/plan.service';
import { QuranMetadataService } from '../services/quran-metadata.service';
import { MutashabihatService } from '../services/mutashabihat.service';
import { PlanItemStatus, PlanStatus } from '../models/plan.models';

describe('SessionDetailsComponent', () => {
  let component: SessionDetailsComponent;
  let fixture: ComponentFixture<SessionDetailsComponent>;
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
      memorizationPageNumbers: [562, 563, 564, 565],
      reviewPageNumbers: [],
      memorizationSessions: [
        {
          sessionId: 'session-abc-1',
          orderIndex: 0,
          pages: [562, 563],
          status: PlanItemStatus.Completed,
          completedAt: '2026-08-03T10:00:00Z',
        },
        {
          sessionId: 'session-abc-2',
          orderIndex: 1,
          pages: [564, 565],
          status: PlanItemStatus.Available,
        },
      ],
      reviewTasks: [],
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
      {
        id: 68,
        name: 'Al-Qalam',
        nameSimple: 'Al-Qalam',
        nameArabic: 'القلم',
        revelationOrder: 2,
        revelationPlace: 'makkah',
        versesCount: 52,
        bismillahPre: 1,
        startPage: 564,
        endPage: 566,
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
    planServiceSpy = jasmine.createSpyObj('PlanService', ['getPlanById']);
    quranMetadataSpy = jasmine.createSpyObj('QuranMetadataService', ['getQuranMetadata']);
    mutashabihatSpy = jasmine.createSpyObj('MutashabihatService', ['getPageMutashabihat', 'getCachedPage']);

    planServiceSpy.getPlanById.and.returnValue(of(mockPlanDetailsResponse as any));
    quranMetadataSpy.getQuranMetadata.and.returnValue(of(mockQuranMetadata as any));
    mutashabihatSpy.getPageMutashabihat.and.returnValue(of(mockMutashabihatResponse as any));
    mutashabihatSpy.getCachedPage.and.returnValue(undefined);

    await TestBed.configureTestingModule({
      imports: [SessionDetailsComponent],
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
                  if (key === 'sessionId') return 'session-abc-1';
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

    fixture = TestBed.createComponent(SessionDetailsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the component and load session data', () => {
    expect(component).toBeTruthy();
    expect(component.plan?.planId).toBe('plan-123');
    expect(component.session?.sessionId).toBe('session-abc-1');
    expect(component.isLoading).toBeFalse();
  });

  it('should initialize pages state and auto-fetch first page mutashabihat', () => {
    expect(component.pagesState.length).toBe(2);
    expect(component.pagesState[0].pageNumber).toBe(562);
    expect(component.pagesState[0].isExpanded).toBeTrue();
    expect(mutashabihatSpy.getPageMutashabihat).toHaveBeenCalledWith(562);
    expect(component.pagesState[0].state).toBe('loaded');
  });

  it('should derive Arabic session labels and formatted values', () => {
    expect(component.sessionOrderArabic).toBe('١');
    expect(component.sessionStatusLabel).toBe('مكتملة');
    expect(component.pagesCountFormatted).toBe('صفحتان');
    expect(component.toArabicDigits(562)).toBe('٥٦٢');
  });

  it('should lazy load second page when toggled', () => {
    component.togglePage(563);
    const secondPage = component.pagesState.find((p) => p.pageNumber === 563);
    expect(secondPage?.isExpanded).toBeTrue();
    expect(mutashabihatSpy.getPageMutashabihat).toHaveBeenCalledWith(563);
  });

  it('should navigate back to plan details when goBack is called', () => {
    component.goBack();
    expect(router.navigate).toHaveBeenCalledWith(['/app/plans', 'plan-123']);
  });

  it('should handle session not found error', () => {
    const route = TestBed.inject(ActivatedRoute);
    spyOn(route.snapshot.paramMap, 'get').and.callFake((key: string) => {
      if (key === 'planId') return 'plan-123';
      if (key === 'sessionId') return 'non-existent-session';
      return null;
    });

    component.ngOnInit();
    expect(component.sessionNotFound).toBeTrue();
    expect(component.error).toContain('لم يتم العثور');
  });
});
