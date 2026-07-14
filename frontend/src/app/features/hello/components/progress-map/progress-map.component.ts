import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface MapGridItem {
  label: string;
  state: 'mastered' | 'review' | 'unseen';
}

export interface MapData {
  title: string;
  verses: string;
  mastery: string;
  review: string;
  grid: MapGridItem[];
}

@Component({
  selector: 'app-progress-map',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './progress-map.component.html',
  styleUrl: './progress-map.component.css'
})
export class ProgressMapComponent {
  // Active progress map part ('j30', 'j29', 'j1')
  activeMap = signal<string>('j30');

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

  // Progress map dataset switcher
  changeProgressMap(part: string) {
    this.activeMap.set(part);
  }

  get currentMapData(): MapData {
    return this.progressData[this.activeMap()];
  }
}
