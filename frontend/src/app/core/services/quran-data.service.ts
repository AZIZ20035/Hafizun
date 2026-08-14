import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { ApiService } from '../http/api.service';
import { ApiResponse } from '@shared/models/api-response.model';

export interface Surah {
  id: number;
  nameArabic: string;
  nameEnglish: string;
  totalAyahs: number;
  revelationType: 'مكية' | 'مدنية';
  juz: number;
}

export interface QuranWordToken {
  id: string;
  surahId: number;
  ayahNumber: number;
  wordIndex: number;
  text: string;
  cleanText: string;
  /** True when token is an end-of-ayah digit marker (matches BE GlobalIndex). */
  isAyahMarker?: boolean;
}

export interface QuranAyahData {
  surahId: number;
  ayahNumber: number;
  text: string;
  words: QuranWordToken[];
}

// Complete list of 114 Surahs of the Holy Quran
const ALL_114_SURAHS: Surah[] = [
  { id: 1, nameArabic: 'الفاتحة', nameEnglish: 'Al-Fatihah', totalAyahs: 7, revelationType: 'مكية', juz: 1 },
  { id: 2, nameArabic: 'البقرة', nameEnglish: 'Al-Baqarah', totalAyahs: 286, revelationType: 'مدنية', juz: 1 },
  { id: 3, nameArabic: 'آل عمران', nameEnglish: 'Ali \'Imran', totalAyahs: 200, revelationType: 'مدنية', juz: 3 },
  { id: 4, nameArabic: 'النساء', nameEnglish: 'An-Nisa\'', totalAyahs: 176, revelationType: 'مدنية', juz: 4 },
  { id: 5, nameArabic: 'المائدة', nameEnglish: 'Al-Ma\'idah', totalAyahs: 120, revelationType: 'مدنية', juz: 6 },
  { id: 6, nameArabic: 'الأنعام', nameEnglish: 'Al-An\'am', totalAyahs: 165, revelationType: 'مكية', juz: 7 },
  { id: 7, nameArabic: 'الأعراف', nameEnglish: 'Al-A\'raf', totalAyahs: 206, revelationType: 'مكية', juz: 8 },
  { id: 8, nameArabic: 'الأنفال', nameEnglish: 'Al-Anfal', totalAyahs: 75, revelationType: 'مدنية', juz: 9 },
  { id: 9, nameArabic: 'التوبة', nameEnglish: 'At-Tawbah', totalAyahs: 129, revelationType: 'مدنية', juz: 10 },
  { id: 10, nameArabic: 'يونس', nameEnglish: 'Yunus', totalAyahs: 109, revelationType: 'مكية', juz: 11 },
  { id: 11, nameArabic: 'هود', nameEnglish: 'Hud', totalAyahs: 123, revelationType: 'مكية', juz: 11 },
  { id: 12, nameArabic: 'يوسف', nameEnglish: 'Yusuf', totalAyahs: 111, revelationType: 'مكية', juz: 12 },
  { id: 13, nameArabic: 'الرعد', nameEnglish: 'Ar-Ra\'d', totalAyahs: 43, revelationType: 'مدنية', juz: 13 },
  { id: 14, nameArabic: 'إبراهيم', nameEnglish: 'Ibrahim', totalAyahs: 52, revelationType: 'مكية', juz: 13 },
  { id: 15, nameArabic: 'الحجر', nameEnglish: 'Al-Hijr', totalAyahs: 99, revelationType: 'مكية', juz: 14 },
  { id: 16, nameArabic: 'النحل', nameEnglish: 'An-Nahl', totalAyahs: 128, revelationType: 'مكية', juz: 14 },
  { id: 17, nameArabic: 'الإسراء', nameEnglish: 'Al-Isra\'', totalAyahs: 111, revelationType: 'مكية', juz: 15 },
  { id: 18, nameArabic: 'الكهف', nameEnglish: 'Al-Kahf', totalAyahs: 110, revelationType: 'مكية', juz: 15 },
  { id: 19, nameArabic: 'مريم', nameEnglish: 'Maryam', totalAyahs: 98, revelationType: 'مكية', juz: 16 },
  { id: 20, nameArabic: 'طه', nameEnglish: 'Taha', totalAyahs: 135, revelationType: 'مكية', juz: 16 },
  { id: 21, nameArabic: 'الأنبياء', nameEnglish: 'Al-Anbiya\'', totalAyahs: 112, revelationType: 'مكية', juz: 17 },
  { id: 22, nameArabic: 'الحج', nameEnglish: 'Al-Hajj', totalAyahs: 78, revelationType: 'مدنية', juz: 17 },
  { id: 23, nameArabic: 'المؤمنون', nameEnglish: 'Al-Mu\'minun', totalAyahs: 118, revelationType: 'مكية', juz: 18 },
  { id: 24, nameArabic: 'النور', nameEnglish: 'An-Nur', totalAyahs: 64, revelationType: 'مدنية', juz: 18 },
  { id: 25, nameArabic: 'الفرقان', nameEnglish: 'Al-Furqan', totalAyahs: 77, revelationType: 'مكية', juz: 18 },
  { id: 26, nameArabic: 'الشعراء', nameEnglish: 'Ash-Shu\'ara\'', totalAyahs: 227, revelationType: 'مكية', juz: 19 },
  { id: 27, nameArabic: 'النمل', nameEnglish: 'An-Naml', totalAyahs: 93, revelationType: 'مكية', juz: 19 },
  { id: 28, nameArabic: 'القصص', nameEnglish: 'Al-Qasas', totalAyahs: 88, revelationType: 'مكية', juz: 20 },
  { id: 29, nameArabic: 'العنكبوت', nameEnglish: 'Al-\'Ankabut', totalAyahs: 69, revelationType: 'مكية', juz: 20 },
  { id: 30, nameArabic: 'الروم', nameEnglish: 'Ar-Rum', totalAyahs: 60, revelationType: 'مكية', juz: 21 },
  { id: 31, nameArabic: 'لقمان', nameEnglish: 'Luqman', totalAyahs: 34, revelationType: 'مكية', juz: 21 },
  { id: 32, nameArabic: 'السجدة', nameEnglish: 'As-Sajdah', totalAyahs: 30, revelationType: 'مكية', juz: 21 },
  { id: 33, nameArabic: 'الأحزاب', nameEnglish: 'Al-Ahzab', totalAyahs: 73, revelationType: 'مدنية', juz: 21 },
  { id: 34, nameArabic: 'سبأ', nameEnglish: 'Saba\'', totalAyahs: 54, revelationType: 'مكية', juz: 22 },
  { id: 35, nameArabic: 'فاطر', nameEnglish: 'Fatir', totalAyahs: 45, revelationType: 'مكية', juz: 22 },
  { id: 36, nameArabic: 'يس', nameEnglish: 'Ya-Sin', totalAyahs: 83, revelationType: 'مكية', juz: 22 },
  { id: 37, nameArabic: 'الصافات', nameEnglish: 'As-Saffat', totalAyahs: 182, revelationType: 'مكية', juz: 23 },
  { id: 38, nameArabic: 'ص', nameEnglish: 'Sad', totalAyahs: 88, revelationType: 'مكية', juz: 23 },
  { id: 39, nameArabic: 'الزمر', nameEnglish: 'Az-Zumar', totalAyahs: 75, revelationType: 'مكية', juz: 23 },
  { id: 40, nameArabic: 'غافر', nameEnglish: 'Ghafir', totalAyahs: 85, revelationType: 'مكية', juz: 24 },
  { id: 41, nameArabic: 'فصلت', nameEnglish: 'Fussilat', totalAyahs: 54, revelationType: 'مكية', juz: 24 },
  { id: 42, nameArabic: 'الشورى', nameEnglish: 'Ash-Shura', totalAyahs: 53, revelationType: 'مكية', juz: 25 },
  { id: 43, nameArabic: 'الزخرف', nameEnglish: 'Az-Zukhruf', totalAyahs: 89, revelationType: 'مكية', juz: 25 },
  { id: 44, nameArabic: 'الدخان', nameEnglish: 'Ad-Dukhan', totalAyahs: 59, revelationType: 'مكية', juz: 25 },
  { id: 45, nameArabic: 'الجاثية', nameEnglish: 'Al-Jathiyah', totalAyahs: 37, revelationType: 'مكية', juz: 25 },
  { id: 46, nameArabic: 'الأحقاف', nameEnglish: 'Al-Ahqaf', totalAyahs: 35, revelationType: 'مكية', juz: 26 },
  { id: 47, nameArabic: 'محمد', nameEnglish: 'Muhammad', totalAyahs: 38, revelationType: 'مدنية', juz: 26 },
  { id: 48, nameArabic: 'الفتح', nameEnglish: 'Al-Fath', totalAyahs: 29, revelationType: 'مدنية', juz: 26 },
  { id: 49, nameArabic: 'الحجرات', nameEnglish: 'Al-Hujurat', totalAyahs: 18, revelationType: 'مدنية', juz: 26 },
  { id: 50, nameArabic: 'ق', nameEnglish: 'Qaf', totalAyahs: 45, revelationType: 'مكية', juz: 26 },
  { id: 51, nameArabic: 'الذاريات', nameEnglish: 'Adh-Dhariyat', totalAyahs: 60, revelationType: 'مكية', juz: 26 },
  { id: 52, nameArabic: 'الطور', nameEnglish: 'At-Tur', totalAyahs: 49, revelationType: 'مكية', juz: 27 },
  { id: 53, nameArabic: 'النجم', nameEnglish: 'An-Najm', totalAyahs: 62, revelationType: 'مكية', juz: 27 },
  { id: 54, nameArabic: 'القمر', nameEnglish: 'Al-Qamar', totalAyahs: 55, revelationType: 'مكية', juz: 27 },
  { id: 55, nameArabic: 'الرحمن', nameEnglish: 'Ar-Rahman', totalAyahs: 78, revelationType: 'مدنية', juz: 27 },
  { id: 56, nameArabic: 'الواقعة', nameEnglish: 'Al-Waqi\'ah', totalAyahs: 96, revelationType: 'مكية', juz: 27 },
  { id: 57, nameArabic: 'الحديد', nameEnglish: 'Al-Hadid', totalAyahs: 29, revelationType: 'مدنية', juz: 27 },
  { id: 58, nameArabic: 'المجادلة', nameEnglish: 'Al-Mujadila', totalAyahs: 22, revelationType: 'مدنية', juz: 28 },
  { id: 59, nameArabic: 'الحشر', nameEnglish: 'Al-Hashr', totalAyahs: 24, revelationType: 'مدنية', juz: 28 },
  { id: 60, nameArabic: 'الممتحنة', nameEnglish: 'Al-Mumtahanah', totalAyahs: 13, revelationType: 'مدنية', juz: 28 },
  { id: 61, nameArabic: 'الصف', nameEnglish: 'As-Saff', totalAyahs: 14, revelationType: 'مدنية', juz: 28 },
  { id: 62, nameArabic: 'الجمعة', nameEnglish: 'Al-Jumu\'ah', totalAyahs: 11, revelationType: 'مدنية', juz: 28 },
  { id: 63, nameArabic: 'المنافقون', nameEnglish: 'Al-Munafiqun', totalAyahs: 11, revelationType: 'مدنية', juz: 28 },
  { id: 64, nameArabic: 'التغابن', nameEnglish: 'At-Taghabun', totalAyahs: 18, revelationType: 'مدنية', juz: 28 },
  { id: 65, nameArabic: 'الطلاق', nameEnglish: 'At-Talaq', totalAyahs: 12, revelationType: 'مدنية', juz: 28 },
  { id: 66, nameArabic: 'التحريم', nameEnglish: 'At-Tahrim', totalAyahs: 12, revelationType: 'مدنية', juz: 28 },
  { id: 67, nameArabic: 'الملك', nameEnglish: 'Al-Mulk', totalAyahs: 30, revelationType: 'مكية', juz: 29 },
  { id: 68, nameArabic: 'القلم', nameEnglish: 'Al-Qalam', totalAyahs: 52, revelationType: 'مكية', juz: 29 },
  { id: 69, nameArabic: 'الحاقة', nameEnglish: 'Al-Haqqah', totalAyahs: 52, revelationType: 'مكية', juz: 29 },
  { id: 70, nameArabic: 'المعارج', nameEnglish: 'Al-Ma\'arij', totalAyahs: 44, revelationType: 'مكية', juz: 29 },
  { id: 71, nameArabic: 'نوح', nameEnglish: 'Nuh', totalAyahs: 28, revelationType: 'مكية', juz: 29 },
  { id: 72, nameArabic: 'الجن', nameEnglish: 'Al-Jinn', totalAyahs: 28, revelationType: 'مكية', juz: 29 },
  { id: 73, nameArabic: 'المزمل', nameEnglish: 'Al-Muzzammil', totalAyahs: 20, revelationType: 'مكية', juz: 29 },
  { id: 74, nameArabic: 'المدثر', nameEnglish: 'Al-Muddaththir', totalAyahs: 56, revelationType: 'مكية', juz: 29 },
  { id: 75, nameArabic: 'القيامة', nameEnglish: 'Al-Qiyamah', totalAyahs: 40, revelationType: 'مكية', juz: 29 },
  { id: 76, nameArabic: 'الإنسان', nameEnglish: 'Al-Insan', totalAyahs: 31, revelationType: 'مدنية', juz: 29 },
  { id: 77, nameArabic: 'المرسلات', nameEnglish: 'Al-Mursalat', totalAyahs: 50, revelationType: 'مكية', juz: 29 },
  { id: 78, nameArabic: 'النبأ', nameEnglish: 'An-Naba\'', totalAyahs: 40, revelationType: 'مكية', juz: 30 },
  { id: 79, nameArabic: 'النازعات', nameEnglish: 'An-Nazi\'at', totalAyahs: 46, revelationType: 'مكية', juz: 30 },
  { id: 80, nameArabic: 'عبس', nameEnglish: 'Abasa', totalAyahs: 42, revelationType: 'مكية', juz: 30 },
  { id: 81, nameArabic: 'التكوير', nameEnglish: 'At-Takwir', totalAyahs: 29, revelationType: 'مكية', juz: 30 },
  { id: 82, nameArabic: 'الانفطار', nameEnglish: 'Al-Infitar', totalAyahs: 19, revelationType: 'مكية', juz: 30 },
  { id: 83, nameArabic: 'المطففين', nameEnglish: 'Al-Mutaffifin', totalAyahs: 36, revelationType: 'مكية', juz: 30 },
  { id: 84, nameArabic: 'الانشقاق', nameEnglish: 'Al-Inshiqaq', totalAyahs: 25, revelationType: 'مكية', juz: 30 },
  { id: 85, nameArabic: 'البروج', nameEnglish: 'Al-Buruj', totalAyahs: 22, revelationType: 'مكية', juz: 30 },
  { id: 86, nameArabic: 'الطارق', nameEnglish: 'At-Tariq', totalAyahs: 17, revelationType: 'مكية', juz: 30 },
  { id: 87, nameArabic: 'الأعلى', nameEnglish: 'Al-A\'la', totalAyahs: 19, revelationType: 'مكية', juz: 30 },
  { id: 88, nameArabic: 'الغاشية', nameEnglish: 'Al-Ghashiyah', totalAyahs: 26, revelationType: 'مكية', juz: 30 },
  { id: 89, nameArabic: 'الفجر', nameEnglish: 'Al-Fajr', totalAyahs: 30, revelationType: 'مكية', juz: 30 },
  { id: 90, nameArabic: 'البلد', nameEnglish: 'Al-Balad', totalAyahs: 20, revelationType: 'مكية', juz: 30 },
  { id: 91, nameArabic: 'الشمس', nameEnglish: 'Ash-Shams', totalAyahs: 15, revelationType: 'مكية', juz: 30 },
  { id: 92, nameArabic: 'الليل', nameEnglish: 'Al-Layl', totalAyahs: 21, revelationType: 'مكية', juz: 30 },
  { id: 93, nameArabic: 'الضحى', nameEnglish: 'Ad-Duha', totalAyahs: 11, revelationType: 'مكية', juz: 30 },
  { id: 94, nameArabic: 'الشرح', nameEnglish: 'Ash-Sharh', totalAyahs: 8, revelationType: 'مكية', juz: 30 },
  { id: 95, nameArabic: 'التين', nameEnglish: 'At-Tin', totalAyahs: 8, revelationType: 'مكية', juz: 30 },
  { id: 96, nameArabic: 'العلق', nameEnglish: 'Al-\'Alaq', totalAyahs: 19, revelationType: 'مكية', juz: 30 },
  { id: 97, nameArabic: 'القدر', nameEnglish: 'Al-Qadr', totalAyahs: 5, revelationType: 'مكية', juz: 30 },
  { id: 98, nameArabic: 'البينة', nameEnglish: 'Al-Bayyinah', totalAyahs: 8, revelationType: 'مدنية', juz: 30 },
  { id: 99, nameArabic: 'الزلزلة', nameEnglish: 'Az-Zalzalah', totalAyahs: 8, revelationType: 'مدنية', juz: 30 },
  { id: 100, nameArabic: 'العاديات', nameEnglish: 'Al-\'Adiyat', totalAyahs: 11, revelationType: 'مكية', juz: 30 },
  { id: 101, nameArabic: 'القارعة', nameEnglish: 'Al-Qari\'ah', totalAyahs: 11, revelationType: 'مكية', juz: 30 },
  { id: 102, nameArabic: 'التكاثر', nameEnglish: 'At-Takathur', totalAyahs: 8, revelationType: 'مكية', juz: 30 },
  { id: 103, nameArabic: 'العصر', nameEnglish: 'Al-\'Asr', totalAyahs: 3, revelationType: 'مكية', juz: 30 },
  { id: 104, nameArabic: 'الهمزة', nameEnglish: 'Al-Humazah', totalAyahs: 9, revelationType: 'مكية', juz: 30 },
  { id: 105, nameArabic: 'الفيل', nameEnglish: 'Al-Fil', totalAyahs: 5, revelationType: 'مكية', juz: 30 },
  { id: 106, nameArabic: 'قريش', nameEnglish: 'Quraysh', totalAyahs: 4, revelationType: 'مكية', juz: 30 },
  { id: 107, nameArabic: 'الماعون', nameEnglish: 'Al-Ma\'un', totalAyahs: 7, revelationType: 'مكية', juz: 30 },
  { id: 108, nameArabic: 'الكوثر', nameEnglish: 'Al-Kawthar', totalAyahs: 3, revelationType: 'مكية', juz: 30 },
  { id: 109, nameArabic: 'الكافرون', nameEnglish: 'Al-Kafirun', totalAyahs: 6, revelationType: 'مكية', juz: 30 },
  { id: 110, nameArabic: 'النصر', nameEnglish: 'An-Nasr', totalAyahs: 3, revelationType: 'مدنية', juz: 30 },
  { id: 111, nameArabic: 'المسد', nameEnglish: 'Al-Masad', totalAyahs: 5, revelationType: 'مكية', juz: 30 },
  { id: 112, nameArabic: 'الإخلاص', nameEnglish: 'Al-Ikhlas', totalAyahs: 4, revelationType: 'مكية', juz: 30 },
  { id: 113, nameArabic: 'الفلق', nameEnglish: 'Al-Falaq', totalAyahs: 5, revelationType: 'مكية', juz: 30 },
  { id: 114, nameArabic: 'الناس', nameEnglish: 'An-Nas', totalAyahs: 6, revelationType: 'مكية', juz: 30 },
];

