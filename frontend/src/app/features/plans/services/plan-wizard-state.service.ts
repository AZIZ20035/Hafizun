import { Injectable, signal, computed, inject } from '@angular/core';
import { PlanWizardDraft, PlanGoal, MemorizedItem, QuranSelectionItem, CreatePlanRequest } from '../models/plan-wizard.models';
import { QuranMetadataService } from './quran-metadata.service';

const STORAGE_KEY = 'hafzein_plan_wizard_draft';

@Injectable({
  providedIn: 'root'
})
export class PlanWizardStateService {
  // Initial state
  private readonly initialDraft: PlanWizardDraft = {
    planName: '',
    goal: null,
    practiceDays: [],
    pagesPerSession: null,
    customPagesValue: null,
    previousMemorization: [],
    customGoalSelections: []
  };

  // Draft State Signal
  readonly draft = signal<PlanWizardDraft>(this.loadDraft());

  // Custom Goal Dialog/Overlay Open State
  readonly customGoalOverlayOpen = signal<boolean>(false);

  // Computed properties for step validation
  readonly isGoalValid = computed(() => {
    const d = this.draft();
    const isNameValid = d.planName && d.planName.trim().length > 0 && d.planName.length <= 200;
    return d.goal !== null && isNameValid;
  });

  readonly isRhythmValid = computed(() => {
    return this.draft().practiceDays.length > 0;
  });

  readonly isPaceValid = computed(() => {
    const d = this.draft();
    if (d.pagesPerSession === null) return false;
    if (d.pagesPerSession === 0) { // 'custom' selection represented by 0 or customPagesValue check
      const val = d.customPagesValue;
      return val !== null && val !== undefined && val > 0 && val <= 20;
    }
    return true;
  });

  // Days list in Arabic RTL
  readonly availableDays = [
    { value: 'Saturday', label: 'السبت' },
    { value: 'Sunday', label: 'الأحد' },
    { value: 'Monday', label: 'الإثنين' },
    { value: 'Tuesday', label: 'الثلاثاء' },
    { value: 'Wednesday', label: 'الأربعاء' },
    { value: 'Thursday', label: 'الخميس' },
    { value: 'Friday', label: 'الجمعة' }
  ];

  // Formatted string of selected practice days
  readonly formattedPracticeDays = computed(() => {
    const selectedDays = this.draft().practiceDays;
    if (!selectedDays || selectedDays.length === 0) return '';
    return selectedDays
      .map(dayVal => this.availableDays.find(d => d.value === dayVal)?.label)
      .filter(label => !!label)
      .join('، ');
  });

  // Dynamic lists from backend
  readonly juzList = signal<QuranSelectionItem[]>([]);
  readonly surahList = signal<QuranSelectionItem[]>([]);

  readonly metadataLoading = signal<boolean>(false);
  readonly metadataError = signal<boolean>(false);
  readonly metadataEmpty = signal<boolean>(false);

  private readonly quranMetadataService = inject(QuranMetadataService);

  constructor() {
    // Sync draft updates back to sessionStorage
    this.loadMetadata();
  }

  loadMetadata() {
    this.metadataLoading.set(true);
    this.metadataError.set(false);
    this.metadataEmpty.set(false);

    this.quranMetadataService.getQuranMetadata().subscribe({
      next: (data) => {
        if (!data || (!data.juzs?.length && !data.surahs?.length)) {
          this.metadataEmpty.set(true);
          this.juzList.set([]);
          this.surahList.set([]);
          this.metadataLoading.set(false);
          return;
        }

        // Map backend Juzs
        const mappedJuzs: QuranSelectionItem[] = (data.juzs || []).map(j => ({
          id: `juz-${j.juzNumber}`,
          type: 'juz' as const,
          number: j.juzNumber,
          name: j.juzNameAr || `الجزء ${j.juzNumber}`,
          subtitle: j.startPage && j.endPage ? `جزء كامل (ص ${j.startPage} - ${j.endPage})` : 'جزء كامل',
          fromPage: j.startPage,
          toPage: j.endPage
        }));

        // Map backend Surahs
        const mappedSurahs: QuranSelectionItem[] = (data.surahs || []).map(s => ({
          id: `surah-${s.id}`,
          type: 'surah' as const,
          number: s.id,
          name: s.nameArabic || s.nameSimple || s.name,
          subtitle: s.startPage && s.endPage ? `سورة كاملة (ص ${s.startPage} - ${s.endPage})` : 'سورة كاملة',
          fromPage: s.startPage,
          toPage: s.endPage
        }));

        this.juzList.set(mappedJuzs);
        this.surahList.set(mappedSurahs);
        this.metadataLoading.set(false);
      },
      error: (err) => {
        console.error('Error loading Quran metadata:', err);
        this.metadataError.set(true);
        this.metadataLoading.set(false);
      }
    });
  }

