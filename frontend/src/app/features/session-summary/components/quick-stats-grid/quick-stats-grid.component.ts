import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-quick-stats-grid',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="stats-root-card p-4 sm:p-5 rounded-3xl border flex flex-col justify-between select-none h-full min-h-0 relative overflow-hidden">
      
      <!-- Ambient Backlight -->
      <div class="absolute -top-10 -left-10 w-36 h-36 rounded-full bg-gold/10 blur-2xl pointer-events-none"></div>

      <!-- 1. Section Header -->
      <div class="flex items-center justify-between pb-2 mb-1.5 border-b border-gold/15 shrink-0 relative z-10">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-gold/15 text-gold flex items-center justify-center border border-gold/30 shrink-0 shadow-sm">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20v-6M6 20V10M18 20V4"/>
            </svg>
          </div>
          <div class="flex flex-col text-right">
            <h2 class="text-xs sm:text-sm font-black tracking-tight">مؤشرات وإحصائيات التلاوة</h2>
            <p class="text-[10px] opacity-70 font-semibold">تفاصيل الأداء اللفظي والزمني للجلسة</p>
          </div>
        </div>

        <span class="inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-0.5 rounded-full bg-gold/15 text-gold border border-gold/30 shadow-2xs shrink-0">
          <span>بيانات رقمية</span>
          <span>✦</span>
        </span>
      </div>

      <!-- 2. 2x2 Bento Metric Cards Grid -->
      <div class="grid grid-cols-2 gap-2.5 flex-1 min-h-0 my-1 items-stretch relative z-10">
        
        <!-- Tile 1: Ayahs Count -->
        <div class="stat-bento-tile p-3 rounded-2xl border transition-all duration-200 flex flex-col justify-between">
          <div class="flex items-center justify-between gap-1.5">
            <span class="text-[11px] font-bold opacity-75">الآيات المتلوة</span>
            <div class="stat-icon-box w-7 h-7 rounded-lg flex items-center justify-center shrink-0">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/>
                <path d="M6 6h10"/>
                <path d="M6 10h10"/>
              </svg>
            </div>
          </div>

          <div class="my-auto py-1">
            <div class="flex items-baseline gap-1">
              <span class="stat-value font-black text-2xl sm:text-3xl tracking-tight">
                {{ toArabicNumerals(ayahsCount) }}
              </span>
              <span class="text-xs font-bold opacity-75">آية كريمة</span>
            </div>
            <p class="text-[10px] font-bold truncate mt-0.5 font-quran text-gold">
              سورة {{ surahName }}
            </p>
          </div>
        </div>

        <!-- Tile 2: Duration -->
        <div class="stat-bento-tile p-3 rounded-2xl border transition-all duration-200 flex flex-col justify-between">
          <div class="flex items-center justify-between gap-1.5">
            <span class="text-[11px] font-bold opacity-75">مدة التلاوة</span>
            <div class="stat-icon-box w-7 h-7 rounded-lg flex items-center justify-center shrink-0">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"/>
                <polyline points="12 6 12 12 16 14"/>
              </svg>
            </div>
          </div>

          <div class="my-auto py-1">
            <div class="flex items-baseline gap-1">
              <span class="stat-value font-black text-2xl sm:text-3xl tracking-tight">
                {{ formatDuration(durationSeconds) }}
              </span>
            </div>
            <p class="text-[10px] opacity-75 font-semibold mt-0.5">
              تلاوة وترتيل نشط
            </p>
          </div>
        </div>

        <!-- Tile 3: Correct Words -->
        <div class="stat-bento-tile p-3 rounded-2xl border transition-all duration-200 flex flex-col justify-between">
          <div class="flex items-center justify-between gap-1.5">
            <span class="text-[11px] font-bold opacity-75">دقة الكلمات</span>
            <div class="stat-icon-box w-7 h-7 rounded-lg flex items-center justify-center shrink-0">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                <polyline points="22 4 12 14.01 9 11.01"/>
              </svg>
            </div>
          </div>

          <div class="my-auto py-1">
            <div class="flex items-baseline gap-1">
              <span class="stat-value font-black text-2xl sm:text-3xl tracking-tight">
                {{ toArabicNumerals(correctWords) }}
              </span>
              <span class="text-xs font-bold opacity-75">/ {{ toArabicNumerals(totalWords) }} كلمة</span>
            </div>
            
            <!-- Mini accuracy bar -->
            <div class="w-full bg-black/10 dark:bg-white/10 h-1.5 rounded-full mt-1.5 overflow-hidden">
              <div
                class="h-full rounded-full transition-all duration-700 bg-gradient-to-l from-gold via-amber-400 to-emerald-500"
                [style.width.%]="wordAccuracyPercent"
              ></div>
            </div>
          </div>
        </div>

        <!-- Tile 4: Mistake Count -->
        <div class="stat-bento-tile p-3 rounded-2xl border transition-all duration-200 flex flex-col justify-between">
          <div class="flex items-center justify-between gap-1.5">
            <span class="text-[11px] font-bold opacity-75">ملاحظات التجويد</span>
            <div
              class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              [ngClass]="mistakeCount === 0 ? 'stat-icon-box-success' : 'stat-icon-box-mistake'"
            >
              <svg *ngIf="mistakeCount === 0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
              </svg>
              <svg *ngIf="mistakeCount > 0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
              </svg>
            </div>
          </div>

          <div class="my-auto py-1">
            <div class="flex items-baseline gap-1">
              <span
                class="stat-value font-black text-2xl sm:text-3xl tracking-tight"
                [ngClass]="mistakeCount === 0 ? 'text-emerald-500' : 'text-amber-500'"
              >
                {{ mistakeCount === 0 ? '٠' : toArabicNumerals(mistakeCount) }}
              </span>
              <span class="text-xs font-bold opacity-75">
                {{ mistakeCount === 0 ? 'ملاحظة' : 'كلمات تحتاج عناية' }}
              </span>
            </div>
            <p class="text-[10px] opacity-75 font-semibold mt-0.5">
              {{ mistakeCount === 0 ? 'إتقان تام للآيات الكريمة' : 'تنبيهات للمراجعة والتصحيح' }}
            </p>
          </div>
        </div>
      </div>

      <!-- 3. Bottom Recitation Scope Banner -->
      <div class="scope-banner p-2.5 rounded-xl border flex items-center justify-between gap-2 shrink-0 mt-1 relative z-10">
        <div class="flex items-center gap-2">
          <div class="w-7 h-7 rounded-lg bg-gold/15 text-gold flex items-center justify-center border border-gold/30 shrink-0">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>
              <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
            </svg>
          </div>
          <div class="flex flex-col text-right">
            <span class="text-[10px] font-bold opacity-65">نطاق التلاوة المستهدفة</span>
            <span class="font-quran text-xs sm:text-sm font-bold text-gold">
              سورة {{ surahName }} · {{ toArabicNumerals(ayahsCount) }} آية
            </span>
          </div>
        </div>

        <span class="text-[10px] font-bold px-2.5 py-0.5 rounded-lg bg-gold/10 text-gold border border-gold/25 shrink-0">
          تسميع وتقييم لحظي ✦
        </span>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }

      .stats-root-card {
        background: var(--stats-bg, rgba(255, 255, 255, 0.88));
        border: 1px solid rgba(207, 168, 60, 0.32);
        backdrop-filter: blur(16px);
        box-shadow: 0 10px 30px -10px rgba(207, 168, 60, 0.18);
      }

      :host-context([data-theme="dark"]) .stats-root-card {
        background: rgba(18, 18, 18, 0.92);
        border-color: rgba(207, 168, 60, 0.28);
        box-shadow: 0 12px 36px -10px rgba(0, 0, 0, 0.55);
      }

      :host-context([data-theme="light"]) .stats-root-card {
        background: rgba(250, 249, 245, 0.96);
        border-color: rgba(207, 168, 60, 0.38);
        box-shadow: 0 10px 30px -8px rgba(207, 168, 60, 0.18);
      }

      .stat-bento-tile {
        background: rgba(207, 168, 60, 0.05);
        border-color: rgba(207, 168, 60, 0.22);
      }
      .stat-bento-tile:hover {
        border-color: rgba(207, 168, 60, 0.45);
      }

      :host-context([data-theme="dark"]) .stat-bento-tile {
        background: rgba(26, 26, 26, 0.85);
        border-color: rgba(207, 168, 60, 0.25);
      }

      :host-context([data-theme="light"]) .stat-bento-tile {
        background: rgba(255, 255, 255, 0.92);
        border-color: rgba(207, 168, 60, 0.32);
      }

      .stat-icon-box {
        background: rgba(207, 168, 60, 0.12);
        color: #cfa83c;
        border: 1px solid rgba(207, 168, 60, 0.25);
      }

      .stat-icon-box-success {
        background: rgba(16, 185, 129, 0.14);
        color: #059669;
        border: 1px solid rgba(16, 185, 129, 0.35);
      }
      :host-context([data-theme="dark"]) .stat-icon-box-success {
        color: #34d399;
      }

      .stat-icon-box-mistake {
        background: rgba(245, 158, 11, 0.14);
        color: #d97706;
        border: 1px solid rgba(245, 158, 11, 0.35);
      }
      :host-context([data-theme="dark"]) .stat-icon-box-mistake {
        color: #fbbf24;
      }

      .scope-banner {
        background: rgba(207, 168, 60, 0.08);
        border-color: rgba(207, 168, 60, 0.25);
      }
      :host-context([data-theme="dark"]) .scope-banner {
        background: rgba(26, 26, 26, 0.75);
        border-color: rgba(207, 168, 60, 0.22);
      }

      .stat-value {
        font-family: 'Cairo', system-ui, sans-serif;
      }
      :host-context([data-theme="dark"]) .stat-value {
        color: #faf9f5;
      }
      :host-context([data-theme="light"]) .stat-value {
        color: #1a1a1a;
      }

      .text-gold {
        color: #cfa83c;
      }
      :host-context([data-theme="light"]) .text-gold {
        color: #aa7c11;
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

  get wordAccuracyPercent(): number {
    if (!this.totalWords || this.totalWords === 0) return 100;
    return Math.min(100, Math.max(0, Math.round((this.correctWords / this.totalWords) * 100)));
  }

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