@Injectable({
  providedIn: 'root',
})
export class QuranDataService {
  private surahs: Surah[] = [...ALL_114_SURAHS];

  constructor(private api: ApiService) {}

  /**
   * Fetches Surahs list from backend API endpoint GET /api/quran/surahs
   * Falls back to local 114 surahs database if API request fails or is offline.
   */
  getSurahsFromApi(): Observable<Surah[]> {
    return this.api.get<ApiResponse<Surah[]> | Surah[]>('quran/surahs').pipe(
      map((res: any) => {
        let rawItems: any[] = [];
        if (Array.isArray(res)) {
          rawItems = res;
        } else if (res?.data && Array.isArray(res.data)) {
          rawItems = res.data;
        }

        if (rawItems.length > 0) {
          const mappedSurahs: Surah[] = rawItems.map((item) => {
            const surahId = Number(item.number || item.id || item.surahNumber);
            const fallbackSurah = ALL_114_SURAHS.find((s) => s.id === surahId);

            return {
              id: surahId,
              nameArabic: item.arabicName || item.nameArabic || item.name || fallbackSurah?.nameArabic || `سورة ${surahId}`,
              nameEnglish: item.nameEnglish || item.englishName || fallbackSurah?.nameEnglish || '',
              totalAyahs: item.totalAyahs || item.numberOfAyahs || item.numberOfVerses || fallbackSurah?.totalAyahs || 30,
              revelationType: (fallbackSurah?.revelationType || (item.revelationType === 'Meccan' || item.revelationType === 'مكية' ? 'مكية' : 'مدنية')) as 'مكية' | 'مدنية',
              juz: item.juz || item.juzNumber || fallbackSurah?.juz || 1,
            };
          });

          this.surahs = mappedSurahs;
          return mappedSurahs;
        }

        return this.surahs;
      }),
      catchError(() => {
        return of(this.surahs);
      })
    );
  }

