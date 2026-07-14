import { Component, AfterViewInit, DestroyRef, ElementRef, OnInit, ViewChild, inject, signal, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { isAxiosError } from 'axios';
import { finalize } from 'rxjs';
import { gsap } from '@core/animations/gsap.utils';
import { AxiosService } from '@core/axios/axios.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiResponse } from '@shared/models/api-response.model';

import { HeaderComponent } from '../../core/layout/header/header.component';

interface HealthCheckPayload {
  status?: string | boolean;
  message?: string;
  [key: string]: unknown;
}

interface MapGridItem {
  label: string;
  state: 'mastered' | 'review' | 'unseen';
}

interface MapData {
  title: string;
  verses: string;
  mastery: string;
  review: string;
  grid: MapGridItem[];
}

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [CommonModule, RouterLink, HeaderComponent],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css',
})
export class LandingComponent implements OnInit, AfterViewInit {
  private readonly axios = inject(AxiosService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly healthCheckEndpoint = 'http://localhost:5001/api/checkhealth';

  @ViewChild('hero') heroRef!: ElementRef;
  @ViewChild('title') titleRef!: ElementRef;
  @ViewChild('subtitle') subtitleRef!: ElementRef;
  @ViewChild('ctaBtn') ctaBtnRef!: ElementRef;
  
  healthStatus: string | null = null;
  isHealthLoading = false;
  healthError: string | null = null;

  // Active step inside horizontal scroll flow (0 to 3)
  activeStep = signal<number>(0);

  // Scroll track transform style
  trackTransform = signal<string>('translateX(0px)');

  @HostListener('window:scroll', [])
  onWindowScroll() {
    if (typeof window === 'undefined') return;
    const section = document.getElementById('practice-flow');
    const track = document.getElementById('hscroll-track');
    if (!section || !track) return;

    const rect = section.getBoundingClientRect();
    const scrollRange = section.offsetHeight - window.innerHeight;
    if (scrollRange <= 0) return;

    const ratio = Math.max(0, Math.min(1, -rect.top / scrollRange));
    const panelCount = 4;
    const maxTravel = (panelCount - 1) * window.innerWidth;

    this.trackTransform.set(`translateX(${-ratio * maxTravel}px)`);

    const activeIndex = Math.min(panelCount - 1, Math.floor(ratio * panelCount));
    this.activeStep.set(activeIndex);
  }

  scrollToPanel(index: number) {
    const section = document.getElementById('practice-flow');
    if (!section) return;
    const scrollRange = section.offsetHeight - window.innerHeight;
    const targetScroll = section.offsetTop + (scrollRange * index / 3);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: targetScroll, behavior: 'smooth' });
    }
  }

  // Active tab inside main features section (0 = AI Reciter, 1 = Spaced Revision, 2 = Noor Streak)
  activeTab = signal<number>(0);

  // Active progress map part ('j30', 'j29', 'j1')
  activeMap = signal<string>('j30');

  // Interactive AI Recitation simulation states
  recitationStatus = signal<string>('جاهز لبدء التجربة');
  recitationScore = signal<string>('-');
  isRecitationRunning = signal<boolean>(false);
  isRecitationDone = signal<boolean>(false);
  tajweedPopoverVisible = signal<boolean>(false);
  waveHeights = signal<number[]>([8, 8, 8, 8, 8, 8]);

  // Word CSS classes for recitation highlights
  wordClasses = signal<{ [key: string]: string }>({
    'w-1': '',
    'w-2': '',
    'w-3': '',
    'w-4': ''
  });

  private waveInterval: any = null;
  private timeouts: any[] = [];

  // Mock progress map datasets
  progressData: { [key: string]: MapData } = {
    j30: {
      title: 'خريطة حفظ جزء عمّ (الجزء ٣٠)',
      verses: '٥٦٤',
      mastery: '٩٤٪',
      review: '٣',
      grid: [
        { label: 'الناس', state: 'mastered' },
        { label: 'الفلق', state: 'mastered' },
        { label: 'الإخلاص', state: 'mastered' },
        { label: 'المسد', state: 'mastered' },
        { label: 'النصر', state: 'mastered' },
        { label: 'الكافرون', state: 'review' },
        { label: 'الكوثر', state: 'mastered' },
        { label: 'الماعون', state: 'mastered' },
        { label: 'قريش', state: 'mastered' },
        { label: 'الفيل', state: 'mastered' },
        { label: 'الهمزة', state: 'mastered' },
        { label: 'العصر', state: 'mastered' },
        { label: 'التكاثر', state: 'review' },
        { label: 'القارعة', state: 'mastered' },
        { label: 'العاديات', state: 'mastered' },
        { label: 'الزلزلة', state: 'mastered' },
        { label: 'البينة', state: 'review' },
        { label: 'القدر', state: 'mastered' }
      ]
    },
    j29: {
      title: 'خريطة حفظ جزء تبارك (الجزء ٢٩)',
      verses: '٤٣١',
      mastery: '٨٢٪',
      review: '٥',
      grid: [
        { label: 'المرسلات', state: 'review' },
        { label: 'الانسان', state: 'review' },
        { label: 'القيامة', state: 'mastered' },
        { label: 'المدثر', state: 'unseen' },
        { label: 'المزمل', state: 'mastered' },
        { label: 'الجن', state: 'unseen' },
        { label: 'نوح', state: 'mastered' },
        { label: 'المعارج', state: 'unseen' },
        { label: 'الحاقة', state: 'mastered' },
        { label: 'القلم', state: 'review' },
        { label: 'الملك', state: 'mastered' }
      ]
    },
    j1: {
      title: 'خريطة حفظ جزء ألم (الجزء ١)',
      verses: '١٤٨',
      mastery: '٤٥٪',
      review: '٢',
      grid: [
        { label: 'الفاتحة', state: 'mastered' },
        { label: 'البقرة ١-١٠', state: 'mastered' },
        { label: 'البقرة ١١-٢٠', state: 'mastered' },
        { label: 'البقرة ٢١-٣٠', state: 'mastered' },
        { label: 'البقرة ٣١-٤٠', state: 'review' },
        { label: 'البقرة ٤١-٥٠', state: 'review' },
        { label: 'البقرة ٥١-٧٠', state: 'unseen' },
        { label: 'البقرة ٧١-٩٠', state: 'unseen' },
        { label: 'البقرة ٩١+', state: 'unseen' }
      ]
    }
  };

  ngOnInit(): void {
    this.fetchHealthStatus();
  }

  ngAfterViewInit(): void {
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    if (this.titleRef && this.titleRef.nativeElement) {
      tl.from(this.titleRef.nativeElement, { y: -40, opacity: 0, duration: 0.8 });
    }
    if (this.subtitleRef && this.subtitleRef.nativeElement) {
      tl.from(this.subtitleRef.nativeElement, { y: 20, opacity: 0, duration: 0.6 }, '-=0.4');
    }
    if (this.ctaBtnRef && this.ctaBtnRef.nativeElement) {
      tl.from(this.ctaBtnRef.nativeElement, { scale: 0.8, opacity: 0, duration: 0.5 }, '-=0.3');
    }
  }

  // Active bento tab switch
  switchTab(index: number) {
    this.activeTab.set(index);
  }

  // Progress map dataset switcher
  changeProgressMap(part: string) {
    this.activeMap.set(part);
  }

  get currentMapData(): MapData {
    return this.progressData[this.activeMap()];
  }

  // Start AI Recitation Simulation
  startRecitationDemo() {
    this.isRecitationRunning.set(true);
    this.isRecitationDone.set(false);
    this.tajweedPopoverVisible.set(false);
    this.recitationStatus.set('جاري تلاوة الصوت ومحاكاة التحليل...');

    // Wave audio fluctuations
    this.waveInterval = setInterval(() => {
      const heights = Array.from({ length: 6 }, () => Math.floor(Math.random() * 28) + 6);
      this.waveHeights.set(heights);
    }, 150);

    // Word 1: أَلَمْ
    this.timeouts.push(setTimeout(() => {
      this.wordClasses.update(w => ({ ...w, 'w-1': 'text-green-400 border-b-2 border-green-400 font-bold scale-105' }));
      this.recitationScore.set('٩٨٪');
    }, 1000));

    // Word 2: نَشْرَحْ
    this.timeouts.push(setTimeout(() => {
      this.wordClasses.update(w => ({ ...w, 'w-2': 'text-green-400 border-b-2 border-green-400 font-bold scale-105' }));
      this.recitationScore.set('٩٧٪');
    }, 2200));

    // Word 3: لَكَ
    this.timeouts.push(setTimeout(() => {
      this.wordClasses.update(w => ({ ...w, 'w-3': 'text-green-400 border-b-2 border-green-400 font-bold scale-105' }));
      this.recitationScore.set('٩٨٪');
    }, 3400));

    // Word 4: صَدْرَكَ (Tajweed Alert Trigger)
    this.timeouts.push(setTimeout(() => {
      this.wordClasses.update(w => ({ ...w, 'w-4': 'text-gold border-b-2 border-gold font-bold scale-105' }));
      this.recitationScore.set('٩٥٪');
      this.tajweedPopoverVisible.set(true);

      clearInterval(this.waveInterval);
      this.waveHeights.set([8, 8, 8, 8, 8, 8]);
      this.recitationStatus.set('اكتملت التلاوة مع التنبيه');
      this.isRecitationDone.set(true);
    }, 4600));
  }

  // Reset AI Recitation Simulation
  resetRecitationDemo() {
    this.timeouts.forEach(t => clearTimeout(t));
    this.timeouts = [];
    clearInterval(this.waveInterval);

    this.isRecitationRunning.set(false);
    this.isRecitationDone.set(false);
    this.tajweedPopoverVisible.set(false);
    this.recitationStatus.set('جاهز لبدء التجربة');
    this.recitationScore.set('-');
    this.waveHeights.set([8, 8, 8, 8, 8, 8]);

    this.wordClasses.set({
      'w-1': '',
      'w-2': '',
      'w-3': '',
      'w-4': ''
    });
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
