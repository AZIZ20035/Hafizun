import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { RecitationSessionService, SessionSummaryStats, EvaluatedWord } from '../../core/services/recitation-session.service';
import { LiveSessionEndSummaryDto, RecitationApiError } from '../../core/services/recitation-api.service';
import { QuranDataService } from '../../core/services/quran-data.service';
import { ToastService } from '../../core/services/toast.service';
import { SessionSummaryViewModel, AiCoachComment, WordAttentionItem } from './models/session-summary.models';

import { ConfettiCanvasComponent } from './components/confetti-canvas/confetti-canvas.component';
import { ShareAchievementModalComponent } from './components/share-achievement-modal/share-achievement-modal.component';

@Component({
  selector: 'app-session-summary',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ConfettiCanvasComponent,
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

  readonly circumference = 2 * Math.PI * 76;
  dashOffset = this.circumference;

  ngOnInit(): void {
    this.loadSessionData();
  }

  private loadSessionData(): void {
    // ─── Priority 1: Full backend DTO from live session end endpoint ───────────
    const backendDto: LiveSessionEndSummaryDto | null = this.sessionService.lastLiveEndSummary;

    if (backendDto) {
      this.loadFromBackendDto(backendDto);
      return;
    }

    // ─── Priority 2: Client-computed stats from active / completed config ──────
    const config = this.sessionService.lastCompletedConfig || (this.sessionService as any).activeConfigSubject?.value;
    const stats: SessionSummaryStats | null = this.sessionService.lastCompletedSummary || this.sessionService.calculateSummaryStats();
    const evaluatedWords: EvaluatedWord[] = this.sessionService.lastEvaluatedWords || [];

    const isLiveTask = config?.isLiveTask ?? false;

    // Fallback: If no session data exists, load rich demo data
    if (!config && !stats && evaluatedWords.length === 0) {
      this.loadDefaultDemoData();
      return;
    }

    const surahObj = config?.surahId ? this.quranDataService.getSurahById(config.surahId) : null;
    const realSurahName = config?.surahNameArabic || surahObj?.nameArabic || stats?.surahNameArabic || 'الفاتحة';
    const realSurahId = config?.surahId || stats?.surahId || 1;
    const startAyah = config?.startAyah || stats?.startAyah || 1;
    const endAyah = config?.endAyah || stats?.endAyah || (config?.surahRanges ? config.surahRanges[config.surahRanges.length - 1].endAyah : 7);

    const ranges = stats?.surahRanges?.map((r: any) => {
      const s = this.quranDataService.getSurahById(r.surahNumber);
      return {
        surahId: r.surahNumber,
        surahName: s ? s.nameArabic : `سورة ${r.surahNumber}`,
        startAyah: r.startAyah,
        endAyah: r.endAyah,
      };
    }) || (config?.surahRanges?.map((r: any) => {
      const s = this.quranDataService.getSurahById(r.surahNumber);
      return {
        surahId: r.surahNumber,
        surahName: s ? s.nameArabic : `سورة ${r.surahNumber}`,
        startAyah: r.startAyah,
        endAyah: r.endAyah,
      };
    }));

    const clientActiveDuration = this.sessionService.lastCompletedSummary?.durationSeconds 
      || this.sessionService.lastActiveDurationSeconds 
      || (stats ? stats.durationSeconds : 0);

    const ayahsCount = ranges && ranges.length > 0
      ? ranges.reduce((acc: number, r: any) => acc + (r.endAyah - r.startAyah + 1), 0)
      : (endAyah - startAyah + 1);

    const calcAccuracy = stats?.accuracyScore ?? (stats?.totalWords ? Math.round(((stats.correctCount || 0) / stats.totalWords) * 100) : (evaluatedWords.length > 0 ? 88 : 95));

    this.summaryData = {
      surahName: realSurahName.replace(/^سورة\s+/, ''),
      surahId: realSurahId,
      startAyah,
      endAyah,
      accuracyPercentage: calcAccuracy,
      durationSeconds: Math.round(clientActiveDuration || 10),
      correctWordsCount: stats?.correctCount || (evaluatedWords.length > 0 ? evaluatedWords.filter(w => w.status === 'correct').length : 8),
      totalWordsCount: stats?.totalWords || evaluatedWords.length || 29,
      mistakeCount: stats?.wrongCount || (evaluatedWords.length > 0 ? evaluatedWords.filter(w => w.status === 'wrong').length : 0),
      ayahsCount: ayahsCount > 0 ? ayahsCount : 7,
      isMultiSurah: (ranges && ranges.length > 1) || stats?.isMultiSurah || false,
      isLiveTask,
      sessionTypeLabel: isLiveTask ? 'تسميع المهمة اليومية' : 'جلسة الترتيل الحُر',
      modeLabel: isLiveTask ? 'مهمة مجدولة' : 'تسميع مباشر',
      surahDisplayLabel: stats?.surahDisplayLabel || `سورة ${realSurahName.replace(/^سورة\s+/, '')} (${startAyah}-${endAyah})`,
      surahRanges: ranges,
      dateFormatted: new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }),
    };

    this.updateGauge();

    // Extract words requiring attention directly from client evaluated words
    this.attentionWords = evaluatedWords
      .filter((w) => w.status === 'wrong' || w.status === 'missing' || (w.notes && w.notes.length > 0))
      .map((w, idx) => ({
        wordIndex: idx,
        surahId: w.token.surahId || realSurahId,
        ayahNumber: w.token.ayahNumber || 1,
        expectedWord: w.expectedWord || w.token.text,
        spokenWord: w.userSpokenText,
        reason: w.uiMessage || (w.status === 'wrong' ? 'نطق غير مطابق للمصحف' : 'كلمة لم تُلتقط بوضوح'),
      }));

    this.generateAiComments(this.summaryData.accuracyPercentage);
  }

  /**
   * Fallback default demo data
   */
  private loadDefaultDemoData(): void {
    this.summaryData = {
      surahName: 'الفاتحة',
      surahId: 1,
      startAyah: 1,
      endAyah: 7,
      accuracyPercentage: 92,
      durationSeconds: 45,
      correctWordsCount: 27,
      totalWordsCount: 29,
      mistakeCount: 1,
      ayahsCount: 7,
      isMultiSurah: false,
      isLiveTask: false,
      sessionTypeLabel: 'جلسة الترتيل الحُر',
      modeLabel: 'تسميع مباشر',
      surahDisplayLabel: 'سورة الفاتحة (١-٧)',
      dateFormatted: new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }),
    };

    this.updateGauge();

    this.aiComments = [
      {
        id: 'c1',
        kind: 'praise',
        title: 'تقييم الجلسة والأداء',
        text: 'تلاوتك لسورة الفاتحة تميّزت بإتقان الآيات المتلوة مع تطبيق أحكام التجويد الأساسية ومطابقة الرسم العثماني.',
      },
      {
        id: 'c2',
        kind: 'improvement',
        title: 'مواضع تحتاج إلى تركيز',
        text: 'التركيز على إكمال باقي الآيات الكريمة مع مراعاة استمرارية نفس مستوى الدقة في النطق والتشكيل.',
      },
      {
        id: 'c3',
        kind: 'rule',
        title: 'توصيات للجلسة القادمة',
        text: 'التأني في القراءة مع التركيز على مخارج الحروف ومدودها وضبط أحكام الوقف والابتداء.',
      },
    ];

    this.attentionWords = [];
  }

  /**
   * Populate summary data directly from backend LiveSessionEndSummaryDto
   */
  private loadFromBackendDto(dto: LiveSessionEndSummaryDto): void {
    const isLiveTask = this.sessionService.lastCompletedConfig?.isLiveTask ?? false;
    const surahRanges = dto.surahRanges?.map((r) => ({
      surahId: r.surahNumber,
      surahName: r.surahName,
      startAyah: r.startAyah,
      endAyah: r.endAyah,
    }));

    const cleanSurahName = dto.surahName?.replace(/^سورة\s+/, '') || 'الفاتحة';
    const surahDisplayLabel = dto.isMultiSurah && dto.surahRanges?.length
      ? dto.surahRanges.map((r) => `سورة ${r.surahName?.replace(/^سورة\s+/, '')} (${r.startAyah}-${r.endAyah})`).join('، ')
      : `سورة ${cleanSurahName} (${dto.startAyah}-${dto.endAyah})`;

    let ayahsCount = 0;
    if (dto.surahRanges?.length) {
      for (const r of dto.surahRanges) {
        ayahsCount += (r.endAyah - r.startAyah + 1);
      }
    } else {
      ayahsCount = dto.endAyah - dto.startAyah + 1;
    }

    const clientActiveDuration = this.sessionService.lastCompletedSummary?.durationSeconds 
      || this.sessionService.lastActiveDurationSeconds;

    const finalDuration = clientActiveDuration && clientActiveDuration > 0
      ? Math.round(clientActiveDuration)
      : Math.round(dto.durationSeconds || 10);

    this.summaryData = {
      surahName: cleanSurahName,
      surahId: dto.surahId,
      startAyah: dto.startAyah,
      endAyah: dto.endAyah,
      accuracyPercentage: dto.accuracyPercentage,
      durationSeconds: finalDuration,
      correctWordsCount: dto.correctWords,
      totalWordsCount: dto.totalWords || ayahsCount,
      mistakeCount: dto.mistakeCount,
      ayahsCount: ayahsCount > 0 ? ayahsCount : 7,
      isMultiSurah: dto.isMultiSurah,
      isLiveTask,
      sessionTypeLabel: isLiveTask ? 'تسميع المهمة اليومية' : 'جلسة الترتيل الحُر',
      modeLabel: isLiveTask ? 'مهمة مجدولة' : 'تسميع مباشر',
      surahDisplayLabel,
      surahRanges,
      dateFormatted: new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }),
    };

    this.updateGauge();

    // AI Coach Comments directly from backend endpoint payload
    if (dto.aiCoachComments && dto.aiCoachComments.length > 0) {
      this.aiComments = dto.aiCoachComments.map((c) => ({
        id: c.id,
        kind: c.kind,
        title: c.title,
        text: c.text,
      }));
    } else {
      this.generateAiComments(dto.accuracyPercentage);
    }

    // Words Needing Attention directly from backend endpoint payload
    this.attentionWords = (dto.wordsNeedingAttention || []).map((w) => ({
      wordIndex: w.wordIndex,
      surahId: w.surahId,
      ayahNumber: w.ayahNumber,
      expectedWord: w.expectedWord,
      spokenWord: w.spokenWord ?? undefined,
      reason: w.reason,
    }));
  }

  private generateAiComments(score: number): void {
    const sName = this.summaryData?.surahName || 'الفاتحة';

    if (score >= 90) {
      this.aiComments = [
        {
          id: '1',
          kind: 'praise',
          title: 'تقييم الجلسة والأداء',
          text: `أظهرت إتقاناً راقياً ومباركاً في تلاوة سورة ${sName}، مع ثبات المخارج ورتم القراءة المتزن.`,
        },
        {
          id: '2',
          kind: 'improvement',
          title: 'مواضع تحتاج إلى تركيز',
          text: 'حافظ على إعطاء المدود الطبيعية حقها وتأكيد السكون والوقوف عند فواصل الآيات الكريمة.',
        },
        {
          id: '3',
          kind: 'rule',
          title: 'توصيات للجلسة القادمة',
          text: 'هذا المستوى المرتفع يعزز تثبيت الآيات الكريمة في الذاكرة طويلة المدى، واصل التقدم!',
        },
      ];
    } else if (score >= 70) {
      this.aiComments = [
        {
          id: '1',
          kind: 'praise',
          title: 'تقييم الجلسة والأداء',
          text: `تلاوتك لسورة ${sName} جيدة ومبشرة، وهناك تقدم ملموس في الطلاقة والثقة أثناء الترتيل.`,
        },
        {
          id: '2',
          kind: 'improvement',
          title: 'مواضع تحتاج إلى تركيز',
          text: 'انتبه للمخارج المظللة وخاصة أحكام التفخيم والترقيق بين الحروف المتجانسة.',
        },
        {
          id: '3',
          kind: 'rule',
          title: 'توصيات للجلسة القادمة',
          text: 'أعطِ النون والميم المشددتين حقهما من الغنة حركتين لضمان سلامة الأداء.',
        },
      ];
    } else {
      this.aiComments = [
        {
          id: '1',
          kind: 'improvement',
          title: 'تقييم الجلسة والأداء',
          text: `تلاوتك لسورة ${sName} تميّزت بالانطلاق والبدء الطيب، ونوصي بالمزيد من التكرار والتمهل لضبط الأداء.`,
        },
        {
          id: '2',
          kind: 'improvement',
          title: 'مواضع تحتاج إلى تركيز',
          text: 'التركيز على إكمال باقي الآيات الكريمة مع مراعاة استمرارية الدقة في النطق والتشكيل.',
        },
        {
          id: '3',
          kind: 'rule',
          title: 'توصيات للجلسة القادمة',
          text: 'التأني في القراءة مع التركيز على مخارج الحروف ومدودها ومراجعة قواعد الوقف والابتداء.',
        },
      ];
    }
  }

  private updateGauge(): void {
    const clampedScore = Math.min(100, Math.max(0, this.summaryData?.accuracyPercentage || 0));
    this.dashOffset = this.circumference - (this.circumference * clampedScore) / 100;
  }

  get gaugeStroke(): string {
    const score = this.summaryData?.accuracyPercentage || 0;
    return score >= 70 ? 'url(#goldScoreGrad)' : 'url(#bronzeScoreGrad)';
  }

  get accuracySurahName(): string {
    if (this.summaryData?.isMultiSurah && this.summaryData.surahDisplayLabel) {
      return this.summaryData.surahDisplayLabel;
    }
    const name = (this.summaryData?.surahName || '').replace(/^سورة\s+/, '').trim();
    return name ? `سورة ${name}` : 'سورة';
  }

  get accuracyAyahRange(): string | null {
    if (!this.summaryData || this.summaryData.isMultiSurah) return null;
    return `الآيات ${this.toArabicNumerals(this.summaryData.startAyah)} – ${this.toArabicNumerals(this.summaryData.endAyah)}`;
  }

  get scoreVerdict(): { text: string; subtext: string; pillClass: string } {
    const score = this.summaryData?.accuracyPercentage || 0;
    if (score >= 90) {
      return {
        text: 'إتقان تام ومبارك',
        subtext: 'تلاوة سليمة ومطابقة للمصحف الشريف',
        pillClass: 'verdict-emerald',
      };
    }
    if (score >= 70) {
      return {
        text: 'أداء جيد ومبشر',
        subtext: 'واصل الترتيل مع ضبط الملاحظات البسيطة',
        pillClass: 'verdict-gold',
      };
    }
    return {
      text: 'يحتاج إلى مراجعة',
      subtext: 'كل محاولة تقربك من الإتقان، راجع الكلمات المظللة',
      pillClass: 'verdict-amber',
    };
  }

  get primaryComment(): AiCoachComment | undefined {
    return this.aiComments[0];
  }

  get extraComments(): AiCoachComment[] {
    return this.aiComments.slice(1);
  }

  kindLabel(kind: AiCoachComment['kind']): string {
    if (kind === 'praise') return 'إشادة';
    if (kind === 'rule') return 'حكم تجويدي';
    return 'للتحسين';
  }

  get wordAccuracyPercentage(): number {
    if (!this.summaryData || !this.summaryData.totalWordsCount || this.summaryData.totalWordsCount === 0) return 100;
    return Math.min(100, Math.max(0, Math.round((this.summaryData.correctWordsCount / this.summaryData.totalWordsCount) * 100)));
  }

  formatDuration(sec: number): string {
    const totalSec = Math.round(sec || 0);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    const mAr = this.toArabicNumerals(m);
    const sAr = this.toArabicNumerals(s < 10 ? `0${s}` : s);
    return `${mAr}:${sAr} دقيقة`;
  }

  toArabicNumerals(num: number | string): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(num).replace(/[0-9]/g, (w) => arabicDigits[parseInt(w, 10)]);
  }

  openShare(): void {
    this.showShareModal = true;
  }

  closeShare(): void {
    this.showShareModal = false;
  }

  goToNewSession(): void {
    this.router.navigate(['/app/session-setup']);
  }

  goToToday(): void {
    this.router.navigate(['/app/today']);
  }

  goToProgress(): void {
    this.router.navigate(['/app/plans/sessions-history']);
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
}