  /**
   * Fetches Surahs belonging to a specific Juz from backend API: GET /api/quran/juz/{juzNumber}/surahs
   * Falls back to filtering local surahs database if API request fails or is offline.
   */
  getSurahsByJuzFromApi(juzNumber: number): Observable<Surah[]> {
    return this.api.get<any>(`quran/juz/${juzNumber}/surahs`).pipe(
      map((res: any) => {
        let rawItems: any[] = [];
        if (res?.data && Array.isArray(res.data)) {
          rawItems = res.data;
        } else if (Array.isArray(res)) {
          rawItems = res;
        }

        if (rawItems.length > 0) {
          return rawItems.map((item) => {
            const surahId = item.number || item.id || item.surahNumber;
            const fullSurah = this.getSurahById(surahId);

            return {
              id: surahId,
              nameArabic: item.arabicName || item.nameArabic || item.name || fullSurah?.nameArabic || '',
              nameEnglish: item.nameEnglish || item.englishName || fullSurah?.nameEnglish || '',
              totalAyahs: item.totalAyahs || item.numberOfAyahs || fullSurah?.totalAyahs || 30,
              revelationType: (fullSurah?.revelationType || (item.revelationType === 'Meccan' || item.revelationType === 'مكية' ? 'مكية' : 'مدنية')) as 'مكية' | 'مدنية',
              juz: juzNumber,
            };
          });
        }

        return this.surahs.filter((s) => s.juz === juzNumber);
      }),
      catchError(() => {
        return of(this.surahs.filter((s) => s.juz === juzNumber));
      })
    );
  }

