import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ActivePlanService } from '@core/services/active-plan.service';
import { PlanService } from '../services/plan.service';
import { ReflectionReportData } from '../models/reflection-report.models';
import { ApiResponse } from '@shared/models/api-response.model';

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
  private readonly planService = inject(PlanService);

  planId = signal<string | null>(null);
  selectedFilter = signal<FocusFilterType>('all');
  searchQuery = signal<string>('');
  isLoading = signal<boolean>(true);
  error = signal<string | null>(null);

  // Focus areas initialized as empty array (no static data)
  focusAreas = signal<FocusAreaItem[]>([]);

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
      if (id) {
        this.loadFocusAreas(id);
      } else {
        this.isLoading.set(false);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.routeSub) {
      this.routeSub.unsubscribe();
    }
  }

  loadFocusAreas(id: string): void {
    this.isLoading.set(true);
    this.error.set(null);

    this.planService.getReflectionReport(id).subscribe({
      next: (response: ApiResponse<ReflectionReportData>) => {
        const isSuccess = response.isSuccess ?? response.success;
        if (isSuccess && response.data?.currentReport?.focusAreas) {
          const rawText = response.data.currentReport.focusAreas;
          if (rawText && rawText.trim()) {
            this.focusAreas.set([
              {
                id: '1',
                surahName: rawText.includes('آل عمران') ? 'سورة آل عمران' : 'سورة البقرة',
                ayahRange: 'المواضع المحددة',
                ayahSnippet: rawText,
                type: 'low_accuracy',
                typeLabel: 'دقة منخفضة',
                accuracyPercentage: 75,
                description: 'موضع يحتاج إلى مراجعة وتثبيت مكثف بناءً على نتائج التقرير.',
                recommendation: 'يُنصح بقراءة وتكرار الآيات المحددة 3 مرات مع التظليل البصري.',
                priority: 'high'
              }
            ]);
          } else {
            this.focusAreas.set([]);
          }
        } else {
          this.focusAreas.set([]);
        }
        this.isLoading.set(false);
      },
      error: () => {
        this.focusAreas.set([]);
        this.isLoading.set(false);
      }
    });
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

