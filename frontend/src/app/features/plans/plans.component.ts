import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { PlanService } from './services/plan.service';
import { PlanSummary, PlanStatus } from './models/plan.models';
import { formatArabicWeeks } from './utils/plan-estimate.util';

@Component({
  selector: 'app-plans',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './plans.component.html',
  styleUrl: './plans.component.css'
})
export class PlansComponent implements OnInit {
  private readonly planService = inject(PlanService);
  private readonly router = inject(Router);

  plans: PlanSummary[] = [];
  isLoading = true;
  error: string | null = null;

  ngOnInit(): void {
    this.loadPlans();
  }

  loadPlans(): void {
    this.isLoading = true;
    this.error = null;
    this.planService.getAllPlans().subscribe({
      next: (response) => {
        const isSuccess = response.isSuccess ?? response.success;
        if (isSuccess && response.data) {
          this.plans = response.data;
        } else {
          this.error = response.message || 'حدث خطأ أثناء تحميل الخطط.';
        }
        this.isLoading = false;
      },
      error: (err) => {
        console.error('Error fetching plans:', err);
        this.error = 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت وإعادة المحاولة.';
        this.isLoading = false;
      }
    });
  }

  getRemainingWeeksText(plan: PlanSummary): string {
    const weeks = this.calculateRemainingWeeks(plan);
    if (weeks === 0) {
      return 'لا توجد أسابيع متبقية';
    }
    return formatArabicWeeks(weeks);
  }

  calculateRemainingWeeks(plan: PlanSummary): number {
    const totalSessions = plan.memorizationSessionCount || 0;
    const completedSessions = plan.completedMemorizationSessionCount || 0;
    const sessionsPerWeek = plan.memorizationSessionDays ? plan.memorizationSessionDays.length : 0;
    
    const remainingSessions = Math.max(0, totalSessions - completedSessions);
    
    if (sessionsPerWeek > 0) {
      return Math.ceil(remainingSessions / sessionsPerWeek);
    }
    
    // Fallback for review-only plans (assume 3 sessions per week if none specified)
    if (plan.reviewTaskCount > 0) {
      const remainingReviews = Math.max(0, plan.reviewTaskCount - plan.completedReviewTaskCount);
      return Math.ceil(remainingReviews / 3);
    }
    
    return 0;
  }

  getMemorizationProgress(plan: PlanSummary): number {
    if (!plan.memorizationSessionCount) return 0;
    return Math.round((plan.completedMemorizationSessionCount / plan.memorizationSessionCount) * 100);
  }

  getReviewProgress(plan: PlanSummary): number {
    if (!plan.reviewTaskCount) return 0;
    return Math.round((plan.completedReviewTaskCount / plan.reviewTaskCount) * 100);
  }

  getNextSessionText(plan: PlanSummary): string {
    const status = plan.status as any;
    if (status === PlanStatus.Completed || status === 'Completed' || status === 2) {
      return 'خطة مكتملة';
    }
    if (status === PlanStatus.Cancelled || status === 'Cancelled' || status === 3) {
      return 'خطة ملغاة';
    }
    
    const sessionDays = plan.memorizationSessionDays;
    if (!sessionDays || sessionDays.length === 0) {
      return 'غير محدد';
    }

    const today = new Date().getDay(); // 0: Sunday, 1: Monday, etc.
    
    // Check if today is a session day
    if (sessionDays.includes(today)) {
      return 'اليوم';
    }
    
    // Check if tomorrow is a session day
    const tomorrow = (today + 1) % 7;
    if (sessionDays.includes(tomorrow)) {
      return 'غداً';
    }
    
    // Find the next day
    for (let i = 2; i < 7; i++) {
      const nextDay = (today + i) % 7;
      if (sessionDays.includes(nextDay)) {
        const dayNames: Record<number, string> = {
          0: 'الأحد',
          1: 'الإثنين',
          2: 'الثلاثاء',
          3: 'الأربعاء',
          4: 'الخميس',
          5: 'الجمعة',
          6: 'السبت'
        };
        return `يوم ${dayNames[nextDay]}`;
      }
    }
    
    return 'غير محدد';
  }

  getStatusLabel(status: any): string {
    if (status === PlanStatus.Active || status === 'Active' || status === 1) {
      return 'نشطة';
    }
    if (status === PlanStatus.Completed || status === 'Completed' || status === 2) {
      return 'مكتملة';
    }
    if (status === PlanStatus.Draft || status === 'Draft' || status === 0) {
      return 'مسودة';
    }
    if (status === PlanStatus.Cancelled || status === 'Cancelled' || status === 3) {
      return 'ملغاة';
    }
    return 'غير معروف';
  }

  getStatusClass(status: any): string {
    if (status === PlanStatus.Active || status === 'Active' || status === 1) {
      return 'status-active';
    }
    if (status === PlanStatus.Completed || status === 'Completed' || status === 2) {
      return 'status-completed';
    }
    if (status === PlanStatus.Draft || status === 'Draft' || status === 0) {
      return 'status-draft';
    }
    return 'status-cancelled';
  }

  onPlanClick(planId: string): void {
    console.log('Navigating to plan details for ID:', planId);
    this.router.navigate(['/app/plans', planId]);
  }
}