  // Pre-configured verse texts for primary Surahs
  private readonly sampleAyahsText: Record<number, Record<number, string>> = {
    1: {
      1: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
      2: 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ',
      3: 'الرَّحْمَٰنِ الرَّحِيمِ',
      4: 'مَالِكِ يَوْمِ الدِّينِ',
      5: 'إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ',
      6: 'اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ',
      7: 'صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ',
    },
    2: {
      1: 'الم',
      2: 'ذَٰلِكَ الْكِتَابُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ',
      3: 'الَّذِينَ يُؤْمِنُونَ بِالْغَيْبِ وَيُقِيمُونَ الصَّلَاةَ وَمِمَّا رَزَقْنَاهُمْ يُنفِقُونَ',
      4: 'وَالَّذِينَ يُؤْمِنُونَ بِمَا أُنزِلَ إِلَيْكَ وَمَا أُنزِلَ مِن قَبْلِكَ وَبِالْآخِرَةِ هُمْ يُوقِنُونَ',
      5: 'أُولَٰئِكَ عَلَىٰ هُدًى مِّن رَّبِّهِمْ ۖ وَأُولَٰئِكَ هُمُ الْمُفْلِحُونَ',
      6: 'إِنَّ الَّذِينَ كَفَرُوا سَوَاءٌ عَلَيْهِمْ أَأَنذَرْتَهُمْ أَمْ لَمْ تُنذِرْهُمْ لَا يُؤْمِنُونَ',
      7: 'خَتَمَ اللَّهُ عَلَىٰ قُلُوبِهِمْ وَعَلَىٰ سَمْعِهِمْ ۖ وَعَلَىٰ أَبْصَارِهِمْ غِشَاوَةٌ ۖ وَلَهُمْ عَذَابٌ عَظِيمٌ',
    },
    67: {
      1: 'تَبَارَكَ الَّذِي بِيَدِهِ الْمُلْكُ وَهُوَ عَلَىٰ كُلِّ شَيْءٍ قَدِيرٌ',
      2: 'الَّذِي خَلَقَ الْمَوْتَ وَالْحَيَاةَ لِيَبْلُوَكُمْ أَيُّكُمْ أَحْسَنُ عَمَلًا وَهُوَ الْعَزِيزُ الْغَفُورُ',
      3: 'الَّذِي خَلَقَ سَبْعَ سَمَاوَاتٍ طِبَاقًا مَّا تَرَىٰ فِي خَلْقِ الرَّحْمَٰنِ مِن تَفَاوُتٍ فَارْجِعِ الْبَصَرَ هَلْ تَرَىٰ مِن فُطُورٍ',
      4: 'ثُمَّ ارْجِعِ الْبَصَرَ كَرَّتَيْنِ يَنقَلِبْ إِلَيْكَ الْبَصَرُ خَاسِئًا وَهُوَ حَسِيرٌ',
      5: 'وَلَقَدْ زَيَّنَّا السَّمَاءَ الدُّنْيَا بِمَصَابِيحَ وَجَعَلْنَاهَا رُجُومًا لِّلشَّيَاطِينِ وَأَعْتَدْنَا لَهُمْ عَذَابَ السَّعِيرِ',
    },
    78: {
      1: 'عَمَّ يَتَسَاءَلُونَ',
      2: 'عَنِ النَّبَإِ الْعَظِيمِ',
      3: 'الَّذِي هُمْ فِيهِ مُخْتَلِفُونَ',
      4: 'كَلَّا سَيَعْلَمُونَ',
      5: 'ثُمَّ كَلَّا سَيَعْلَمُونَ',
      6: 'أَلَمْ نَجْعَلِ الْأَرْضَ مِهَادًا',
      7: 'وَالْجِبَالَ أَوْتَادًا',
      8: 'وَخَلَقْنَاكُمْ أَزْوَاجًا',
      9: 'وَجَعَلْنَا نَوْمَكُمْ سُبَاتًا',
      10: 'وَجَعَلْنَا اللَّيْلَ لِبَاسًا',
      11: 'وَجَعَلْنَا النَّهَارَ مَعَاشًا',
      12: 'وَبَنَيْنَا فَوْقَكُمْ سَبْعًا شِدَادًا',
      13: 'وَجَعَلْنَا سِرَاجًا وَهَّاجًا',
      14: 'وَأَنزَلْنَا مِنَ الْمُعْصِرَاتِ مَاءً ثَجَّاجًا',
      15: 'لِّنُخْرِجَ بِهِ حَبًّا وَنَبَاتًا',
      16: 'وَجَنَّاتٍ أَلْفَافًا',
      17: 'إِنَّ يَوْمَ الْفَصْلِ كَانَ مِيقَاتًا',
      18: 'يَوْمَ يُنفَخُ فِي الصُّورِ فَتَأْتُونَ أَفْوَاجًا',
      19: 'وَفُتِحَتِ السَّمَاءُ فَكَانَتْ أَبْوَابًا',
      20: 'وَسُيِّرَتِ الْجِبَالُ فَكَانَتْ سَرَابًا',
      21: 'إِنَّ جَهَنَّمَ كَانَتْ مِرْصَادًا',
      22: 'لِّلطَّاغِينَ مَآبًا',
      23: 'لَّابِثِينَ فِيهَا أَحْقَابًا',
      24: 'لَّا يَذُوقُونَ فِيهَا بَرْدًا وَلَا شَرَابًا',
      25: 'إِلَّا حَمِيمًا وَغَسَّاقًا',
      26: 'جَزَاءً وِفَاقًا',
      27: 'إِنَّهُمْ كَانُوا لَا يَرْجُونَ حِسَابًا',
      28: 'وَكَذَّبُوا بِآيَاتِنَا كِذَّابًا',
      29: 'وَكُلَّ شَيْءٍ أَحْصَيْنَاهُ كِتَابًا',
      30: 'فَذُوقُوا فَلَن نَّزِيدَكُمْ إِلَّا عَذَابًا',
      31: 'إِنَّ لِلْمُتَّقِينَ مَفَازًا',
      32: 'حَدَائِقَ وَأَعْنَابًا',
      33: 'وَكَوَاعِبَ أَتْرَابًا',
      34: 'وَكَأْسًا دِهَاقًا',
      35: 'لَّا يَسْمَعُونَ فِيهَا لَغْوًا وَلَا كِذَّابًا',
      36: 'جَزَاءً مِّن رَّبِّكَ عَطَاءً حِسَابًا',
      37: 'رَّبِّ السَّمَاوَاتِ وَالْأَرْضِ وَمَا بَيْنَهُمَا الرَّحْمَٰنِ ۖ لَا يَمْلِكُونَ مِنْهُ خِطَابًا',
      38: 'يَوْمَ يَقُومُ الرُّوحُ وَالْمَلَائِكَةُ صَفًّا ۖ لَّا يَتَكَلَّمُونَ إِلَّا مَنْ أَذِنَ لَهُ الرَّحْمَٰنُ وَقَالَ صَوَابًا',
      39: 'ذَٰلِكَ الْيَوْمُ الْحَقُّ ۖ فَمَن شَاءَ اتَّخَذَ إِلَىٰ رَّبِّهِ مَآبًا',
      40: 'إِنَّا أَنذَرْنَاكُمْ عَذَابًا قَرِيبًا يَوْمَ يَنظُرُ الْمَرْءُ مَا قَدَّمَتْ يَدَاهُ وَيَقُولُ الْكَافِرُ يَا لَيْتَنِي كُنتُ تُرَابًا',
    },
    112: {
      1: 'قُلْ هُوَ اللَّهُ أَحَدٌ',
      2: 'اللَّهُ الصَّمَدُ',
      3: 'لَمْ يَلِدْ وَلَمْ يُولَدْ',
      4: 'وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ',
    },
    113: {
      1: 'قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ',
      2: 'مِن شَرِّ مَا خَلَقَ',
      3: 'وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ',
      4: 'وَمِن شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ',
      5: 'وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ',
    },
    114: {
      1: 'قُلْ أَعُوذُ بِرَبِّ النَّاسِ',
      2: 'مَلِكِ النَّاسِ',
      3: 'إِلَٰهِ النَّاسِ',
      4: 'مِن شَرِّ الْوَسْوَاسِ الْخَنَّاسِ',
      5: 'الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ',
      6: 'مِنَ الْجِنَّةِ وَالنَّاسِ',
    },
  };

