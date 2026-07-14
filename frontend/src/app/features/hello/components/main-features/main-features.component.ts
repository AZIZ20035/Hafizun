import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-main-features',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './main-features.component.html',
  styleUrl: './main-features.component.css'
})
export class MainFeaturesComponent {
  // Active tab inside main features section (0 = AI Reciter, 1 = Spaced Revision, 2 = Noor Streak)
  activeTab = signal<number>(0);

  // Active bento tab switch
  switchTab(index: number) {
    this.activeTab.set(index);
  }
}
