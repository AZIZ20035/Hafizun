import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AiCoachComment, WordAttentionItem } from '../../models/session-summary.models';

@Component({
  selector: 'app-ai-coach-notes',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="space-y-6 w-full">
      <!-- Section Header -->
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-gold/15 text-gold flex items-center justify-center border border-gold/30">
            <svg width="20" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 2a8 8 0 0 0-8 8c0 5.25 7 13 8 13s8-7.75 8-13a8 8 0 0 0-8-8z"/>
              <circle cx="12" cy="10" r="3"/>
            </svg>
          </div>
          <div>
            <h2 class="text-base sm:text-lg font-bold tracking-tight">ملاحظات المدرب الذكي</h2>
            <p class="text-xs opacity-70">توصيات مخصصة لتطوير مهارات التجويد والنطق</p>
          </div>
        </div>
        <span class="text-xs font-semibold px-2.5 py-1 rounded-full bg-gold/10 text-gold border border-gold/25">
          الذكاء الاصطناعي ✦
        </span>
      </div>

      <!-- Personalized AI Comments Cards Grid -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div
          *ngFor="let comment of comments"
          class="coach-card p-4 sm:p-5 rounded-2xl border backdrop-blur-md relative overflow-hidden transition-all duration-300"
          [ngClass]="{
            'border-emerald/30': comment.kind === 'praise',
            'border-gold/30': comment.kind === 'rule',
            'border-amber/30': comment.kind === 'improvement'
          }"
        >
          <div class="flex items-start gap-3">
            <div
              class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
              [ngClass]="{
                'bg-emerald-500/15 text-emerald-500': comment.kind === 'praise',
                'bg-gold/15 text-gold': comment.kind === 'rule',
                'bg-amber-500/15 text-amber-500': comment.kind === 'improvement'
              }"
            >
              <svg *ngIf="comment.kind === 'praise'" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/>
              </svg>
              <svg *ngIf="comment.kind === 'rule'" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>
              </svg>
              <svg *ngIf="comment.kind === 'improvement'" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
              </svg>
            </div>
            <div class="flex flex-col text-right">
              <span class="text-xs font-bold opacity-80 mb-0.5">{{ comment.title }}</span>
              <p class="text-xs sm:text-sm font-medium leading-relaxed opacity-95">
                {{ comment.text }}
              </p>
            </div>
          </div>
        </div>
      </div>

      <!-- Words Needing Attention Section -->
      <div *ngIf="attentionWords.length > 0" class="mt-6 space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold opacity-90">
            كلمات تحتاج انتباهاً للتجويد والنطق
          </h3>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div
            *ngFor="let item of attentionWords"
            class="word-attention-card p-3.5 rounded-2xl border text-right transition-all duration-300 flex flex-col justify-between gap-1.5"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-quran text-lg font-bold text-gold">
                {{ item.expectedWord }}
              </span>
              <span class="text-[10px] opacity-60 font-mono px-2 py-0.5 rounded-md bg-gold/10 border border-gold/20">
                آية {{ toArabicNumerals(item.ayahNumber) }}
              </span>
            </div>
            <span class="text-xs font-medium text-amber-600 dark:text-amber-400">
              {{ item.reason }}
            </span>
            <span *ngIf="item.spokenWord" class="text-[11px] opacity-60">
              المنطوق: "{{ item.spokenWord }}"
            </span>
          </div>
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

      .coach-card {
        background: var(--coach-card-bg, rgba(255, 255, 255, 0.7));
        backdrop-filter: blur(12px);
      }

      :host-context([data-theme="dark"]) .coach-card {
        background: rgba(26, 26, 26, 0.75);
      }

      :host-context([data-theme="light"]) .coach-card {
        background: rgba(250, 249, 245, 0.85);
      }

      .word-attention-card {
        background: var(--word-card-bg, rgba(255, 255, 255, 0.6));
        border-color: var(--word-card-border, rgba(207, 168, 60, 0.2));
        min-height: 52px;
      }

      .word-attention-card:hover {
        border-color: rgba(207, 168, 60, 0.45);
        background: rgba(207, 168, 60, 0.08);
      }

      :host-context([data-theme="dark"]) .word-attention-card {
        background: rgba(26, 26, 26, 0.7);
        border-color: rgba(207, 168, 60, 0.25);
      }

      :host-context([data-theme="light"]) .word-attention-card {
        background: rgba(250, 249, 245, 0.8);
        border-color: rgba(207, 168, 60, 0.3);
      }

      .text-gold { color: #cfa83c; }
    `,
  ],
})
export class AiCoachNotesComponent {
  @Input() comments: AiCoachComment[] = [
    {
      id: '1',
      kind: 'praise',
      title: 'إتقان سورة الملك',
      text: 'ممتاز في سلاسة التلاوة ورتم الصوت المتزن في الآيات الأولى من السورة.',
    },
    {
      id: '2',
      kind: 'improvement',
      title: 'مخرج حرف الضاد والتفخيم',
      text: 'انتبه لاستطالة حرف الضاد وعدم خلطه بالظاء في الكلمات المظللة أدناه.',
    },
    {
      id: '3',
      kind: 'rule',
      title: 'تنبيه تجويدي',
      text: 'حافظ على إعطاء الغنة حقها بمقدار حركتين عند النون والميم المشددتين.',
    },
  ];

  @Input() attentionWords: WordAttentionItem[] = [
    {
      wordIndex: 12,
      surahId: 67,
      ayahNumber: 3,
      expectedWord: 'تَفَاوُتٍ',
      spokenWord: 'تفاوتن',
      reason: 'عدم إظهار التنوين بالكسر بدقة',
    },
    {
      wordIndex: 28,
      surahId: 67,
      ayahNumber: 4,
      expectedWord: 'خَاسِئًا',
      spokenWord: 'خاسين',
      reason: 'انتبه لمخرج الهمزة المكسورة وتنوين الفتح',
    },
    {
      wordIndex: 45,
      surahId: 67,
      ayahNumber: 7,
      expectedWord: 'شَهِيقًا',
      spokenWord: 'شهيقن',
      reason: 'ترقيق الهاء وتفخيم القاف في مد العوض',
    },
  ];

  toArabicNumerals(num: number): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(num).replace(/[0-9]/g, (w) => arabicDigits[parseInt(w, 10)]);
  }
}
