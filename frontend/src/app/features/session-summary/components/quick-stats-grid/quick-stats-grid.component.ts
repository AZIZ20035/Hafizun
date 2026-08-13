import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-quick-stats-grid',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 w-full">
      <!-- Ayahs Recited Stat Card -->
      <div class="stat-bento-card flex items-center gap-3.5 p-4 sm:p-5 rounded-2xl border transition-all duration-300">
        <div class="stat-icon-box w-12 h-12 rounded-xl flex items-center justify-center shrink-0">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/>
            <path d="M6 6h10"/>
            <path d="M6 10h10"/>
          </svg>
        </div>
        <div class="flex flex-col text-right">
          <span class="text-xs font-semibold opacity-75">الآيات المتلوة</span>
          <span class="stat-value font-extrabold text-lg sm:text-xl tracking-tight mt-0.5">
            {{ toArabicNumerals(ayahsCount) }} آية
          </span>
          <span class="text-[11px] opacity-60 font-medium truncate mt-0.5">
            سورة {{ surahName }}
          </span>
        </div>
      </div>

      <!-- Duration Stat Card -->
      <div class="stat-bento-card flex items-center gap-3.5 p-4 sm:p-5 rounded-2xl border transition-all duration-300">
        <div class="stat-icon-box w-12 h-12 rounded-xl flex items-center justify-center shrink-0">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"/>
            <polyline points="12 6 12 12 16 14"/>
          </svg>
        </div>
        <div class="flex flex-col text-right">
          <span class="text-xs font-semibold opacity-75">المدة الزمنية</span>
          <span class="stat-value font-extrabold text-lg sm:text-xl tracking-tight mt-0.5">
            {{ formatDuration(durationSeconds) }}
          </span>
          <span class="text-[11px] opacity-60 font-medium mt-0.5">
            تلاوة مستمرة
          </span>
        </div>
      </div>

      <!-- Correct Words Stat Card -->
      <div class="stat-bento-card flex items-center gap-3.5 p-4 sm:p-5 rounded-2xl border transition-all duration-300">
        <div class="stat-icon-box w-12 h-12 rounded-xl flex items-center justify-center shrink-0">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
            <polyline points="22 4 12 14.01 9 11.01"/>
          </svg>
        </div>
        <div class="flex flex-col text-right">
          <span class="text-xs font-semibold opacity-75">الكلمات الصحيحة</span>
          <span class="stat-value font-extrabold text-lg sm:text-xl tracking-tight mt-0.5">
            {{ toArabicNumerals(correctWords) }} / {{ toArabicNumerals(totalWords) }}
          </span>
          <span class="text-[11px] opacity-60 font-medium mt-0.5">
            كلمات متقنة النطق
          </span>
        </div>
      </div>

      <!-- Mistake Count Stat Card -->
      <div class="stat-bento-card flex items-center gap-3.5 p-4 sm:p-5 rounded-2xl border transition-all duration-300">
        <div class="stat-icon-box-mistake w-12 h-12 rounded-xl flex items-center justify-center shrink-0">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
          </svg>
        </div>
        <div class="flex flex-col text-right">
          <span class="text-xs font-semibold opacity-75">الأخطاء</span>
          <span class="stat-value font-extrabold text-lg sm:text-xl tracking-tight mt-0.5">
            {{ toArabicNumerals(mistakeCount) }}
          </span>
          <span class="text-[11px] opacity-60 font-medium mt-0.5">
            {{ mistakeCount === 0 ? 'بدون أخطاء' : 'كلمات تحتاج مراجعة' }}
          </span>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .stat-bento-card {
        background: var(--stat-card-bg, rgba(255, 255, 255, 0.7));
        border-color: var(--stat-card-border, rgba(207, 168, 60, 0.2));
        backdrop-filter: blur(12px);
      }

      .stat-bento-card:hover {
        transform: translateY(-2px);
        border-color: rgba(207, 168, 60, 0.45);
        box-shadow: 0 8px 24px -6px rgba(207, 168, 60, 0.15);
      }

      :host-context([data-theme="dark"]) .stat-bento-card {
        background: rgba(26, 26, 26, 0.75);
        border-color: rgba(207, 168, 60, 0.2);
      }

      :host-context([data-theme="light"]) .stat-bento-card {
        background: rgba(250, 249, 245, 0.85);
        border-color: rgba(207, 168, 60, 0.25);
      }

      .stat-icon-box {
        background: rgba(207, 168, 60, 0.12);
        color: #cfa83c;
        border: 1px solid rgba(207, 168, 60, 0.25);
      }

      .stat-icon-box-mistake {
        background: rgba(245, 158, 11, 0.12);
        color: #f59e0b;
        border: 1px solid rgba(245, 158, 11, 0.25);
      }

      :host-context([data-theme="dark"]) .stat-icon-box-mistake {
        background: rgba(245, 158, 11, 0.15);
        color: #fbbf24;
        border-color: rgba(245, 158, 11, 0.3);
      }
    `,
  ],
})
export class QuickStatsGridComponent {
  @Input() ayahsCount = 25;
  @Input() surahName = 'الملك';
  @Input() durationSeconds = 270;
  @Input() correctWords = 185;
  @Input() totalWords = 200;
  @Input() mistakeCount = 0;

  formatDuration(sec: number): string {
    const totalSec = Math.round(sec || 0);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    const mAr = this.toArabicNumerals(m);
    const sAr = this.toArabicNumerals(s < 10 ? `0${s}` : s);
    return `${mAr}:${sAr} دقيقة`;
  }

  toArabicNumerals(val: number | string): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(val).replace(/[0-9]/g, (w) => arabicDigits[parseInt(w, 10)]);
  }
}