  /**
   * Fetches Ayahs and words for a given Surah range from API endpoint: GET /api/quran/surahs/{surahId}/ayahs?startAyah={startAyah}&endAyah={endAyah}
   * Returns structured QuranAyahData array. Falls back to getAyahsData if offline or API unavailable.
   */
  getSurahAyahsFromApi(surahId: number, startAyah: number, endAyah: number): Observable<QuranAyahData[]> {
    const surah = this.getSurahById(surahId);
    const maxAyah = surah ? surah.totalAyahs : 30;
    const safeStart = Math.max(1, startAyah || 1);
    const safeEnd = Math.min(maxAyah, endAyah > 0 && endAyah < 999 ? endAyah : maxAyah);
    const endpoint = `quran/surahs/${surahId}/ayahs?startAyah=${safeStart}&endAyah=${safeEnd}`;
    return this.api.get<any>(endpoint).pipe(
      map((res: any) => {
        let rawAyahs: any[] = [];
        if (res?.data && Array.isArray(res.data)) {
          rawAyahs = res.data;
        } else if (Array.isArray(res)) {
          rawAyahs = res;
        }

        if (rawAyahs.length > 0) {
          return rawAyahs.map((item: any) => {
            const ayahNum = item.ayahNumber || item.numberInSurah || item.id || 1;
            const wordsList: any[] = item.words || [];

            const words: QuranWordToken[] = wordsList
              .map((w: any, idx: number) => {
                const textStr = typeof w === 'string' ? w : (w.text || w.word || '');
                if (this.isAyahMarkerToken(textStr)) {
                  const marker = this.normalizeAyahMarker(textStr, ayahNum);
                  return {
                    id: `s${surahId}_a${ayahNum}_w${idx}`,
                    surahId,
                    ayahNumber: ayahNum,
                    wordIndex: idx,
                    text: marker,
                    cleanText: marker,
                    isAyahMarker: true,
                  } as QuranWordToken;
                }
                const cleaned = this.stripAyahMarkerJunk(textStr);
                if (!cleaned) return null;
                return {
                  id: `s${surahId}_a${ayahNum}_w${idx}`,
                  surahId,
                  ayahNumber: ayahNum,
                  wordIndex: idx,
                  text: cleaned,
                  cleanText: this.stripTashkeel(cleaned),
                  isAyahMarker: false,
                } as QuranWordToken;
              })
              .filter((w): w is QuranWordToken => w !== null)
              .map((w, idx) => ({ ...w, wordIndex: idx, id: `s${surahId}_a${ayahNum}_w${idx}` }));

            // Ensure each ayah ends with a marker token (BE GlobalIndex includes "١", "٢", …)
            const withMarker = this.ensureTrailingAyahMarker(words, surahId, ayahNum);

            const fullText = withMarker
              .filter((w) => !w.isAyahMarker)
              .map((w) => w.text)
              .join(' ');

            return {
              surahId,
              ayahNumber: ayahNum,
              text: fullText,
              words: withMarker,
            };
          });
        }

        return this.getAyahsData(surahId, startAyah, endAyah);
      }),
      catchError(() => {
        return of(this.getAyahsData(surahId, startAyah, endAyah));
      })
    );
  }

