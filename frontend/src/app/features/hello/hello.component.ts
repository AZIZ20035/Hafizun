import { Component, AfterViewInit, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { isAxiosError } from 'axios';
import { finalize } from 'rxjs';
import { gsap } from '@core/animations/gsap.utils';
import { AxiosService } from '@core/axios/axios.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiResponse } from '@shared/models/api-response.model';

interface HealthCheckPayload {
  status?: string | boolean;
  message?: string;
  [key: string]: unknown;
}

@Component({
  selector: 'app-hello',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './hello.component.html',
  styleUrl: './hello.component.css',
})
export class HelloComponent implements OnInit, AfterViewInit {
  private readonly axios = inject(AxiosService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly healthCheckEndpoint = 'http://localhost:5001/api/checkhealth';

  @ViewChild('hero') heroRef!: ElementRef;
  @ViewChild('title') titleRef!: ElementRef;
  @ViewChild('subtitle') subtitleRef!: ElementRef;
  @ViewChild('ctaBtn') ctaBtnRef!: ElementRef;
  @ViewChild('featuresRow') featuresRowRef!: ElementRef;
  healthStatus: string | null = null;
  isHealthLoading = false;
  healthError: string | null = null;

  ngOnInit(): void {
    this.fetchHealthStatus();
  }

  ngAfterViewInit(): void {
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    tl.from(this.titleRef.nativeElement, { y: -40, opacity: 0, duration: 0.8 })
      .from(this.subtitleRef.nativeElement, { y: 20, opacity: 0, duration: 0.6 }, '-=0.4')
      .from(this.ctaBtnRef.nativeElement, { scale: 0.8, opacity: 0, duration: 0.5 }, '-=0.3')
      .from('.feature-card', { y: 40, opacity: 0, duration: 0.5, stagger: 0.15 }, '-=0.2');
  }

  fetchHealthStatus(): void {
    this.isHealthLoading = true;
    this.healthError = null;

    this.axios
      .get<ApiResponse<HealthCheckPayload>>(this.healthCheckEndpoint)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.isHealthLoading = false;
        })
      )
      .subscribe({
        next: (response) => {
          this.healthStatus = this.extractHealthStatus(response);
        },
        error: (error: unknown) => {
          this.healthStatus = null;
          this.healthError = this.getHealthErrorMessage(error);
        },
      });
  }

  private extractHealthStatus(response: ApiResponse<HealthCheckPayload>): string {
    const payload = response.data;

    if (typeof payload?.status === 'string' && payload.status.trim()) {
      return payload.status.trim();
    }

    if (typeof payload?.status === 'boolean') {
      return payload.status ? 'Healthy' : 'Unhealthy';
    }

    if (typeof payload?.message === 'string' && payload.message.trim()) {
      return payload.message.trim();
    }

    if (typeof response.message === 'string' && response.message.trim()) {
      return response.message.trim();
    }

    if (typeof response.success === 'boolean') {
      return response.success ? 'Healthy' : 'Unhealthy';
    }

    return 'Health check completed';
  }

  private getHealthErrorMessage(error: unknown): string {
    const defaultMessage = 'Unable to reach the health endpoint right now. Please try again later.';

    if (isAxiosError(error)) {
      const responseMessage = error.response?.data;
      const statusCode = error.response?.status;

      if (typeof responseMessage === 'string' && responseMessage.trim()) {
        return responseMessage.trim();
      }

      if (responseMessage && typeof responseMessage === 'object' && 'message' in responseMessage) {
        const message = responseMessage.message;
        if (typeof message === 'string' && message.trim()) {
          return message.trim();
        }
      }

      if (typeof statusCode === 'number') {
        return `Health check failed with status ${statusCode}.`;
      }
    }

    if (error instanceof Error && error.message.trim()) {
      return error.message;
    }

    return defaultMessage;
  }

  get healthIndicatorColorClass(): string {
    if (this.isHealthLoading) {
      return 'bg-warning';
    }

    return this.healthError ? 'bg-error' : 'bg-success';
  }

  get healthIndicatorMessage(): string {
    if (this.isHealthLoading) {
      return 'Checking server health...';
    }

    if (this.healthError) {
      return this.healthError;
    }

    return this.healthStatus ? `Server is healthy: ${this.healthStatus}` : 'Server is healthy';
  }
}
