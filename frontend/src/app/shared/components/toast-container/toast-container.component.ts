import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { ToastService } from '@core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './toast-container.component.html',
  styleUrl: './toast-container.component.css',
})
export class ToastContainerComponent {
  readonly toastService = inject(ToastService);
  private readonly router = inject(Router);

  dismiss(id: number): void {
    this.toastService.dismiss(id);
  }

  onAction(toastId: number, route?: string[], queryParams?: Record<string, string>): void {
    this.toastService.dismiss(toastId);
    if (route?.length) {
      this.router.navigate(route, { queryParams });
    }
  }
}
