import { Component, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-main-features',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './main-features.component.html',
  styleUrl: './main-features.component.css'
})
export class MainFeaturesComponent implements OnDestroy {
  // Active tab inside main features section (0 = AI Reciter, 1 = Daily Plan, 2 = Spaced Revision)
  activeTab = signal<number>(0);

  // 1. AI Recitation Simulator State
  isListening = false;
  currentWordIndex = -1;
  private listeningInterval: any = null;
  listeningWords = ['الْحَمْدُ', 'لِلَّهِ', 'الَّذِي', 'أَنزَلَ', 'عَلَى', 'عَبْدِهِ', 'الْكِتَابَ'];

  // 2. Personalized Plan Simulator State
  planItems = [
    { id: 1, type: 'حفظ جديد', target: 'سورة البروج (١-١٠)', completed: false },
    { id: 2, type: 'تثبيت ومراجعة', target: 'سورة النبأ (١-٢٠)', completed: false },
    { id: 3, type: 'ورد اليوم', target: 'جزء عم كامل', completed: false }
  ];

  // 3. Spaced Revision Simulator State
  daysSinceLastReview = 3;

  switchTab(index: number) {
    this.activeTab.set(index);
    this.resetSimulations();
  }

  // AI Recitation Simulation Methods
  toggleListening() {
    if (this.isListening) {
      this.stopListeningSimulation();
    } else {
      this.startListeningSimulation();
    }
  }

  private startListeningSimulation() {
    this.isListening = true;
    this.currentWordIndex = -1;
    if (this.listeningInterval) {
      clearInterval(this.listeningInterval);
    }

    this.listeningInterval = setInterval(() => {
      if (this.currentWordIndex < this.listeningWords.length - 1) {
        this.currentWordIndex++;
      } else {
        this.stopListeningSimulation();
      }
    }, 850);
  }

  private stopListeningSimulation() {
    this.isListening = false;
    if (this.listeningInterval) {
      clearInterval(this.listeningInterval);
      this.listeningInterval = null;
    }
  }

  // Daily Plan Methods
  togglePlanItem(id: number) {
    const item = this.planItems.find(p => p.id === id);
    if (item) {
      item.completed = !item.completed;
    }
  }

  get planProgress(): number {
    const completedCount = this.planItems.filter(p => p.completed).length;
    return Math.round((completedCount / this.planItems.length) * 100);
  }

  // Spaced Revision Methods
  onDaysSliderChange(event: Event) {
    const input = event.target as HTMLInputElement;
    this.daysSinceLastReview = parseInt(input.value, 10);
  }

  // Helper values for spaced revision visual feedback
  get revisionHealth(): number {
    // 100% at 1 day, decays down to 20% at 30 days
    return Math.max(20, Math.round(100 - (this.daysSinceLastReview - 1) * (80 / 29)));
  }

  get revisionStatusText(): string {
    const health = this.revisionHealth;
    if (health >= 85) return 'ممتاز (ثبات تام)';
    if (health >= 60) return 'بحاجة لتثبيت قريب';
    return 'خطر النسيان (تكرار معجل)';
  }

  get revisionStatusClass(): string {
    const health = this.revisionHealth;
    if (health >= 85) return 'text-success bg-success/10 border-success/20';
    if (health >= 60) return 'text-warning bg-warning/10 border-warning/20';
    return 'text-error bg-error/10 border-error/20';
  }

  private resetSimulations() {
    this.stopListeningSimulation();
    this.currentWordIndex = -1;
  }

  ngOnDestroy() {
    this.stopListeningSimulation();
  }
}