  getAllSurahs(): Surah[] {
    return this.surahs;
  }

  getSurahById(id: number): Surah | undefined {
    return this.surahs.find((s) => s.id === id);
  }

  getAyahsData(surahId: number, startAyah: number, endAyah: number): QuranAyahData[] {
    const surah = this.getSurahById(surahId);
    const maxAyah = surah ? surah.totalAyahs : 30;
    const safeStart = Math.max(1, startAyah);
    const safeEnd = Math.min(maxAyah, Math.max(safeStart, endAyah));

    const result: QuranAyahData[] = [];
    const textMap = this.sampleAyahsText[surahId];

    for (let ayahNum = safeStart; ayahNum <= safeEnd; ayahNum++) {
      let rawText = textMap ? textMap[ayahNum] : '';
      if (!rawText) {
        rawText = `آية قرآنية رقم ${ayahNum} من سورة ${surah?.nameArabic || surahId}`;
      }

      const rawWords = rawText.trim().split(/\s+/);
      const words: QuranWordToken[] = rawWords
        .map((w, idx) => {
          if (this.isAyahMarkerToken(w)) {
            const marker = this.normalizeAyahMarker(w, ayahNum);
            return {
              id: `s${surahId}_a${ayahNum}_w${idx}`,
              surahId,
              ayahNumber: ayahNum,
              wordIndex: idx,
              text: marker,
              cleanText: marker,
              isAyahMarker: true,
            } as QuranWordToken;
          }
          const cleaned = this.stripAyahMarkerJunk(w);
          if (!cleaned) return null;
          return {
            id: `s${surahId}_a${ayahNum}_w${idx}`,
            surahId,
            ayahNumber: ayahNum,
            wordIndex: idx,
            text: cleaned,
            cleanText: this.stripTashkeel(cleaned),
            isAyahMarker: false,
          } as QuranWordToken;
        })
        .filter((w): w is QuranWordToken => w !== null)
        .map((w, idx) => ({ ...w, wordIndex: idx, id: `s${surahId}_a${ayahNum}_w${idx}` }));

      const withMarker = this.ensureTrailingAyahMarker(words, surahId, ayahNum);

      result.push({
        surahId,
        ayahNumber: ayahNum,
        text: withMarker.filter((w) => !w.isAyahMarker).map((w) => w.text).join(' '),
        words: withMarker,
      });
    }

    return result;
  }

