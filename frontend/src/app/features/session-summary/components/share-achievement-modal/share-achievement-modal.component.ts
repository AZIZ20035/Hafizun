import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-share-achievement-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div
      *ngIf="isOpen"
      class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-md animate-fade-in"
      (click)="onClose()"
      role="dialog"
      aria-modal="true"
    >
      <div
        class="share-modal-card w-full sm:max-w-md p-6 sm:p-7 rounded-t-3xl sm:rounded-3xl border shadow-2xl relative transition-all duration-300 animate-slide-up"
        (click)="$event.stopPropagation()"
      >
        <!-- Modal Drag Handle (Mobile) -->
        <div class="w-12 h-1.5 rounded-full bg-gold/30 mx-auto mb-4 sm:hidden"></div>

        <!-- Close Button -->
        <button
          type="button"
          (click)="onClose()"
          class="absolute top-5 left-5 w-10 h-10 rounded-full flex items-center justify-center border border-gold/30 text-gold hover:bg-gold/15 transition-colors cursor-pointer"
          aria-label="إغلاق"
        >
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/>
          </svg>
        </button>

        <!-- Header -->
        <div class="flex items-center gap-3 mb-5">
          <div class="w-11 h-11 rounded-2xl bg-gold/15 text-gold flex items-center justify-center border border-gold/30 shrink-0">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
            </svg>
          </div>
          <div class="text-right">
            <h2 class="text-lg font-bold">مشاركة إنجاز التلاوة</h2>
            <p class="text-xs opacity-75">شارك نتيجة التلاوة والإتقان مع الأصدقاء والعائلة</p>
          </div>
        </div>

        <!-- Preview Achievement Card -->
        <div class="achievement-preview-card p-6 rounded-2xl border relative overflow-hidden text-center my-4">
          <!-- Background Subtle Glow -->
          <div class="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-gold/15 blur-2xl pointer-events-none"></div>

          <!-- Hafizen Brand Header -->
          <div class="flex items-center justify-between border-b border-gold/20 pb-3 mb-4 text-xs font-semibold opacity-80">
            <span class="text-gold tracking-widest font-black">حَافِظِينَ ✦ HAFIZEN</span>
            <span>{{ currentDateFormatted }}</span>
          </div>

          <!-- Quran Surah & Score -->
          <div class="my-3">
            <span class="text-xs font-semibold opacity-70 block mb-1">جلسة تلاوة ومراجعة</span>
            <h3 class="font-quran text-2xl font-bold text-gold">
              <ng-container *ngIf="isMultiSurah; else singleSurahCardTitle">
                {{ surahName }}
              </ng-container>
              <ng-template #singleSurahCardTitle>
                سورة {{ surahName }}
              </ng-template>
            </h3>
            <p class="text-xs opacity-80 mt-0.5">
              <ng-container *ngIf="isMultiSurah && surahDisplayLabel; else singleSurahAyahs">
                {{ surahDisplayLabel }}
              </ng-container>
              <ng-template #singleSurahAyahs>
                الآيات {{ toArabicNumerals(startAyah) }} – {{ toArabicNumerals(endAyah) }}
              </ng-template>
            </p>
          </div>

          <!-- Score Circle -->
          <div class="flex items-center justify-center my-4 py-3 rounded-xl bg-gold/10 border border-gold/25">
            <div class="flex flex-col items-center">
              <span class="text-3xl font-black text-gold">{{ toArabicNumerals(score) }}٪</span>
              <span class="text-xs opacity-75 font-semibold mt-0.5">نسبة الدقة والإتقان</span>
            </div>
          </div>

          <!-- Footer quote -->
          <p class="text-[11px] opacity-60 font-medium italic">
            "خيركم من تعلم القرآن وعلّمه"
          </p>
        </div>

        <!-- Action Buttons -->
        <div class="flex flex-col gap-2.5 mt-5">
          <button
            type="button"
            (click)="onCopyLink()"
            class="btn-gold-action w-full h-12 rounded-2xl font-bold flex items-center justify-center gap-2 text-sm shadow-lg transition-transform active:scale-95 cursor-pointer"
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
            </svg>
            <span>{{ copied ? 'تم نسخ الرابط بنجاح! ✦' : 'نسخ رابط الإنجاز' }}</span>
          </button>

          <button
            type="button"
            (click)="onNativeShare()"
            class="btn-secondary-action w-full h-12 rounded-2xl font-bold flex items-center justify-center gap-2 text-sm border transition-transform active:scale-95 cursor-pointer"
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>
            </svg>
            <span>مشاركة عبر التطبيقات</span>
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .share-modal-card {
        background: var(--modal-bg, rgba(13, 13, 13, 0.95));
        border-color: rgba(207, 168, 60, 0.3);
      }

      :host-context([data-theme="light"]) .share-modal-card {
        background: rgba(250, 249, 245, 0.98);
        border-color: rgba(207, 168, 60, 0.4);
      }

      .achievement-preview-card {
        background: var(--preview-bg, rgba(207, 168, 60, 0.05));
        border-color: rgba(207, 168, 60, 0.25);
      }

      .btn-gold-action {
        background: linear-gradient(135deg, #cfa83c 0%, #aa7c11 100%);
        color: #ffffff;
      }

      .btn-secondary-action {
        background: rgba(207, 168, 60, 0.1);
        color: #cfa83c;
        border-color: rgba(207, 168, 60, 0.3);
      }
      .btn-secondary-action:hover {
        background: rgba(207, 168, 60, 0.2);
      }

      .text-gold { color: #cfa83c; }
    `,
  ],
})
export class ShareAchievementModalComponent {
  @Input() isOpen = false;
  @Input() score = 94;
  @Input() surahName = 'الملك';
  @Input() startAyah = 1;
  @Input() endAyah = 30;
  @Input() surahDisplayLabel?: string;
  @Input() isMultiSurah?: boolean = false;

  @Output() close = new EventEmitter<void>();

  copied = false;

  get currentDateFormatted(): string {
    const d = new Date();
    return d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  onClose(): void {
    this.close.emit();
  }

  onCopyLink(): void {
    const dummyUrl = window.location.href;
    navigator.clipboard?.writeText(dummyUrl).then(() => {
      this.copied = true;
      setTimeout(() => (this.copied = false), 3000);
    });
  }

  onNativeShare(): void {
    if (navigator.share) {
      navigator.share({
        title: 'إنجاز تلاوة القرآن في حافظين',
        text: `أتممت تلاوة سورة ${this.surahName} بدرجة دقة ${this.score}% في تطبيق حافظين!`,
        url: window.location.href,
      }).catch(() => {});
    } else {
      this.onCopyLink();
    }
  }

  toArabicNumerals(num: number): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(num).replace(/[0-9]/g, (w) => arabicDigits[parseInt(w, 10)]);
  }
}
