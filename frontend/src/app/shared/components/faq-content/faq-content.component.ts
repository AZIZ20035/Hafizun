import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

export interface FaqItem {
  id: number;
  question: string;
  answer: string;
}

@Component({
  selector: 'app-faq-content',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="space-y-6 sm:space-y-8 w-full">
      <!-- Search Box -->
      <div class="relative max-w-xl mx-auto w-full">
        <input 
          type="text" 
          [ngModel]="searchQuery()" 
          (ngModelChange)="searchQuery.set($event)"
          placeholder="ابحث عن سؤالك هنا..." 
          class="w-full bg-white dark:bg-[#121215] border border-gold-500/20 dark:border-gold-500/15 rounded-xl sm:rounded-2xl py-3.5 sm:py-4 pr-11 sm:pr-12 pl-4 text-charcoal dark:text-white shadow-sm focus:outline-none focus:ring-2 focus:ring-gold-500 focus:border-transparent transition-all placeholder:text-charcoal/40 dark:placeholder:text-white/30 font-semibold text-sm sm:text-base"
        />
        <svg class="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 text-gold-500 w-5 h-5 sm:w-[22px] sm:h-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
      </div>

      <!-- FAQ Accordion List -->
      <div class="space-y-3 sm:space-y-4">
        @if (filteredFaqs().length > 0) {
          @for (faq of filteredFaqs(); track faq.id) {
            <div class="bg-white/80 dark:bg-[#121215]/80 backdrop-blur-sm border border-gold-500/10 dark:border-gold-500/15 rounded-xl sm:rounded-2xl overflow-hidden transition-all duration-300 shadow-sm hover:shadow-md">
              <button 
                type="button" 
                class="w-full flex items-center justify-between p-4 sm:p-5 text-right focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 focus-visible:ring-inset"
                (click)="toggle(faq.id)"
                [attr.aria-expanded]="expandedId() === faq.id"
              >
                <span class="font-bold text-sm sm:text-lg text-kiswah dark:text-white/90 pl-3 leading-snug sm:leading-normal">{{ faq.question }}</span>
                <span class="flex-shrink-0 transition-transform duration-300 mr-2 sm:mr-4" [class.rotate-180]="expandedId() === faq.id">
                  <svg class="text-gold-500 w-5 h-5 sm:w-[22px] sm:h-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="6 9 12 15 18 9"></polyline>
                  </svg>
                </span>
              </button>
              
              <div 
                class="overflow-hidden transition-all duration-300 ease-in-out"
                [class.max-h-0]="expandedId() !== faq.id"
                [class.opacity-0]="expandedId() !== faq.id"
                [class.max-h-[500px]]="expandedId() === faq.id"
                [class.opacity-100]="expandedId() === faq.id"
              >
                <div class="p-4 pt-0 sm:p-5 sm:pt-0 text-xs sm:text-base text-charcoal/70 dark:text-white/70 font-semibold leading-relaxed sm:leading-loose border-t border-gold-500/5 dark:border-gold-500/10 mt-1 sm:mt-2">
                  {{ faq.answer }}
                </div>
              </div>
            </div>
          }
        } @else {
          <!-- Empty State -->
          <div class="text-center py-8 sm:py-12">
            <svg class="mx-auto mb-3 sm:mb-4 text-gold-500/50 w-10 h-10 sm:w-12 sm:h-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <h3 class="text-lg sm:text-xl font-bold text-kiswah dark:text-white mb-1 sm:mb-2">لا توجد نتائج</h3>
            <p class="text-sm sm:text-base text-charcoal/60 dark:text-white/50 font-semibold">
              لم نعثر على أسئلة تطابق بحثك عن "{{ searchQuery() }}".
            </p>
          </div>
        }
      </div>

      <!-- Bottom CTA -->
      <div class="mt-6 sm:mt-8 text-center bg-gold-500/5 dark:bg-gold-500/10 border border-gold-500/20 rounded-2xl sm:rounded-3xl p-6 sm:p-8">
        <h3 class="font-display text-xl sm:text-2xl font-bold text-kiswah dark:text-white mb-2 sm:mb-3">لم تجد إجابتك؟</h3>
        <p class="text-xs sm:text-sm text-charcoal/70 dark:text-white/70 font-semibold mb-5 sm:mb-6 leading-relaxed">فريقنا متواجد دائماً لمساعدتك والإجابة على كافة استفساراتك.</p>
        <a routerLink="/contact" class="inline-flex items-center gap-2 rounded-xl bg-kiswah px-5 sm:px-6 py-2.5 sm:py-3 font-bold text-gold-500 shadow-md hover:bg-charcoal transition-all text-sm sm:text-base">
          تواصل معنا
          <svg class="rtl-flip w-4 h-4 sm:w-[18px] sm:h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
          </svg>
        </a>
      </div>
    </div>
  `
})
export class FaqContentComponent {
  searchQuery = signal<string>('');
  expandedId = signal<number | null>(null);

  faqs = signal<FaqItem[]>([
    {
      id: 1,
      question: 'كيف تعمل تقنية تصحيح التلاوة بالذكاء الاصطناعي؟',
      answer: 'يقوم الذكاء الاصطناعي في حافظون بتحليل صوتك في الوقت الفعلي أثناء التلاوة ومقارنته بالنطق الصحيح للآيات. إذا كان هناك خطأ في التشكيل أو النطق، سيتم تنبيهك وتوجيهك لتصحيحه فوراً بفضل محركنا المتقدم الذي يعمل بزمن استجابة أقل من 500 ملي ثانية.'
    },
    {
      id: 2,
      question: 'هل تسجلون صوتي أثناء التلاوة؟ وكيف يتم التعامل مع خصوصيتي؟',
      answer: 'خصوصيتك هي أولويتنا المطلقة. لا يتم تسجيل أو حفظ صوتك افتراضياً؛ يتم معالجة الصوت في الوقت الفعلي فقط للتصحيح ثم يُتلف فوراً. يمكنك تفعيل ميزة حفظ الصوت للرجوع إليه لاحقاً من خلال إعدادات حسابك إذا رغبت في ذلك.'
    },
    {
      id: 3,
      question: 'هل يمكنني استخدام حافظون بدون وضع خطة حفظ مسبقة؟',
      answer: 'نعم بالتأكيد! يمكنك استخدام وضع "التلاوة الحرة" للتلاوة والتصحيح دون الالتزام بخطة معينة. لكننا ننصح بإنشاء خطة لتتمكن من تتبع تقدمك والاستفادة من نظام المراجعة المتباعدة.'
    },
    {
      id: 4,
      question: 'كيف يعمل نظام المراجعة المتباعدة (Spaced Repetition)؟',
      answer: 'يقوم النظام بجدولة الآيات التي حفظتها لمراجعتها في أوقات مدروسة علمياً لضمان رسوخها في ذاكرتك الطويلة. الآيات التي تخطئ فيها تظهر بشكل متكرر أكثر من الآيات التي تتقنها.'
    },
    {
      id: 5,
      question: 'هل يمكنني استخدام التطبيق بدون اتصال بالإنترنت؟',
      answer: 'حالياً، تتطلب ميزة التصحيح بالذكاء الاصطناعي اتصالاً بالإنترنت لمعالجة الصوت. لكن يمكنك الوصول إلى خطتك وإحصائياتك وقراءة المصحف بدون اتصال بالإنترنت.'
    },
    {
      id: 6,
      question: 'كيف يمكنني حذف بياناتي وحسابي من المنصة؟',
      answer: 'يمكنك حذف حسابك وكافة بياناتك المتعلقة به بشكل نهائي من خلال الذهاب إلى "الملف الشخصي" ثم "الإعدادات" واختيار "حذف الحساب".'
    }
  ]);

  filteredFaqs = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    if (!query) {
      return this.faqs();
    }
    return this.faqs().filter(faq => 
      faq.question.toLowerCase().includes(query) || 
      faq.answer.toLowerCase().includes(query)
    );
  });

  toggle(id: number) {
    if (this.expandedId() === id) {
      this.expandedId.set(null);
    } else {
      this.expandedId.set(id);
    }
  }
}
