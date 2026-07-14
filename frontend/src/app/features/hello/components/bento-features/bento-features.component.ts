import { Component, OnInit, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-bento-features',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './bento-features.component.html',
  styleUrl: './bento-features.component.css'
})
export class BentoFeaturesComponent implements OnInit, OnDestroy {
  activeTab = signal<number>(0);
  private autoPlayInterval: any;

  features = [
    {
      title: 'تصحيح تلاوة لحظي',
      description: 'ذكاء اصطناعي يستمع لتلاوتك ويكتشف الأخطاء مباشرة وكأن معك معلم خاص لتصحيح النطق بدقة.',
      image: 'images/new_step1.png'
    },
    {
      title: 'خصوصية صوتية 100%',
      description: 'تتم المعالجة على جهازك بالكامل. صوتك لا يُرفع للإنترنت أبداً مما يضمن لك أماناً وخصوصية مطلقة.',
      image: 'images/step2_v3.png'
    },
    {
      title: 'نظام تحفيز مستمر',
      description: 'حافظ على سلسلة أيامك وارفع مستوى النور من خلال التزامك اليومي بورد الحفظ والمراجعة.',
      image: 'images/step3_v3.png'
    },
    {
      title: 'تحليلات تقدم دقيقة',
      description: 'تتبع تقدمك في كل سورة وتعرف على معدل حفظك عبر رسوم بيانية واضحة لتسهيل المتابعة.',
      image: 'images/new_step4.png'
    }
  ];

  ngOnInit() {
    this.startAutoPlay();
  }

  ngOnDestroy() {
    this.stopAutoPlay();
  }

  setActiveTab(index: number) {
    this.activeTab.set(index);
    // Reset timer when user manually interacts
    this.stopAutoPlay();
    this.startAutoPlay();
  }

  private startAutoPlay() {
    if (typeof window !== 'undefined') {
      this.autoPlayInterval = setInterval(() => {
        this.activeTab.update(val => (val + 1) % this.features.length);
      }, 5000); // Change tab every 5 seconds
    }
  }

  private stopAutoPlay() {
    if (this.autoPlayInterval) {
      clearInterval(this.autoPlayInterval);
    }
  }
}
