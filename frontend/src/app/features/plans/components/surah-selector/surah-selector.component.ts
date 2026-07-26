import { Component, Input, Output, EventEmitter, signal, computed, ElementRef, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { QuranSelectionItem } from '../../models/plan-wizard.models';

@Component({
  selector: 'app-surah-selector',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './surah-selector.component.html',
  styleUrl: './surah-selector.component.css'
})
export class SurahSelectorComponent {
  private readonly elementRef = inject(ElementRef);

  @Input() surahList: QuranSelectionItem[] = [];
  @Input() selectedItems: QuranSelectionItem[] = [];
  @Output() onToggleSurah = new EventEmitter<QuranSelectionItem>();

  searchQuery = signal<string>('');
  suggestionsOpen = signal<boolean>(false);
  activeSuggestionIndex = signal<number>(-1);
  showAllSurahs = signal<boolean>(false);

  // Popular surahs for quick selection (Fatihah, Baqarah, Imran, Kahf, Yaseen, Rahman, Waqi'a, Mulk)
  get popularSurahs() {
    const popularIds = ['1', '2', '3', '18', '36', '55', '56', '67'];
    return this.surahList.filter(s => popularIds.includes(s.id));
  }


  // Normalizes Arabic characters for search comparison
  normalizeArabic(text: string): string {
    if (!text) return '';
    return text
      .trim()
      .replace(/[أإآا]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/[\u064B-\u065F]/g, '') // Remove diacritics
      .toLowerCase();
  }

  // Filter suggestions progressive matching (starts with then contains)
  filteredSurahs = computed(() => {
    const query = this.normalizeArabic(this.searchQuery());
    if (!query) return [];

    const startingWith = this.surahList.filter(s => 
      this.normalizeArabic(s.name).startsWith(query)
    );
    const containing = this.surahList.filter(s => {
      const normName = this.normalizeArabic(s.name);
      return normName.includes(query) && !normName.startsWith(query);
    });

    return [...startingWith, ...containing];
  });

  isItemSelected(surahId: string): boolean {
    return this.selectedItems.some(i => i.id === surahId);
  }

  onSearchInput(event: Event) {
    const val = (event.target as HTMLInputElement).value;
    this.searchQuery.set(val);
    this.activeSuggestionIndex.set(-1);
    this.suggestionsOpen.set(val.length > 0);
  }

  onSearchFocus() {
    if (this.searchQuery().length > 0) {
      this.suggestionsOpen.set(true);
    }
  }

  closeSuggestions() {
    this.suggestionsOpen.set(false);
    this.activeSuggestionIndex.set(-1);
  }

  selectSurah(surah: QuranSelectionItem) {
    // 1. If the item is not already selected, toggle/add it.
    // If it is already selected, we keep it selected.
    if (!this.isItemSelected(surah.id)) {
      this.onToggleSurah.emit(surah);
    }

    // 2. Smoothly scroll to the card position in the list
    setTimeout(() => {
      const cardEl = document.getElementById('surah-card-' + surah.id);
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        
        // Add a visual highlight pulse
        cardEl.classList.add('highlight-pulse');
        setTimeout(() => {
          cardEl.classList.remove('highlight-pulse');
        }, 1200);
      }
    }, 100);

    // 3. Clear search input and close suggestions
    this.searchQuery.set('');
    const inputEl = this.elementRef.nativeElement.querySelector('#surah-search-input') as HTMLInputElement;
    if (inputEl) {
      inputEl.value = '';
    }
    this.closeSuggestions();
  }

  // Handle document click outside to close the dropdown
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (!this.elementRef.nativeElement.contains(event.target)) {
      this.closeSuggestions();
    }
  }

  // Keyboard navigation inside search combobox
  onKeyDown(event: KeyboardEvent) {
    if (!this.suggestionsOpen()) return;

    const list = this.filteredSurahs();
    if (list.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = (this.activeSuggestionIndex() + 1) % list.length;
      this.activeSuggestionIndex.set(nextIndex);
      this.scrollActiveSuggestionIntoView();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIndex = (this.activeSuggestionIndex() - 1 + list.length) % list.length;
      this.activeSuggestionIndex.set(prevIndex);
      this.scrollActiveSuggestionIntoView();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const idx = this.activeSuggestionIndex();
      if (idx >= 0 && idx < list.length) {
        this.selectSurah(list[idx]);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.closeSuggestions();
    }
  }

  private scrollActiveSuggestionIntoView() {
    setTimeout(() => {
      const activeEl = this.elementRef.nativeElement.querySelector('.suggestion-item.active-hover');
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'auto', block: 'nearest' });
      }
    }, 50);
  }
}
