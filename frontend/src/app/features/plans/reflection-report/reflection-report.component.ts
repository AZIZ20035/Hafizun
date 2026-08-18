import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { PlanService } from '../services/plan.service';
import { ActivePlanService } from '@core/services/active-plan.service';
import { ThemeService } from '@core/services/theme.service';
import { ReflectionReportData, AccuracyPoint } from '../models/reflection-report.models';

@Component({
  selector: 'app-reflection-report',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './reflection-report.component.html',
  styleUrl: './reflection-report.component.css'
})
export class ReflectionReportComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly planService = inject(PlanService);
  private readonly activePlanService = inject(ActivePlanService);
  public readonly themeService = inject(ThemeService);

  planId = signal<string | null>(null);
  reportData = signal<ReflectionReportData | null>(null);
  isLoading = signal<boolean>(true);
  error = signal<string | null>(null);

  // Detect if we are on the /app/progress route
  readonly isFromProgress = computed(() => {
    return this.router.url.includes('/progress');
  });

  // Hover states for the separated SVG charts
  activeSessionHoverIndex = signal<number | null>(null);
  activeRevisionHoverIndex = signal<number | null>(null);
 
  private routeSub?: Subscription;
 
  // Chart configuration
  readonly svgWidth = 500;
  readonly svgHeight = 200;
  readonly chartMinY = 30;
  readonly chartMaxY = 160;
  readonly chartMinX = 50;
  readonly chartMaxX = 450;
 
  // Calculations for session chart baseline and range
  readonly sessionScale = computed(() => {
    const data = this.reportData();
    if (!data || !data.sessionAccuracies || !data.sessionAccuracies.length) return { baseline: 50, range: 50 };
 
    const accs = data.sessionAccuracies.map(p => p.accuracy);
    const minAcc = Math.min(...accs);
    const baseline = Math.max(0, Math.floor(minAcc / 10) * 10 - 10);
    const range = 100 - baseline;
 
    return { baseline, range };
  });

  // Calculations for revision chart baseline and range
  readonly revisionScale = computed(() => {
    const data = this.reportData();
    if (!data || !data.revisionAccuracies || !data.revisionAccuracies.length) return { baseline: 50, range: 50 };
 
    const accs = data.revisionAccuracies.map(p => p.accuracy);
    const minAcc = Math.min(...accs);
    const baseline = Math.max(0, Math.floor(minAcc / 10) * 10 - 10);
    const range = 100 - baseline;
 
    return { baseline, range };
  });
 
  // Calculate coordinates for session points in RTL flow (older on the right, newer on the left)
  readonly sessionPoints = computed(() => {
    const data = this.reportData();
    const { baseline, range } = this.sessionScale();
    if (!data || !data.sessionAccuracies || !data.sessionAccuracies.length) return [];
 
    const len = data.sessionAccuracies.length;
    const divider = len > 1 ? len - 1 : 1;
    return data.sessionAccuracies.map((pt, i) => {
      const x = this.chartMaxX - i * ((this.chartMaxX - this.chartMinX) / divider);
      const y = this.chartMaxY - ((pt.accuracy - baseline) / range) * (this.chartMaxY - this.chartMinY);
      return { x, y, accuracy: pt.accuracy, date: pt.date };
    });
  });

  // Calculate coordinates for revision points in RTL flow (older on the right, newer on the left)
  readonly revisionPoints = computed(() => {
    const data = this.reportData();
    const { baseline, range } = this.revisionScale();
    if (!data || !data.revisionAccuracies || !data.revisionAccuracies.length) return [];
 
    const len = data.revisionAccuracies.length;
    const divider = len > 1 ? len - 1 : 1;
    return data.revisionAccuracies.map((pt, i) => {
      const x = this.chartMaxX - i * ((this.chartMaxX - this.chartMinX) / divider);
      const y = this.chartMaxY - ((pt.accuracy - baseline) / range) * (this.chartMaxY - this.chartMinY);
      return { x, y, accuracy: pt.accuracy, date: pt.date };
    });
  });
 
  // Construct SVG paths
  readonly sessionLinePath = computed(() => {
    const points = this.sessionPoints();
    if (points.length === 0) return '';
    return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  });
 
  readonly sessionAreaPath = computed(() => {
    const points = this.sessionPoints();
    if (points.length === 0) return '';
    const pointsStr = points.map(p => `${p.x} ${p.y}`).join(' L ');
    const firstX = points[0].x;
    const lastX = points[points.length - 1].x;
    return `M ${firstX} ${this.chartMaxY} L ${pointsStr} L ${lastX} ${this.chartMaxY} Z`;
  });
 
  readonly revisionLinePath = computed(() => {
    const points = this.revisionPoints();
    if (points.length === 0) return '';
    return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  });
 
  readonly revisionAreaPath = computed(() => {
    const points = this.revisionPoints();
    if (points.length === 0) return '';
    const pointsStr = points.map(p => `${p.x} ${p.y}`).join(' L ');
    const firstX = points[0].x;
    const lastX = points[points.length - 1].x;
    return `M ${firstX} ${this.chartMaxY} L ${pointsStr} L ${lastX} ${this.chartMaxY} Z`;
  });

  readonly reportDateLabel = computed(() => {
    const data = this.reportData();
    const dateStr = data?.weeklyReport?.createdAt || data?.currentReport?.createdAt;
    if (dateStr) {
      try {
        const date = new Date(dateStr);
        return new Intl.DateTimeFormat('ar-EG', { month: 'long', year: 'numeric' }).format(date);
      } catch {
        // Fallback
      }
    }
    return new Intl.DateTimeFormat('ar-EG', { month: 'long', year: 'numeric' }).format(new Date());
  });

  // Dynamic parsed Focus Areas for Card
  readonly parsedFocusAreas = computed(() => {
    const data = this.reportData();
    const text = data?.weeklyReport?.focusAreas || data?.currentReport?.focusAreas;
    if (!text || !text.trim()) {
      return null;
    }
    
    let surah = 'مواضع المراجعة';
    if (text.includes('البقرة')) surah = 'سورة البقرة';
    else if (text.includes('آل عمران')) surah = 'سورة آل عمران';
    else if (text.includes('النساء')) surah = 'سورة النساء';
    else if (text.includes('المائدة')) surah = 'سورة المائدة';
    
    let details = '';
    const matchAyah = text.match(/(الآية|الآيات)\s+([\d\-]+|[\u0660-\u0669\-]+)/);
    if (matchAyah) {
      details = matchAyah[0];
    }

    return { surah, details, text };
  });

  // Dynamic improvements calculations for Comparison Section
  readonly comparisonMetrics = computed(() => {
    const data = this.reportData();
    if (!data || !data.currentReport || !data.previousReport) return null;

    const curSummary = data.currentReport.summary ?? '';
    const prevSummary = data.previousReport.summary ?? '';

    const curAccMatch = curSummary.match(/(\d+(?:\.\d+)?)%/g);
    const prevAccMatch = prevSummary.match(/(\d+(?:\.\d+)?)%/g);

    if (!curAccMatch || !prevAccMatch) return null;

    const curEndAcc = parseFloat(curAccMatch[curAccMatch.length - 1]);
    const prevEndAcc = parseFloat(prevAccMatch[prevAccMatch.length - 1]);
    const accuracyImprovement = +(curEndAcc - prevEndAcc).toFixed(1);

    return {
      current: {
        accuracy: curEndAcc
      },
      previous: {
        accuracy: prevEndAcc
      },
      diff: {
        accuracy: accuracyImprovement
      }
    };
  });

  ngOnInit(): void {
    this.routeSub = this.route.paramMap.subscribe(params => {
      let id = params.get('planId');
      if (!id) {
        // Fallback to active plan service
        id = this.activePlanService.currentPlanId();
      }
      this.planId.set(id);
      if (id) {
        this.loadReport(id);
      } else {
        this.error.set('لم يتم العثور على معرّف الخطة.');
        this.isLoading.set(false);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.routeSub) {
      this.routeSub.unsubscribe();
    }
  }

  loadReport(id: string): void {
    this.isLoading.set(true);
    this.error.set(null);

    this.planService.getReflectionReport(id).subscribe({
      next: (response) => {
        const isSuccess = response.isSuccess ?? response.success;
        if (isSuccess && response.data) {
          const normalizedData: ReflectionReportData = {
            ...response.data,
            // Normalize any list that the API may return as null
            sessionAccuracies: response.data.sessionAccuracies ?? [],
            revisionAccuracies: response.data.revisionAccuracies ?? [],
            // Keep currentReport/previousReport as-is; computed signals guard them
            currentReport: response.data.currentReport ?? null as any,
            previousReport: response.data.previousReport ?? null,
            weeklyReport: response.data.weeklyReport ?? null
          };
          this.reportData.set(normalizedData);
        } else {
          this.error.set(response.message || 'تعذر تحميل بيانات تقرير الإنجاز والمتابعة.');
        }
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('Error fetching reflection report:', err);
        this.error.set('حدث خطأ أثناء تحميل التقرير، يرجى التحقق من اتصال الإنترنت.');
        this.isLoading.set(false);
      }
    });
  }

  retryLoad(): void {
    const id = this.planId();
    if (id) {
      this.loadReport(id);
    }
  }

  // Formatting date helpers
  getArabicDayName(dateStr: string): string {
    try {
      const date = new Date(dateStr);
      return new Intl.DateTimeFormat('ar-SA', { weekday: 'short' }).format(date);
    } catch {
      return '';
    }
  }

  getArabicDateShort(dateStr: string): string {
    try {
      const date = new Date(dateStr);
      return new Intl.DateTimeFormat('ar-SA', { month: 'short', day: 'numeric' }).format(date);
    } catch {
      return '';
    }
  }

  toArabicDigits(val: number | string): string {
    return String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }

  getDateKey(dateStr: string): string {
    try {
      return new Date(dateStr).toISOString().split('T')[0];
    } catch {
      return dateStr.split('T')[0];
    }
  }

  getSessionTooltipDate(index: number): string {
    const points = this.sessionPoints();
    const pt = points[index];
    return pt ? this.getArabicDateShort(pt.date) : '';
  }

  getSessionTooltipTopPosition(index: number): number {
    const points = this.sessionPoints();
    const pt = points[index];
    return pt ? pt.y : this.chartMinY;
  }

  getRevisionTooltipDate(index: number): string {
    const points = this.revisionPoints();
    const pt = points[index];
    return pt ? this.getArabicDateShort(pt.date) : '';
  }

  getRevisionTooltipTopPosition(index: number): number {
    const points = this.revisionPoints();
    const pt = points[index];
    return pt ? pt.y : this.chartMinY;
  }

  onSessionHover(index: number | null): void {
    this.activeSessionHoverIndex.set(index);
  }

  onRevisionHover(index: number | null): void {
    this.activeRevisionHoverIndex.set(index);
  }
}