  /** True if token is only ayah-number digits (Eastern/Western). */
  public isAyahMarkerToken(text: string): boolean {
    if (!text) return false;
    const t = text.replace(/\u06DD/g, '').replace(/[\uFD3E\uFD3F]/g, '').trim();
    return /^[\u0660-\u0669\u06F0-\u06F90-9]+$/.test(t);
  }

  /** Normalize marker to Arabic-Indic digits for the ayah number. */
  public normalizeAyahMarker(text: string, ayahNumber: number): string {
    const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(ayahNumber).replace(/\d/g, (c) => digits[+c]);
  }

  /** Append end-of-ayah marker if missing — keeps FE GlobalIndex aligned with BE. */
  public ensureTrailingAyahMarker(
    words: QuranWordToken[],
    surahId: number,
    ayahNumber: number,
  ): QuranWordToken[] {
    if (words.length && words[words.length - 1].isAyahMarker) {
      return words.map((w, idx) => ({ ...w, wordIndex: idx, id: `s${surahId}_a${ayahNumber}_w${idx}` }));
    }
    const marker = this.normalizeAyahMarker('', ayahNumber);
    const next = [
      ...words,
      {
        id: `s${surahId}_a${ayahNumber}_marker`,
        surahId,
        ayahNumber,
        wordIndex: words.length,
        text: marker,
        cleanText: marker,
        isAyahMarker: true,
      } as QuranWordToken,
    ];
    return next.map((w, idx) => ({ ...w, wordIndex: idx, id: `s${surahId}_a${ayahNumber}_w${idx}` }));
  }

  /** Remove end-of-ayah ornaments / digit-only marker tokens from word text. */
  public stripAyahMarkerJunk(text: string): string {
    if (!text) return '';
    let t = text
      // U+06DD ARABIC END OF AYAH and following digits (any script)
      .replace(/\u06DD[\u0660-\u0669\u06F0-\u06F90-9]*/g, '')
      // Ornate parentheses often wrapping ayah numbers
      .replace(/[\uFD3E\uFD3F]/g, '')
      .trim();
    // Drop tokens that are only Eastern/Western digits (qpc-hafs draws these as ayah ornaments)
    if (/^[\u0660-\u0669\u06F0-\u06F90-9]+$/.test(t)) {
      return '';
    }
    return t;
  }

  public stripTashkeel(text: string): string {
    return text.replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '');
  }
}
