import { Injectable } from '@angular/core';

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
}

export interface QuranAyahData {
  surahId: number;
  ayahNumber: number;
  text: string;
  words: QuranWordToken[];
}

@Injectable({
  providedIn: 'root',
})
export class QuranDataService {
  private readonly surahs: Surah[] = [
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
    { id: 18, nameArabic: 'الكهف', nameEnglish: 'Al-Kahf', totalAyahs: 110, revelationType: 'مكية', juz: 15 },
    { id: 36, nameArabic: 'يس', nameEnglish: 'Ya-Sin', totalAyahs: 83, revelationType: 'مكية', juz: 22 },
    { id: 55, nameArabic: 'الرحمن', nameEnglish: 'Ar-Rahman', totalAyahs: 78, revelationType: 'مدنية', juz: 27 },
    { id: 56, nameArabic: 'الواقعة', nameEnglish: 'Al-Waqi\'ah', totalAyahs: 96, revelationType: 'مكية', juz: 27 },
    { id: 67, nameArabic: 'الملك', nameEnglish: 'Al-Mulk', totalAyahs: 30, revelationType: 'مكية', juz: 29 },
    { id: 68, nameArabic: 'القلم', nameEnglish: 'Al-Qalam', totalAyahs: 52, revelationType: 'مكية', juz: 29 },
    { id: 78, nameArabic: 'النبأ', nameEnglish: 'An-Naba\'', totalAyahs: 40, revelationType: 'مكية', juz: 30 },
    { id: 79, nameArabic: 'النازعات', nameEnglish: 'An-Nazi\'at', totalAyahs: 46, revelationType: 'مكية', juz: 30 },
    { id: 80, nameArabic: 'عبس', nameEnglish: 'Abasa', totalAyahs: 42, revelationType: 'مكية', juz: 30 },
    { id: 87, nameArabic: 'الأعلى', nameEnglish: 'Al-A\'la', totalAyahs: 19, revelationType: 'مكية', juz: 30 },
    { id: 93, nameArabic: 'الضحى', nameEnglish: 'Ad-Duha', totalAyahs: 11, revelationType: 'مكية', juz: 30 },
    { id: 94, nameArabic: 'الشرح', nameEnglish: 'Ash-Sharh', totalAyahs: 8, revelationType: 'مكية', juz: 30 },
    { id: 95, nameArabic: 'التين', nameEnglish: 'At-Tin', totalAyahs: 8, revelationType: 'مكية', juz: 30 },
    { id: 96, nameArabic: 'العلق', nameEnglish: 'Al-\'Alaq', totalAyahs: 19, revelationType: 'مكية', juz: 30 },
    { id: 97, nameArabic: 'القدر', nameEnglish: 'Al-Qadr', totalAyahs: 5, revelationType: 'مكية', juz: 30 },
    { id: 108, nameArabic: 'الكوثر', nameEnglish: 'Al-Kawthar', totalAyahs: 3, revelationType: 'مكية', juz: 30 },
    { id: 112, nameArabic: 'الإخلاص', nameEnglish: 'Al-Ikhlas', totalAyahs: 4, revelationType: 'مكية', juz: 30 },
    { id: 113, nameArabic: 'الفلق', nameEnglish: 'Al-Falaq', totalAyahs: 5, revelationType: 'مكية', juz: 30 },
    { id: 114, nameArabic: 'الناس', nameEnglish: 'An-Nas', totalAyahs: 6, revelationType: 'مكية', juz: 30 },
  ];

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
    67: {
      1: 'تَبَارَكَ الَّذِي بِيَدِهِ الْمُلْكُ وَهُوَ عَلَىٰ كُلِّ شَيْءٍ قَدِيرٌ',
      2: 'الَّذِي خَلَقَ الْمَوْتَ وَالْحَيَاةَ لِيَبْلُوَكُمْ أَيُّكُمْ أَحْسَنُ عَمَلًا وَهُوَ الْعَزِيزُ الْغَفُورُ',
      3: 'الَّذِي خَلَقَ سَبْعَ سَمَاوَاتٍ طِبَاقًا مَّا تَرَىٰ فِي خَلْقِ الرَّحْمَٰنِ مِن تَفَاوُتٍ فَارْجِعِ الْبَصَرَ هَلْ تَرَىٰ مِن فُطُورٍ',
      4: 'ثُمَّ ارْجِعِ الْبَصَرَ كَرَّتَيْنِ يَنقَلِبْ إِلَيْكَ الْبَصَرُ خَاسِئًا وَهُوَ حَسِيرٌ',
      5: 'وَلَقَدْ زَيَّنَّا السَّمَاءَ الدُّنْيَا بِمَصَابِيحَ وَجَعَلْنَاهَا رُجُومًا لِّلشَّيَاطِينِ وَأَعْتَدْنَا لَهُمْ عَذَابَ السَّعِيرِ',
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
      const words: QuranWordToken[] = rawWords.map((w, idx) => ({
        id: `s${surahId}_a${ayahNum}_w${idx}`,
        surahId,
        ayahNumber: ayahNum,
        wordIndex: idx,
        text: w,
        cleanText: this.stripTashkeel(w),
      }));

      result.push({
        surahId,
        ayahNumber: ayahNum,
        text: rawText,
        words,
      });
    }

    return result;
  }

  public stripTashkeel(text: string): string {
    return text.replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '');
  }
}
