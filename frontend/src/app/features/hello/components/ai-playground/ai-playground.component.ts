import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-ai-playground',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './ai-playground.component.html',
  styleUrl: './ai-playground.component.css'
})
export class AiPlaygroundComponent {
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
}
