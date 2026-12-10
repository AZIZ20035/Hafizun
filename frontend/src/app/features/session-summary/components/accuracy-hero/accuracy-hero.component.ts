import { Component, Input, OnInit, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-accuracy-hero',
  standalone: true,
  imports: [CommonModule],
  template: `
    <article class="score-card">
      <div class="ambient" aria-hidden="true"></div>

      <div class="gauge" [attr.aria-label]="'نسبة الدقة ' + toArabicNumerals(score) + ' بالمائة'">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle class="track" cx="60" cy="60" r="50" fill="none" stroke-width="8" />
          <circle
            class="fill"
            cx="60"
            cy="60"
            r="50"
            fill="none"
            stroke-width="8"
            stroke-linecap="round"
            [attr.stroke-dasharray]="circumference"
            [attr.stroke-dashoffset]="dashOffset"
          />
        </svg>
        <div class="gauge-center">
          <span class="score-num">{{ toArabicNumerals(score) }}</span>
          <span class="score-unit">٪</span>
        </div>
      </div>

      <div class="score-copy">
        <span class="tier">{{ badgeLabel }}</span>
        <p class="caption">نسبة الدقة</p>
        <p class="headline">{{ headlineMessage }}</p>
      </div>
    </article>
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
        min-height: 0;
      }

      .score-card {
        position: relative;
        display: flex;
        align-items: center;
        gap: 1.1rem;
        height: 100%;
        min-height: 0;
        padding: 1rem 1.15rem;
        border-radius: 1.25rem;
        overflow: hidden;
        border: 1px solid rgba(207, 168, 60, 0.28);
        backdrop-filter: blur(18px);
      }

      :host-context([data-theme='light']) .score-card {
        background: linear-gradient(160deg, rgba(250, 249, 245, 0.94) 0%, rgba(243, 229, 171, 0.22) 100%);
      }

      :host-context([data-theme='dark']) .score-card {
        background: linear-gradient(160deg, rgba(13, 13, 13, 0.88) 0%, rgba(26, 26, 26, 0.92) 100%);
        border-color: rgba(207, 168, 60, 0.22);
      }

      .ambient {
        position: absolute;
        width: 180px;
        height: 180px;
        inset-inline-start: -20px;
        top: 50%;
        transform: translateY(-50%);
        border-radius: 50%;
        background: radial-gradient(circle, rgba(207, 168, 60, 0.28) 0%, transparent 70%);
        filter: blur(18px);
        pointer-events: none;
      }

      .gauge {
        position: relative;
        width: clamp(6.4rem, 9vw, 8.4rem);
        height: clamp(6.4rem, 9vw, 8.4rem);
        flex-shrink: 0;
        z-index: 1;
      }

      .gauge svg {
        width: 100%;
        height: 100%;
        transform: rotate(-90deg);
      }

      .track {
        stroke: rgba(207, 168, 60, 0.16);
      }

      .fill {
        stroke: #cfa83c;
        transition: stroke-dashoffset 1s ease-out;
      }

      .gauge-center {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.05rem;
      }

      .score-num {
        font-size: clamp(1.55rem, 2.4vw, 2.05rem);
        font-weight: 800;
        letter-spacing: -0.03em;
        line-height: 1;
      }

      .score-unit {
        font-size: 0.95rem;
        font-weight: 800;
        color: #aa7c11;
        margin-top: 0.15rem;
      }

      :host-context([data-theme='dark']) .score-unit {
        color: #f3e5ab;
      }

      .score-copy {
        position: relative;
        z-index: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 0.28rem;
      }

      .tier {
        align-self: flex-start;
        padding: 0.22rem 0.65rem;
        border-radius: 999px;
        font-size: 0.68rem;
        font-weight: 800;
        background: rgba(207, 168, 60, 0.16);
        color: #aa7c11;
        border: 1px solid rgba(207, 168, 60, 0.32);
      }

      :host-context([data-theme='dark']) .tier {
        color: #f3e5ab;
      }

      .caption {
        margin: 0;
        font-size: 0.72rem;
        font-weight: 700;
        opacity: 0.58;
      }

      .headline {
        margin: 0;
        font-size: clamp(0.92rem, 1.25vw, 1.12rem);
        font-weight: 800;
        line-height: 1.45;
        max-width: 16rem;
      }

      @media (max-width: 720px) {
        .score-card {
          padding: 0.85rem 1rem;
          gap: 0.85rem;
        }

        .headline {
          max-width: none;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .fill {
          transition: none;
        }
      }
    `,
  ],
})
export class AccuracyHeroComponent implements OnInit, OnChanges {
  @Input() score = 0;
  @Input() surahName = '';
  @Input() startAyah = 1;
  @Input() endAyah = 1;
  @Input() surahDisplayLabel?: string;
  @Input() isMultiSurah?: boolean = false;

  readonly circumference = 2 * Math.PI * 50;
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
    const clamped = Math.min(100, Math.max(0, this.score || 0));
    this.dashOffset = this.circumference - (this.circumference * clamped) / 100;
  }

  get badgeLabel(): string {
    if (this.score >= 90) return 'أداء ممتاز';
    if (this.score >= 70) return 'أداء جيد';
    return 'يحتاج مراجعة';
  }

  get headlineMessage(): string {
    if (this.score >= 90) return 'تلاوة متقنة وثابتة المخارج.';
    if (this.score >= 70) return 'أداء مبشر — واصل الضبط بتمهّل.';
    return 'كل محاولة تقرّبك. راجع الكلمات المظللة.';
  }

  toArabicNumerals(num: number): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(num).replace(/[0-9]/g, (w) => arabicDigits[parseInt(w, 10)]);
  }
}
