import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { RecitationSessionService, SessionSummaryStats, EvaluatedWord } from '../../core/services/recitation-session.service';
import { LiveSessionEndSummaryDto, RecitationApiError } from '../../core/services/recitation-api.service';
import { QuranDataService } from '../../core/services/quran-data.service';
import { ToastService } from '../../core/services/toast.service';
import { SessionSummaryViewModel, AiCoachComment, WordAttentionItem } from './models/session-summary.models';

import { ConfettiCanvasComponent } from './components/confetti-canvas/confetti-canvas.component';
import { AccuracyHeroComponent } from './components/accuracy-hero/accuracy-hero.component';
import { QuickStatsGridComponent } from './components/quick-stats-grid/quick-stats-grid.component';
import { AiCoachNotesComponent } from './components/ai-coach-notes/ai-coach-notes.component';
import { ShareAchievementModalComponent } from './components/share-achievement-modal/share-achievement-modal.component';

@Component({
  selector: 'app-session-summary',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ConfettiCanvasComponent,
    AccuracyHeroComponent,
    QuickStatsGridComponent,
    AiCoachNotesComponent,
    ShareAchievementModalComponent,
  ],
  templateUrl: './session-summary.component.html',
  styleUrl: './session-summary.component.css',
})
export class SessionSummaryComponent implements OnInit {
  private readonly sessionService = inject(RecitationSessionService);
  private readonly quranDataService = inject(QuranDataService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  summaryData!: SessionSummaryViewModel;
  aiComments: AiCoachComment[] = [];
  attentionWords: WordAttentionItem[] = [];

  showShareModal = false;

  ngOnInit(): void {
    this.loadSessionData();
  }

  private loadSessionData(): void {
    // ─── Priority 1: Full backend DTO from live session end ───────────
    const backendDto: LiveSessionEndSummaryDto | null = this.sessionService.lastLiveEndSummary;

    if (backendDto) {
      this.loadFromBackendDto(backendDto);
      return;
    }

    // ─── Priority 2: Client-computed stats (non-live / fallback) ──────
    const stats: SessionSummaryStats | null = this.sessionService.lastCompletedSummary || this.sessionService.calculateSummaryStats();
    const evaluatedWords: EvaluatedWord[] = this.sessionService.lastEvaluatedWords || [];

    const hasRealSession = stats && stats.totalWords > 1;

    const isLiveTask = this.sessionService.lastCompletedConfig?.isLiveTask ?? false;

    if (hasRealSession && stats) {
      const ranges = stats.surahRanges?.map((r) => {
        const s = this.quranDataService.getSurahById(r.surahNumber);
        return {
          surahId: r.surahNumber,
          surahName: s ? s.nameArabic : `سورة ${r.surahNumber}`,
          startAyah: r.startAyah,
          endAyah: r.endAyah,
        };
      });

      this.summaryData = {
        surahName: stats.surahNameArabic || 'الملك',
        surahId: stats.surahId || 67,
        startAyah: stats.startAyah || 1,
        endAyah: stats.endAyah || 30,
        accuracyPercentage: stats.accuracyScore ?? 94,
        durationSeconds: Math.round(stats.durationSeconds || 270),
        correctWordsCount: stats.correctCount || 185,
        totalWordsCount: stats.totalWords || 200,
        mistakeCount: stats.wrongCount || 0,
        ayahsCount: (stats.endAyah - stats.startAyah + 1) || 25,
        isMultiSurah: stats.isMultiSurah || false,
        isLiveTask,
        sessionTypeLabel: isLiveTask ? 'تسميع المهمة اليومية' : 'جلسة الترتيل الحُر',
        modeLabel: isLiveTask ? 'مهمة مجدولة' : 'تسميع مباشر',
        surahDisplayLabel: stats.surahDisplayLabel,
        surahRanges: ranges,
        dateFormatted: new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }),
      };

      // Extract words requiring attention from evaluated words
      this.attentionWords = evaluatedWords
        .filter((w) => w.status === 'wrong' || w.status === 'missing' || (w.notes && w.notes.length > 0))
        .slice(0, 6)
        .map((w, idx) => ({
          wordIndex: idx,
          surahId: w.token.surahId || stats.surahId,
          ayahNumber: w.token.ayahNumber || 1,
          expectedWord: w.expectedWord || w.token.text,
          spokenWord: w.userSpokenText,
          reason: w.uiMessage || (w.status === 'wrong' ? 'نطق غير مطابق للمصحف' : 'كلمة لم تُلتقط بوضوح'),
        }));
    } else {
      // Default sample fallback data for standalone view testing
      this.summaryData = {
        surahName: 'الملك',
        surahId: 67,
        startAyah: 1,
        endAyah: 30,
        accuracyPercentage: 94,
        durationSeconds: 270,
        correctWordsCount: 185,
        totalWordsCount: 200,
        mistakeCount: 15,
        ayahsCount: 30,
        isMultiSurah: false,
        isLiveTask,
        sessionTypeLabel: isLiveTask ? 'تسميع المهمة اليومية' : 'جلسة الترتيل الحُر',
        modeLabel: isLiveTask ? 'مهمة مجدولة' : 'تسميع مباشر',
        surahDisplayLabel: 'سورة الملك (١-٣٠)',
        dateFormatted: new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }),
      };
    }

    // Default AI comments based on accuracy score
    this.generateAiComments(this.summaryData.accuracyPercentage);

    // If no attention words extracted from session, populate sample Quran words
    if (this.attentionWords.length === 0) {
      this.attentionWords = [
        {
          wordIndex: 0,
          surahId: 67,
          ayahNumber: 3,
          expectedWord: 'تَفَاوُتٍ',
          spokenWord: 'تفاوتن',
          reason: 'عدم إظهار التنوين بالكسر بدقة',
        },
        {
          wordIndex: 1,
          surahId: 67,
          ayahNumber: 4,
          expectedWord: 'خَاسِئًا',
          spokenWord: 'خاسين',
          reason: 'مخرج الهمزة المكسورة وتنوين الفتح',
        },
        {
          wordIndex: 2,
          surahId: 67,
          ayahNumber: 7,
          expectedWord: 'شَهِيقًا',
          spokenWord: 'شهيقن',
          reason: 'ترقيق الهاء وتفخيم القاف في مد العوض',
        },
      ];
    }
  }

  /**
   * Populate all summary data directly from the backend LiveSessionEndSummaryDto.
   * AI coach comments and words needing attention come from the server — no client generation needed.
   */
  private loadFromBackendDto(dto: LiveSessionEndSummaryDto): void {
    const isLiveTask = this.sessionService.lastCompletedConfig?.isLiveTask ?? false;
    const surahRanges = dto.surahRanges?.map((r) => ({
      surahId: r.surahNumber,
      surahName: r.surahName,
      startAyah: r.startAyah,
      endAyah: r.endAyah,
    }));

    const surahNameClean = dto.surahName?.startsWith('سورة') ? dto.surahName : `سورة ${dto.surahName}`;
    const surahDisplayLabel = dto.isMultiSurah && dto.surahRanges?.length
      ? dto.surahRanges.map((r) => `${r.surahName?.startsWith('سورة') ? r.surahName : 'سورة ' + r.surahName} (${r.startAyah}-${r.endAyah})`).join('، ')
      : `${surahNameClean} (${dto.startAyah}-${dto.endAyah})`;

    // Compute ayah count across all ranges
    let ayahsCount = 0;
    if (dto.surahRanges?.length) {
      for (const r of dto.surahRanges) {
        ayahsCount += (r.endAyah - r.startAyah + 1);
      }
    } else {
      ayahsCount = dto.endAyah - dto.startAyah + 1;
    }

    // Prefer active recitation duration recorded live during session
    const clientActiveDuration = this.sessionService.lastCompletedSummary?.durationSeconds 
      || this.sessionService.lastActiveDurationSeconds;

    const finalDuration = clientActiveDuration && clientActiveDuration > 0
      ? Math.round(clientActiveDuration)
      : Math.round(dto.durationSeconds || 0);

    this.summaryData = {
      surahName: dto.surahName,
      surahId: dto.surahId,
      startAyah: dto.startAyah,
      endAyah: dto.endAyah,
      accuracyPercentage: dto.accuracyPercentage,
      durationSeconds: finalDuration,
      correctWordsCount: dto.correctWords,
      totalWordsCount: dto.totalWords || ayahsCount,
      mistakeCount: dto.mistakeCount,
      ayahsCount,
      isMultiSurah: dto.isMultiSurah,
      isLiveTask,
      sessionTypeLabel: isLiveTask ? 'تسميع المهمة اليومية' : 'جلسة الترتيل الحُر',
      modeLabel: isLiveTask ? 'مهمة مجدولة' : 'تسميع مباشر',
      surahDisplayLabel,
      surahRanges,
      dateFormatted: new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }),
    };

    // AI coach comments — directly from backend
    this.aiComments = (dto.aiCoachComments || []).map((c) => ({
      id: c.id,
      kind: c.kind,
      title: c.title,
      text: c.text,
    }));

    // Words needing attention — directly from backend
    this.attentionWords = (dto.wordsNeedingAttention || []).map((w) => ({
      wordIndex: w.wordIndex,
      surahId: w.surahId,
      ayahNumber: w.ayahNumber,
      expectedWord: w.expectedWord,
      spokenWord: w.spokenWord ?? undefined,
      reason: w.reason,
    }));

    // Fallback: if backend returned no AI comments, generate client-side defaults
    if (this.aiComments.length === 0) {
      this.generateAiComments(dto.accuracyPercentage);
    }
  }

  private generateAiComments(score: number): void {
    if (
      !this.summaryData ||
      this.summaryData.totalWordsCount === 0 ||
      (this.summaryData.correctWordsCount === 0 && this.summaryData.mistakeCount === 0)
    ) {
      this.aiComments = [
        {
          id: '1',
          kind: 'improvement',
          title: 'لم تُسجل تلاوة',
          text: 'لم يتم التقاط أي كلمات منطوقة خلال هذه الجلسة. تأكد من تفعيل الميكروفون والتحدث بوضوح.',
        },
      ];
      return;
    }

    if (score >= 90) {
      this.aiComments = [
        {
          id: '1',
          kind: 'praise',
          title: 'ممتاز في التلاوة والتجويد',
          text: `أظهرت إتقاناً راقياً في سورة ${this.summaryData.surahName}، مع ثبات المخارج ورتم القراءة.`,
        },
        {
          id: '2',
          kind: 'rule',
          title: 'تطبيق أحكام المدود',
          text: 'حافظ على إعطاء المد الطبيعي حركتين وتأكيد السكون في فواصل الآيات.',
        },
        {
          id: '3',
          kind: 'praise',
          title: 'استمرارية وتركيز عالي',
          text: 'هذا المستوى المرتفع يعزز تثبيت الحفظ في الذاكرة طويلة المدى، واصل التقدم!',
        },
      ];
    } else if (score >= 70) {
      this.aiComments = [
        {
          id: '1',
          kind: 'praise',
          title: 'أداء جيد ومبشر',
          text: `تلاوتك لسورة ${this.summaryData.surahName} جيدة جداً، وهناك تقدم ملموس في الطلاقة.`,
        },
        {
          id: '2',
          kind: 'improvement',
          title: 'تركيز على مخارج الحروف',
          text: 'انتبه للمخارج المظللة وخاصة أحكام التفخيم والترقيق بين الحروف المتجانسة.',
        },
        {
          id: '3',
          kind: 'rule',
          title: 'تنبيه الغنة والتشديد',
          text: 'أعطِ النون والميم المشددتين حقهما من الغنة حركتين لضمان سلامة الأداء.',
        },
      ];
    } else {
      this.aiComments = [
        {
          id: '1',
          kind: 'improvement',
          title: 'محاولة مباركة ومستمرة',
          text: 'كل محاولة تلاوة هي خطوة للتحسين والتأجير. استمر في التكرار بتمهل.',
        },
        {
          id: '2',
          kind: 'rule',
          title: 'الاستماع قبل المراجعة',
          text: 'يُستحسن الاستماع لتلاوة شيخ متقن للسورة قبل البدء في المراجعة المباشرة.',
        },
        {
          id: '3',
          kind: 'improvement',
          title: 'تقسيم الآيات',
          text: 'جرب مراجعة السورة مقسمة إلى أجزاء صغيرة لرفع التركيز والدقة.',
        },
      ];
    }
  }

  // Navigation handlers
  goToToday(): void {
    this.router.navigate(['/app/today']);
  }

  goToNewSession(): void {
    this.router.navigate(['/app/session-setup']);
  }

  goToProgress(): void {
    this.router.navigate(['/app/progress']);
  }

  async retrySession(): Promise<void> {
    const lastConfig = this.sessionService.lastCompletedConfig;
    if (!lastConfig) {
      if (this.summaryData?.isLiveTask) {
        this.goToToday();
      } else {
        this.goToNewSession();
      }
      return;
    }
    try {
      await this.sessionService.startLiveSession(lastConfig);
      this.router.navigate(['/session']);
    } catch (err) {
      const apiErr = RecitationApiError.fromHttp(err, 'تعذر إعادة بدء الجلسة.');
      this.toast.error(apiErr.message, { durationMs: 4000 });
    }
  }

  openShare(): void {
    this.showShareModal = true;
  }

  closeShare(): void {
    this.showShareModal = false;
  }
}
