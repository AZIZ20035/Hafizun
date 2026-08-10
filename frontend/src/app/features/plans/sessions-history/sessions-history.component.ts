import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ActivePlanService } from '@core/services/active-plan.service';

@Component({
  selector: 'app-sessions-history',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './sessions-history.component.html',
  styleUrl: './sessions-history.component.css'
})
export class SessionsHistoryComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly activePlanService = inject(ActivePlanService);

  planId = signal<string | null>(null);
  private routeSub?: Subscription;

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

  toArabicDigits(val: number | string): string {
    return String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }
}
