/** Tour targets use data-tour attributes on real dashboard UI. */
export type TourPlacement = 'auto' | 'top' | 'bottom' | 'center';

export type TourArrowSide = 'left' | 'right' | 'top' | 'bottom' | 'none';

export interface TourStep {
  id: string;
  /** CSS selectors; first visible match wins (mobile nav vs sidebar). */
  selectors?: string[];
  title: string;
  body: string;
  placement?: TourPlacement;
  /** Final step: show explore + create-plan CTAs */
  isFinal?: boolean;
}

/** Persisted client shape — ready to mirror a future API payload. */
export interface OnboardingStorageState {
  completed: boolean;
  completedAt?: string;
  version: 1;
}

/**
 * Coachmark tour over the real dashboard.
 * Steps whose targets are not visible (e.g. sidebar on mobile) are skipped at runtime.
 */
export const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    title: 'أهلاً بك في حافظين',
    body: 'هذه لوحة التحكم الخاصة بك. سنمرّ معاً على الأزرار الأساسية لتعرف وظيفة كل واحدة.',
    placement: 'center',
  },
  {
    id: 'today',
    selectors: ['[data-tour="today"]'],
    title: 'اليوم',
    body: 'من هنا ترى مهمتك اليومية التالية — حفظ جديد أو مراجعة — لتبدأ يومك بوضوح.',
    placement: 'auto',
  },
  {
    id: 'plans',
    selectors: ['[data-tour="plans"]'],
    title: 'الخطط',
    body: 'اطّلع على مسارات الحفظ والخطط النشطة. هنا تتابع تقدّمك ضمن كل خطة.',
    placement: 'auto',
  },
  {
    id: 'session',
    selectors: ['[data-tour="session"]'],
    title: 'بدء التسميع',
    body: 'الزر الوسطي يبدأ جلسة التسميع. اسمح بالميكروفون ورتّل؛ الذكاء الاصطناعي يصحّح الأخطاء فوراً.',
    placement: 'auto',
  },
  {
    id: 'manage',
    selectors: ['[data-tour="manage"]'],
    title: 'إدارة الخطط',
    body: 'أنشئ خططاً جديدة أو عدّل إعدادات خططك الحالية من هذا القسم.',
    placement: 'auto',
  },
  {
    id: 'tarteel',
    selectors: ['[data-tour="tarteel"]'],
    title: 'التلاوة',
    body: 'للقراءة والتلاوة الحرة في المصحف — خارج جلسة التسميع الموجّهة.',
    placement: 'auto',
  },
  {
    id: 'progress',
    selectors: ['[data-tour="progress"]'],
    title: 'التقدم',
    body: 'تابع إنجازك، سلسلة المواظبة، وحلقة النور لترى نتائج التزامك.',
    placement: 'auto',
  },
  {
    id: 'profile',
    selectors: ['[data-tour="profile"]'],
    title: 'حسابي',
    body: 'الملف الشخصي والإعدادات والمظهر. يمكنك أيضاً إعادة فتح هذا الدليل من تبويب المساعدة.',
    placement: 'auto',
  },
  {
    id: 'done',
    title: 'أنت جاهز للانطلاق',
    body: 'استكشف المنصة الآن، أو أنشئ خطتك الأولى متى شئت. يمكنك إعادة الدليل من الملف الشخصي في أي وقت.',
    placement: 'center',
    isFinal: true,
  },
];
