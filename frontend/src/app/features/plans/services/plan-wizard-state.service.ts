import { Injectable, signal, computed } from '@angular/core';
import { PlanWizardDraft, PlanGoal, MemorizedItem, QuranSelectionItem } from '../models/plan-wizard.models';

const STORAGE_KEY = 'hafzein_plan_wizard_draft';

@Injectable({
  providedIn: 'root'
})
export class PlanWizardStateService {
  // Initial state
  private readonly initialDraft: PlanWizardDraft = {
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
    return this.draft().goal !== null;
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

  // Mock Juz data
  readonly juzList = Array.from({ length: 30 }, (_, i) => {
    const num = i + 1;
    return {
      id: `juz-${num}`,
      type: 'juz' as const,
      number: num,
      name: `الجزء ${num}`,
      subtitle: 'جزء كامل'
    };
  });

  // Static list of all 114 Quran surahs in correct Quran order
  readonly surahList = [
    { id: 'surah-1', type: 'surah' as const, number: 1, name: 'الفاتحة', subtitle: 'سورة كاملة' },
    { id: 'surah-2', type: 'surah' as const, number: 2, name: 'البقرة', subtitle: 'سورة كاملة' },
    { id: 'surah-3', type: 'surah' as const, number: 3, name: 'آل عمران', subtitle: 'سورة كاملة' },
    { id: 'surah-4', type: 'surah' as const, number: 4, name: 'النساء', subtitle: 'سورة كاملة' },
    { id: 'surah-5', type: 'surah' as const, number: 5, name: 'المائدة', subtitle: 'سورة كاملة' },
    { id: 'surah-6', type: 'surah' as const, number: 6, name: 'الأنعام', subtitle: 'سورة كاملة' },
    { id: 'surah-7', type: 'surah' as const, number: 7, name: 'الأعراف', subtitle: 'سورة كاملة' },
    { id: 'surah-8', type: 'surah' as const, number: 8, name: 'الأنفال', subtitle: 'سورة كاملة' },
    { id: 'surah-9', type: 'surah' as const, number: 9, name: 'التوبة', subtitle: 'سورة كاملة' },
    { id: 'surah-10', type: 'surah' as const, number: 10, name: 'يونس', subtitle: 'سورة كاملة' },
    { id: 'surah-11', type: 'surah' as const, number: 11, name: 'هود', subtitle: 'سورة كاملة' },
    { id: 'surah-12', type: 'surah' as const, number: 12, name: 'يوسف', subtitle: 'سورة كاملة' },
    { id: 'surah-13', type: 'surah' as const, number: 13, name: 'الرعد', subtitle: 'سورة كاملة' },
    { id: 'surah-14', type: 'surah' as const, number: 14, name: 'إبراهيم', subtitle: 'سورة كاملة' },
    { id: 'surah-15', type: 'surah' as const, number: 15, name: 'الحجر', subtitle: 'سورة كاملة' },
    { id: 'surah-16', type: 'surah' as const, number: 16, name: 'النحل', subtitle: 'سورة كاملة' },
    { id: 'surah-17', type: 'surah' as const, number: 17, name: 'الإسراء', subtitle: 'سورة كاملة' },
    { id: 'surah-18', type: 'surah' as const, number: 18, name: 'الكهف', subtitle: 'سورة كاملة' },
    { id: 'surah-19', type: 'surah' as const, number: 19, name: 'مريم', subtitle: 'سورة كاملة' },
    { id: 'surah-20', type: 'surah' as const, number: 20, name: 'طه', subtitle: 'سورة كاملة' },
    { id: 'surah-21', type: 'surah' as const, number: 21, name: 'الأنبياء', subtitle: 'سورة كاملة' },
    { id: 'surah-22', type: 'surah' as const, number: 22, name: 'الحج', subtitle: 'سورة كاملة' },
    { id: 'surah-23', type: 'surah' as const, number: 23, name: 'المؤمنون', subtitle: 'سورة كاملة' },
    { id: 'surah-24', type: 'surah' as const, number: 24, name: 'النور', subtitle: 'سورة كاملة' },
    { id: 'surah-25', type: 'surah' as const, number: 25, name: 'الفرقان', subtitle: 'سورة كاملة' },
    { id: 'surah-26', type: 'surah' as const, number: 26, name: 'الشعراء', subtitle: 'سورة كاملة' },
    { id: 'surah-27', type: 'surah' as const, number: 27, name: 'النمل', subtitle: 'سورة كاملة' },
    { id: 'surah-28', type: 'surah' as const, number: 28, name: 'القصص', subtitle: 'سورة كاملة' },
    { id: 'surah-29', type: 'surah' as const, number: 29, name: 'العنكبوت', subtitle: 'سورة كاملة' },
    { id: 'surah-30', type: 'surah' as const, number: 30, name: 'الروم', subtitle: 'سورة كاملة' },
    { id: 'surah-31', type: 'surah' as const, number: 31, name: 'لقمان', subtitle: 'سورة كاملة' },
    { id: 'surah-32', type: 'surah' as const, number: 32, name: 'السجدة', subtitle: 'سورة كاملة' },
    { id: 'surah-33', type: 'surah' as const, number: 33, name: 'الأحزاب', subtitle: 'سورة كاملة' },
    { id: 'surah-34', type: 'surah' as const, number: 34, name: 'سبأ', subtitle: 'سورة كاملة' },
    { id: 'surah-35', type: 'surah' as const, number: 35, name: 'فاطر', subtitle: 'سورة كاملة' },
    { id: 'surah-36', type: 'surah' as const, number: 36, name: 'يس', subtitle: 'سورة كاملة' },
    { id: 'surah-37', type: 'surah' as const, number: 37, name: 'الصافات', subtitle: 'سورة كاملة' },
    { id: 'surah-38', type: 'surah' as const, number: 38, name: 'ص', subtitle: 'سورة كاملة' },
    { id: 'surah-39', type: 'surah' as const, number: 39, name: 'الزمر', subtitle: 'سورة كاملة' },
    { id: 'surah-40', type: 'surah' as const, number: 40, name: 'غافر', subtitle: 'سورة كاملة' },
    { id: 'surah-41', type: 'surah' as const, number: 41, name: 'فصلت', subtitle: 'سورة كاملة' },
    { id: 'surah-42', type: 'surah' as const, number: 42, name: 'الشورى', subtitle: 'سورة كاملة' },
    { id: 'surah-43', type: 'surah' as const, number: 43, name: 'الزخرف', subtitle: 'سورة كاملة' },
    { id: 'surah-44', type: 'surah' as const, number: 44, name: 'الدخان', subtitle: 'سورة كاملة' },
    { id: 'surah-45', type: 'surah' as const, number: 45, name: 'الجاثية', subtitle: 'سورة كاملة' },
    { id: 'surah-46', type: 'surah' as const, number: 46, name: 'الأحقاف', subtitle: 'سورة كاملة' },
    { id: 'surah-47', type: 'surah' as const, number: 47, name: 'محمد', subtitle: 'سورة كاملة' },
    { id: 'surah-48', type: 'surah' as const, number: 48, name: 'الفتح', subtitle: 'سورة كاملة' },
    { id: 'surah-49', type: 'surah' as const, number: 49, name: 'الحجرات', subtitle: 'سورة كاملة' },
    { id: 'surah-50', type: 'surah' as const, number: 50, name: 'ق', subtitle: 'سورة كاملة' },
    { id: 'surah-51', type: 'surah' as const, number: 51, name: 'الذاريات', subtitle: 'سورة كاملة' },
    { id: 'surah-52', type: 'surah' as const, number: 52, name: 'الطور', subtitle: 'سورة كاملة' },
    { id: 'surah-53', type: 'surah' as const, number: 53, name: 'النجم', subtitle: 'سورة كاملة' },
    { id: 'surah-54', type: 'surah' as const, number: 54, name: 'القمر', subtitle: 'سورة كاملة' },
    { id: 'surah-55', type: 'surah' as const, number: 55, name: 'الرحمن', subtitle: 'سورة كاملة' },
    { id: 'surah-56', type: 'surah' as const, number: 56, name: 'الواقعة', subtitle: 'سورة كاملة' },
    { id: 'surah-57', type: 'surah' as const, number: 57, name: 'الحديد', subtitle: 'سورة كاملة' },
    { id: 'surah-58', type: 'surah' as const, number: 58, name: 'المجادلة', subtitle: 'سورة كاملة' },
    { id: 'surah-59', type: 'surah' as const, number: 59, name: 'الحشر', subtitle: 'سورة كاملة' },
    { id: 'surah-60', type: 'surah' as const, number: 60, name: 'الممتحنة', subtitle: 'سورة كاملة' },
    { id: 'surah-61', type: 'surah' as const, number: 61, name: 'الصف', subtitle: 'سورة كاملة' },
    { id: 'surah-62', type: 'surah' as const, number: 62, name: 'الجمعة', subtitle: 'سورة كاملة' },
    { id: 'surah-63', type: 'surah' as const, number: 63, name: 'المنافقون', subtitle: 'سورة كاملة' },
    { id: 'surah-64', type: 'surah' as const, number: 64, name: 'التغابن', subtitle: 'سورة كاملة' },
    { id: 'surah-65', type: 'surah' as const, number: 65, name: 'الطلاق', subtitle: 'سورة كاملة' },
    { id: 'surah-66', type: 'surah' as const, number: 66, name: 'التحريم', subtitle: 'سورة كاملة' },
    { id: 'surah-67', type: 'surah' as const, number: 67, name: 'الملك', subtitle: 'سورة كاملة' },
    { id: 'surah-68', type: 'surah' as const, number: 68, name: 'القلم', subtitle: 'سورة كاملة' },
    { id: 'surah-69', type: 'surah' as const, number: 69, name: 'الحاقة', subtitle: 'سورة كاملة' },
    { id: 'surah-70', type: 'surah' as const, number: 70, name: 'المعارج', subtitle: 'سورة كاملة' },
    { id: 'surah-71', type: 'surah' as const, number: 71, name: 'نوح', subtitle: 'سورة كاملة' },
    { id: 'surah-72', type: 'surah' as const, number: 72, name: 'الجن', subtitle: 'سورة كاملة' },
    { id: 'surah-73', type: 'surah' as const, number: 73, name: 'المزمل', subtitle: 'سورة كاملة' },
    { id: 'surah-74', type: 'surah' as const, number: 74, name: 'المدثر', subtitle: 'سورة كاملة' },
    { id: 'surah-75', type: 'surah' as const, number: 75, name: 'القيامة', subtitle: 'سورة كاملة' },
    { id: 'surah-76', type: 'surah' as const, number: 76, name: 'الإنسان', subtitle: 'سورة كاملة' },
    { id: 'surah-77', type: 'surah' as const, number: 77, name: 'المرسلات', subtitle: 'سورة كاملة' },
    { id: 'surah-78', type: 'surah' as const, number: 78, name: 'النبأ', subtitle: 'سورة كاملة' },
    { id: 'surah-79', type: 'surah' as const, number: 79, name: 'النازعات', subtitle: 'سورة كاملة' },
    { id: 'surah-80', type: 'surah' as const, number: 80, name: 'عبس', subtitle: 'سورة كاملة' },
    { id: 'surah-81', type: 'surah' as const, number: 81, name: 'التكوير', subtitle: 'سورة كاملة' },
    { id: 'surah-82', type: 'surah' as const, number: 82, name: 'الانفطار', subtitle: 'سورة كاملة' },
    { id: 'surah-83', type: 'surah' as const, number: 83, name: 'المطففين', subtitle: 'سورة كاملة' },
    { id: 'surah-84', type: 'surah' as const, number: 84, name: 'الانشقاق', subtitle: 'سورة كاملة' },
    { id: 'surah-85', type: 'surah' as const, number: 85, name: 'البروج', subtitle: 'سورة كاملة' },
    { id: 'surah-86', type: 'surah' as const, number: 86, name: 'الطارق', subtitle: 'سورة كاملة' },
    { id: 'surah-87', type: 'surah' as const, number: 87, name: 'الأعلى', subtitle: 'سورة كاملة' },
    { id: 'surah-88', type: 'surah' as const, number: 88, name: 'الغاشية', subtitle: 'سورة كاملة' },
    { id: 'surah-89', type: 'surah' as const, number: 89, name: 'الفجر', subtitle: 'سورة كاملة' },
    { id: 'surah-90', type: 'surah' as const, number: 90, name: 'البلد', subtitle: 'سورة كاملة' },
    { id: 'surah-91', type: 'surah' as const, number: 91, name: 'الشمس', subtitle: 'سورة كاملة' },
    { id: 'surah-92', type: 'surah' as const, number: 92, name: 'الليل', subtitle: 'سورة كاملة' },
    { id: 'surah-93', type: 'surah' as const, number: 93, name: 'الضحى', subtitle: 'سورة كاملة' },
    { id: 'surah-94', type: 'surah' as const, number: 94, name: 'الشرح', subtitle: 'سورة كاملة' },
    { id: 'surah-95', type: 'surah' as const, number: 95, name: 'التين', subtitle: 'سورة كاملة' },
    { id: 'surah-96', type: 'surah' as const, number: 96, name: 'العلق', subtitle: 'سورة كاملة' },
    { id: 'surah-97', type: 'surah' as const, number: 97, name: 'القدر', subtitle: 'سورة كاملة' },
    { id: 'surah-98', type: 'surah' as const, number: 98, name: 'البينة', subtitle: 'سورة كاملة' },
    { id: 'surah-99', type: 'surah' as const, number: 99, name: 'الزلزلة', subtitle: 'سورة كاملة' },
    { id: 'surah-100', type: 'surah' as const, number: 100, name: 'العاديات', subtitle: 'سورة كاملة' },
    { id: 'surah-101', type: 'surah' as const, number: 101, name: 'القارعة', subtitle: 'سورة كاملة' },
    { id: 'surah-102', type: 'surah' as const, number: 102, name: 'التكاثر', subtitle: 'سورة كاملة' },
    { id: 'surah-103', type: 'surah' as const, number: 103, name: 'العصر', subtitle: 'سورة كاملة' },
    { id: 'surah-104', type: 'surah' as const, number: 104, name: 'الهمزة', subtitle: 'سورة كاملة' },
    { id: 'surah-105', type: 'surah' as const, number: 105, name: 'الفيل', subtitle: 'سورة كاملة' },
    { id: 'surah-106', type: 'surah' as const, number: 106, name: 'قريش', subtitle: 'سورة كاملة' },
    { id: 'surah-107', type: 'surah' as const, number: 107, name: 'الماعون', subtitle: 'سورة كاملة' },
    { id: 'surah-108', type: 'surah' as const, number: 108, name: 'الكوثر', subtitle: 'سورة كاملة' },
    { id: 'surah-109', type: 'surah' as const, number: 109, name: 'الكافرون', subtitle: 'سورة كاملة' },
    { id: 'surah-110', type: 'surah' as const, number: 110, name: 'النصر', subtitle: 'سورة كاملة' },
    { id: 'surah-111', type: 'surah' as const, number: 111, name: 'المسد', subtitle: 'سورة كاملة' },
    { id: 'surah-112', type: 'surah' as const, number: 112, name: 'الإخلاص', subtitle: 'سورة كاملة' },
    { id: 'surah-113', type: 'surah' as const, number: 113, name: 'الفلق', subtitle: 'سورة كاملة' },
    { id: 'surah-114', type: 'surah' as const, number: 114, name: 'الناس', subtitle: 'سورة كاملة' }
  ];

  constructor() {
    // Sync draft updates back to sessionStorage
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
    this.saveDraft({
      goal: null,
      practiceDays: [],
      pagesPerSession: null,
      customPagesValue: null,
      previousMemorization: [],
      customGoalSelections: []
    });
  }
}
