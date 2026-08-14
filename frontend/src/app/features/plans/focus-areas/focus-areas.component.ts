import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ActivePlanService } from '@core/services/active-plan.service';

export interface FocusAreaItem {
  id: string;
  surahName: string;
  ayahRange: string;
  ayahSnippet: string;
  type: 'low_accuracy' | 'mutashabihat' | 'recent';
  typeLabel: string;
  accuracyPercentage: number;
  description: string;
  recommendation: string;
  priority: 'high' | 'medium' | 'low';
}

export type FocusFilterType = 'all' | 'low_accuracy' | 'mutashabihat' | 'recent';

@Component({
  selector: 'app-focus-areas',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './focus-areas.component.html',
  styleUrl: './focus-areas.component.css'
})
export class FocusAreasComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly activePlanService = inject(ActivePlanService);

  planId = signal<string | null>(null);
  selectedFilter = signal<FocusFilterType>('all');
  searchQuery = signal<string>('');

  // Sample structured focus areas (can be bound to API response)
  focusAreas = signal<FocusAreaItem[]>([
    {
      id: '1',
      surahName: 'سورة البقرة',
      ayahRange: 'الآيات ٢٣ - ٢٥',
      ayahSnippet: 'وَإِن كُنتُمْ فِي رَيْبٍ مِّمَّا نَزَّلْنَا عَلَىٰ عَبْدِنَا فَأْتُوا بِسُورَةٍ مِّن مِّثْلِهِ...',
      type: 'low_accuracy',
      typeLabel: 'دقة منخفضة',
      accuracyPercentage: 72,
      description: 'تكرر استبدال الكلمات والتردد في ضبط أواخر الآيات أثناء التلاوة السريعة.',
      recommendation: 'يُنصح بقراءة الآيات ٣ مرات بطيئة مع التظليل البصري ومتابعة التسجيل.',
      priority: 'high'
    },
    {
      id: '2',
      surahName: 'سورة آل عمران',
      ayahRange: 'الآيات ١٣٠ - ١٣٣',
      ayahSnippet: 'يَا أَيُّهَا الَّذِينَ آمَنُوا لا تَأْكُلُوا الرِّبَا أَضْعَافًا مُّضَاعَفَةً...',
      type: 'mutashabihat',
      typeLabel: 'متشابهات لفظية',
      accuracyPercentage: 78,
      description: 'تشابه مع آيات سورة النساء وسورة البقرة في أحكام النهي.',
      recommendation: 'استخدم بطاقات المقارنة بين الآيات المتشابهة لتثبيت الروابط.',
      priority: 'medium'
    },
    {
      id: '3',
      surahName: 'سورة النساء',
      ayahRange: 'الآيات ٥٨ - ٦٠',
      ayahSnippet: 'إِنَّ اللَّهَ يَأْمُرُكُمْ أَن تُؤَدُّوا الأَمَانَاتِ إِلَى أَهْلِهَا...',
      type: 'low_accuracy',
      typeLabel: 'دقة منخفضة',
      accuracyPercentage: 68,
      description: 'تعثر في الوقف والابتداء عند التلاوة بدون مصحف.',
      recommendation: 'إعادة تكرار الربع الأخير بالاستماع إلى قارئ مُتقن.',
      priority: 'high'
    },
    {
      id: '4',
      surahName: 'سورة المائدة',
      ayahRange: 'الآيات ١ - ٣',
      ayahSnippet: 'يَا أَيُّهَا الَّذِينَ آمَنُوا أَوْفُوا بِالْعُقُودِ أُحِلَّتْ لَكُم بَهِيمَةُ الأَنْعَامِ...',
      type: 'recent',
      typeLabel: 'حفظ حديث',
      accuracyPercentage: 84,
      description: 'حفظ حديث في الأسبوع الحالي يتطلب المراجعة اليومية لتثبيت الحفظ.',
      recommendation: 'ربط الآيات الجديدة بالصفحة السابقة لمنع النسيان.',
      priority: 'low'
    }
  ]);

  private routeSub?: Subscription;

  // Computed properties
  filteredItems = computed(() => {
    let list = [...this.focusAreas()];

    const filter = this.selectedFilter();
    if (filter !== 'all') {
      list = list.filter(item => item.type === filter);
    }

    const query = this.searchQuery().trim().toLowerCase();
    if (query) {
      list = list.filter(item =>
        item.surahName.toLowerCase().includes(query) ||
        item.ayahRange.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query)
      );
    }

    return list;
  });

  highPriorityCount = computed(() => {
    return this.focusAreas().filter(i => i.priority === 'high').length;
  });

  mutashabihatCount = computed(() => {
    return this.focusAreas().filter(i => i.type === 'mutashabihat').length;
  });

  averageFocusAccuracy = computed(() => {
    const list = this.focusAreas();
    if (list.length === 0) return 0;
    const total = list.reduce((acc, curr) => acc + curr.accuracyPercentage, 0);
    return Math.round(total / list.length);
  });

  ngOnInit(): void {
    this.routeSub = this.route.paramMap.subscribe(params => {
      let id = params.get('planId');
      if (!id) {
        id = this.activePlanService.currentPlanId();
      }
      this.planId.set(id);
    });
  }

  ngOnDestroy(): void {
    if (this.routeSub) {
      this.routeSub.unsubscribe();
    }
  }

  setFilter(filter: FocusFilterType): void {
    this.selectedFilter.set(filter);
  }

  onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.searchQuery.set(input?.value || '');
  }

  toArabicDigits(val: number | string): string {
    return String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }
}

