import { Component, Input, OnInit, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-accuracy-hero',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section class="accuracy-hero-card flex flex-col items-center justify-center text-center relative overflow-hidden p-6 sm:p-8 rounded-3xl">
      <!-- Ambient Backlight Blur Blob -->
      <div
        class="ambient-glow absolute pointer-events-none rounded-full blur-3xl opacity-20 -z-0"
        [ngClass]="{
          'glow-emerald': score >= 90,
          'glow-gold': score >= 70 && score < 90,
          'glow-orange': score < 70
        }"
      ></div>

      <!-- Main Gauge Wrapper -->
      <div class="relative z-10 flex flex-col items-center">
        <!-- Badge Tier -->
        <div
          class="tier-badge inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold mb-5 tracking-wide shadow-sm"
          [ngClass]="{
            'badge-emerald': score >= 90,
            'badge-gold': score >= 70 && score < 90,
            'badge-orange': score < 70
          }"
        >
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
          </svg>
          <span>{{ badgeLabel }}</span>
        </div>

        <!-- Animated Progress Circle -->
        <div class="gauge-container relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center my-2">
          <svg class="w-full h-full transform -rotate-90" viewBox="0 0 120 120">
            <!-- Background Track Circle -->
            <circle
              cx="60"
              cy="60"
              r="52"
              class="track-circle"
              stroke-width="10"
              fill="transparent"
            />
            <!-- Animated Score Fill Ring -->
            <circle
              cx="60"
              cy="60"
              r="52"
              class="progress-ring transition-all duration-1000 ease-out"
              [attr.stroke-dasharray]="circumference"
              [attr.stroke-dashoffset]="dashOffset"
              stroke-width="10"
              stroke-linecap="round"
              fill="transparent"
              [ngClass]="{
                'stroke-emerald': score >= 90,
                'stroke-gold': score >= 70 && score < 90,
                'stroke-orange': score < 70
              }"
            />
          </svg>

          <!-- Central Score & Percentage Display -->
          <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span class="score-number font-extrabold text-4xl sm:text-5xl tracking-tight">
              {{ toArabicNumerals(score) }}٪
            </span>
            <span class="score-label text-xs sm:text-sm font-semibold opacity-75 mt-1">
              نسبة الدقة
            </span>
          </div>
        </div>

        <!-- Headline Message -->
        <h1 class="headline-text text-xl sm:text-2xl font-bold mt-4 max-w-md leading-relaxed">
          {{ headlineMessage }}
        </h1>
        <p class="subhead-text text-sm opacity-80 mt-1 max-w-md">
          <ng-container *ngIf="isMultiSurah && surahDisplayLabel; else singleSurahLabel">
            {{ surahDisplayLabel }}
          </ng-container>
          <ng-template #singleSurahLabel>
            سورة {{ surahName }} · الآيات {{ toArabicNumerals(startAyah) }} إلى {{ toArabicNumerals(endAyah) }}
          </ng-template>
        </p>
      </div>
    </section>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .accuracy-hero-card {
        background: var(--hero-card-bg, rgba(255, 255, 255, 0.75));
        border: 1px solid var(--hero-card-border, rgba(207, 168, 60, 0.25));
        backdrop-filter: blur(16px);
      }

      :host-context([data-theme="dark"]) .accuracy-hero-card {
        background: rgba(13, 13, 13, 0.85);
        border-color: rgba(207, 168, 60, 0.2);
      }

      :host-context([data-theme="light"]) .accuracy-hero-card {
        background: rgba(250, 249, 245, 0.85);
        border-color: rgba(207, 168, 60, 0.3);
      }

      .ambient-glow {
        width: 260px;
        height: 260px;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
      }
      .glow-emerald { background: radial-gradient(circle, #10b981 0%, transparent 70%); }
      .glow-gold { background: radial-gradient(circle, #cfa83c 0%, transparent 70%); }
      .glow-orange { background: radial-gradient(circle, #f97316 0%, transparent 70%); }

      .track-circle {
        stroke: var(--gauge-track, rgba(207, 168, 60, 0.15));
      }

      .stroke-emerald { stroke: #10b981; }
      .stroke-gold { stroke: #cfa83c; }
      .stroke-orange { stroke: #f97316; }

      .badge-emerald {
        background: rgba(16, 185, 129, 0.15);
        color: #10b981;
        border: 1px solid rgba(16, 185, 129, 0.3);
      }
      .badge-gold {
        background: rgba(207, 168, 60, 0.15);
        color: #cfa83c;
        border: 1px solid rgba(207, 168, 60, 0.35);
      }
      .badge-orange {
        background: rgba(249, 115, 22, 0.15);
        color: #f97316;
        border: 1px solid rgba(249, 115, 22, 0.3);
      }
    `,
  ],
})
export class AccuracyHeroComponent implements OnInit, OnChanges {
  @Input() score = 94;
  @Input() surahName = 'الملك';
  @Input() startAyah = 1;
  @Input() endAyah = 30;
  @Input() surahDisplayLabel?: string;
  @Input() isMultiSurah?: boolean = false;

  readonly circumference = 2 * Math.PI * 52; // ~326.72
  dashOffset = this.circumference;

  ngOnInit(): void {
    this.updateGauge();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['score']) {
      this.updateGauge();
    }
  }

  private updateGauge(): void {
    const clampedScore = Math.min(100, Math.max(0, this.score));
    this.dashOffset = this.circumference - (this.circumference * clampedScore) / 100;
  }

  get badgeLabel(): string {
    if (this.score >= 90) return 'أداء ممتاز ✦';
    if (this.score >= 70) return 'أداء جيد جداً ✦';
    return 'جلسة تلاوة ومثابرة';
  }

  get headlineMessage(): string {
    if (this.score >= 90) return 'ما شاء الله! تلاوة متقنة ورائعة';
    if (this.score >= 70) return 'أحسنت، استمر على هذا الأداء!';
    return 'كل تلاوة تُقرّبك — المهم الاستمرار والتحسين';
  }

  toArabicNumerals(num: number): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(num).replace(/[0-9]/g, (w) => arabicDigits[parseInt(w, 10)]);
  }
}
