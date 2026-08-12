import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { MutashabihatService } from './mutashabihat.service';
import { ApiService } from '@core/http/api.service';
import { ApiResponse } from '@shared/models/api-response.model';
import { GetPageMutashabihatResponse } from '../models/mutashabihat.models';

describe('MutashabihatService', () => {
  let service: MutashabihatService;
  let apiServiceSpy: jasmine.SpyObj<ApiService>;

  const mockResponse: ApiResponse<GetPageMutashabihatResponse> = {
    success: true,
    isSuccess: true,
    message: '',
    data: {
      pageNumber: 563,
      ayahs: [
        {
          surahNumber: 67,
          surahNameArabic: 'الملك',
          ayahNumber: 14,
          ayahTextArabic: 'أَلَا يَعْلَمُ مَنْ خَلَقَ وَهُوَ اللَّطِيفُ الْخَبِيرُ',
          phrases: [
            {
              phraseId: 101,
              phraseTextArabic: 'وَهُوَ اللَّطِيفُ الْخَبِيرُ',
              statistics: {
                surahCount: 2,
                ayahCount: 2,
                totalOccurrenceCount: 2,
              },
              source: {
                surahNumber: 6,
                ayahNumber: 103,
                fromWordIndex: 6,
                toWordIndex: 9,
                sourcePhraseTextArabic: 'وَهُوَ اللَّطِيفُ الْخَبِيرُ',
              },
              occurrencesInRequestedAyah: [{ fromWordIndex: 5, toWordIndex: 8 }],
              similarOccurrences: [
                {
                  surahNumber: 6,
                  surahNameArabic: 'الأنعام',
                  ayahNumber: 103,
                  ayahTextArabic: 'لَّا تُدْرِكُهُ الْأَبْصَارُ وَهُوَ يُدْرِكُ الْأَبْصَارَ ۖ وَهُوَ اللَّطِيفُ الْخَبِيرُ',
                  ranges: [{ fromWordIndex: 6, toWordIndex: 9 }],
                },
              ],
            },
          ],
        },
      ],
    },
  };

  beforeEach(() => {
    const spy = jasmine.createSpyObj('ApiService', ['get']);

    TestBed.configureTestingModule({
      providers: [
        MutashabihatService,
        { provide: ApiService, useValue: spy },
      ],
    });

    service = TestBed.inject(MutashabihatService);
    apiServiceSpy = TestBed.inject(ApiService) as jasmine.SpyObj<ApiService>;
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should fetch mutashabihat from API and cache the result', (done) => {
    apiServiceSpy.get.and.returnValue(of(mockResponse));

    service.getPageMutashabihat(563).subscribe((res) => {
      expect(res.data).toEqual(mockResponse.data);
      expect(apiServiceSpy.get).toHaveBeenCalledWith('quran/pages/563/mutashabihat');

      // Check that cache is now populated
      const cached = service.getCachedPage(563);
      expect(cached).toEqual(mockResponse.data);

      // Subsequent call should return cached data without calling API again
      service.getPageMutashabihat(563).subscribe((cachedRes) => {
        expect(cachedRes.data).toEqual(mockResponse.data);
        expect(apiServiceSpy.get.calls.count()).toBe(1);
        done();
      });
    });
  });

  it('should clear cache correctly', () => {
    apiServiceSpy.get.and.returnValue(of(mockResponse));

    service.getPageMutashabihat(563).subscribe();
    expect(service.getCachedPage(563)).toBeDefined();

    service.clearCache(563);
    expect(service.getCachedPage(563)).toBeUndefined();
  });
});