  retryLoadMetadata() {
    this.loadMetadata();
  }

  private loadDraft(): PlanWizardDraft {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        const saved = sessionStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          return {
            ...this.initialDraft,
            ...parsed,
            previousMemorization: parsed.previousMemorization || [],
            customGoalSelections: parsed.customGoalSelections || []
          };
        }
      } catch (e) {
        console.error('Error loading draft from sessionStorage:', e);
      }
    }
    return { ...this.initialDraft };
  }

  private saveDraft(newDraft: PlanWizardDraft) {
    this.draft.set(newDraft);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(newDraft));
      } catch (e) {
        console.error('Error saving draft to sessionStorage:', e);
      }
    }
  }

  updatePlanName(name: string) {
    const updated = { ...this.draft(), planName: name };
    this.saveDraft(updated);
  }

  updateGoal(goal: PlanGoal | null) {
    const updated = { ...this.draft(), goal };
    this.saveDraft(updated);
  }

  updatePracticeDays(days: string[]) {
    const updated = { ...this.draft(), practiceDays: days };
    this.saveDraft(updated);
  }

  updatePagesPerSession(pages: number | null, customPagesValue: number | null = null) {
    const updated = { ...this.draft(), pagesPerSession: pages, customPagesValue };
    this.saveDraft(updated);
  }

  togglePreviousMemorization(item: QuranSelectionItem) {
    const currentList = this.draft().previousMemorization;
    const exists = currentList.some((i) => i.id === item.id);
    let updatedList: QuranSelectionItem[];

    if (exists) {
      updatedList = currentList.filter((i) => i.id !== item.id);
    } else {
      updatedList = [...currentList, item];
    }

    const updated = { ...this.draft(), previousMemorization: updatedList };
    this.saveDraft(updated);
  }

  addPreviousMemorization(item: QuranSelectionItem): boolean {
    const currentList = this.draft().previousMemorization;
    const exists = currentList.some((i) => i.id === item.id);
    if (exists) return false;

    const updated = { ...this.draft(), previousMemorization: [...currentList, item] };
    this.saveDraft(updated);
    return true;
  }

  removePreviousMemorization(itemId: string) {
    const currentList = this.draft().previousMemorization;
    const updatedList = currentList.filter((i) => i.id !== itemId);
    const updated = { ...this.draft(), previousMemorization: updatedList };
    this.saveDraft(updated);
  }

  clearPreviousMemorization() {
    const updated = { ...this.draft(), previousMemorization: [] };
    this.saveDraft(updated);
  }

  toggleCustomGoalSelection(item: QuranSelectionItem) {
    const currentList = this.draft().customGoalSelections || [];
    const exists = currentList.some((i) => i.id === item.id);
    let updatedList: QuranSelectionItem[];

    if (exists) {
      updatedList = currentList.filter((i) => i.id !== item.id);
    } else {
      updatedList = [...currentList, item];
    }

    const updated = { ...this.draft(), customGoalSelections: updatedList };
    this.saveDraft(updated);
  }

  addCustomGoalSelection(item: QuranSelectionItem): boolean {
    const currentList = this.draft().customGoalSelections || [];
    const exists = currentList.some((i) => i.id === item.id);
    if (exists) return false;

    const updated = { ...this.draft(), customGoalSelections: [...currentList, item] };
    this.saveDraft(updated);
    return true;
  }

  removeCustomGoalSelection(itemId: string) {
    const currentList = this.draft().customGoalSelections || [];
    const updatedList = currentList.filter((i) => i.id !== itemId);
    const updated = { ...this.draft(), customGoalSelections: updatedList };
    this.saveDraft(updated);
  }

  clearCustomGoalSelections() {
    const updated = { ...this.draft(), customGoalSelections: [] };
    this.saveDraft(updated);
  }

  updateCustomGoalSelections(list: QuranSelectionItem[]) {
    const updated = { ...this.draft(), customGoalSelections: list };
    this.saveDraft(updated);
  }

  resetWizard() {
    this.customGoalOverlayOpen.set(false);
    this.draft.set({
      planName: '',
      goal: null,
      practiceDays: [],
      pagesPerSession: null,
      customPagesValue: null,
      previousMemorization: [],
      customGoalSelections: []
    });
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch (e) {
        console.error('Error clearing draft from sessionStorage:', e);
      }
    }
  }

  /** True when the user has entered any wizard progress worth discarding. */
  hasDraftProgress(): boolean {
    const d = this.draft();
    return !!(
      (d.planName && d.planName.trim().length > 0) ||
      d.goal !== null ||
      d.practiceDays.length > 0 ||
      d.pagesPerSession !== null ||
      d.customPagesValue !== null ||
      d.previousMemorization.length > 0 ||
      (d.customGoalSelections && d.customGoalSelections.length > 0)
    );
  }

  generatePlanRequest(): CreatePlanRequest {
    const finalDraft = this.draft();
    const dayMapping: Record<string, number> = {
      'Sunday': 0, 'Monday': 1, 'Tuesday': 2, 'Wednesday': 3,
      'Thursday': 4, 'Friday': 5, 'Saturday': 6
    };
    
    let pagesCount = finalDraft.pagesPerSession || 0;
    if (pagesCount === 0 && finalDraft.customPagesValue) {
      pagesCount = finalDraft.customPagesValue;
    }
    if (pagesCount <= 0) pagesCount = 1;

    const request: CreatePlanRequest = {
      planName: finalDraft.planName,
      memorizationSessionDays: finalDraft.practiceDays.map(d => dayMapping[d]).filter(d => d !== undefined),
      pagesCountPerSession: pagesCount,
      memorizationSurahIds: [],
      memorizationJuzNumbers: [],
      memorizationPageRanges: [],
      reviewSurahIds: [],
      reviewJuzNumbers: [],
      reviewPageRanges: []
    };

    if (finalDraft.goal !== 'complete-quran') {
      finalDraft.previousMemorization.forEach(item => {
        if (item.type === 'surah' && item.number) request.reviewSurahIds.push(item.number);
        else if (item.type === 'juz' && item.number) request.reviewJuzNumbers.push(item.number);
        else if (item.type === 'page-range' && item.fromPage && item.toPage) {
          request.reviewPageRanges.push({ fromPage: item.fromPage, toPage: item.toPage });
        }
      });
    }

    if (finalDraft.goal === 'complete-quran') {
      request.memorizationPageRanges = [{ fromPage: 1, toPage: 604 }];
    } else if (finalDraft.goal === 'juz-amma') {
      request.memorizationJuzNumbers = [30];
    } else if (finalDraft.goal === 'custom' && finalDraft.customGoalSelections) {
      finalDraft.customGoalSelections.forEach(item => {
        if (item.type === 'surah' && item.number) request.memorizationSurahIds.push(item.number);
        else if (item.type === 'juz' && item.number) request.memorizationJuzNumbers.push(item.number);
        else if (item.type === 'page-range' && item.fromPage && item.toPage) {
          request.memorizationPageRanges.push({ fromPage: item.fromPage, toPage: item.toPage });
        }
      });
    }

    return request;
  }
}

