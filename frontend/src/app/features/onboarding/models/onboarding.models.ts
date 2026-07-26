/** Tour targets use data-tour attributes on real dashboard UI. */
export type TourPlacement = 'auto' | 'top' | 'bottom' | 'center';

export type TourArrowSide = 'left' | 'right' | 'top' | 'bottom' | 'none';

export type TourKind = 'dashboard' | 'plan-wizard';

export interface TourStep {
  id: string;
  /** CSS selectors; first visible match wins (mobile nav vs sidebar). */
  selectors?: string[];
  title: string;
  body: string;
  placement?: TourPlacement;
  /** Final step: show explore + create-plan CTAs (dashboard) or start CTA (plan wizard) */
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
    body: 'هذه لوحة التحكم الخاصة بك. سنمرّ معاً على الأزرار الأساسية لتعرف وظيفة كل واحد.',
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

/**
 * Coachmark tour over the plan creation wizard (/plans/create).
 * Same UX as the dashboard guide — highlights real wizard controls.
 */
export const PLAN_WIZARD_TOUR_STEPS: TourStep[] = [
  {
    id: 'plan-welcome',
    title: 'أهلاً بك في إنشاء الخطة',
    body: 'سنمرّ معاً على شاشة إنشاء الخطة: ماذا تفعل في كل خطوة، وكيف تستخدم المعاينة والعودة للوحة التحكم.',
    placement: 'center',
  },
  {
    id: 'plan-home',
    selectors: ['[data-tour="wizard-home"]'],
    title: 'العودة للوحة التحكم',
    body: 'هذا الزر يعيدك إلى لوحة الخطط في أي وقت دون فقدان تقدّمك المحفوظ في الجلسة.',
    placement: 'auto',
  },
  {
    id: 'plan-step-goal',
    selectors: ['[data-tour="wizard-step-goal"]'],
    title: 'الخطوة ١ — الهدف',
    body: 'هنا تبدأ: تسمّي خطتك وتختار هدف الحفظ (ختم القرآن، جزء عمّ، مراجعة فقط، أو ورد مخصص).',
    placement: 'auto',
  },
  {
    id: 'plan-name',
    selectors: ['[data-tour="plan-name"]'],
    title: 'اسم خطتك',
    body: 'اكتب اسماً واضحاً يظهر لاحقاً في قائمة خططك — مثل «خطة جزء عمّ» أو «مراجعة الصباح».',
    placement: 'auto',
  },
  {
    id: 'plan-goals',
    selectors: ['[data-tour="goal-options"]'],
    title: 'اختيار الهدف',
    body: 'اختر البطاقة المناسبة لمرحلتك. الهدف يحدّد باقي الخطوات وما يظهر في المعاينة الحية.',
    placement: 'auto',
  },
  {
    id: 'plan-step-days',
    selectors: ['[data-tour="wizard-step-days"]'],
    title: 'الخطوة ٢ — الأيام',
    body: 'بعد الهدف تختار أيام الأسبوع التي ستحفظ أو تراجع فيها، لنبني إيقاعاً واقعياً لك.',
    placement: 'auto',
  },
  {
    id: 'plan-step-pace',
    selectors: ['[data-tour="wizard-step-pace"]'],
    title: 'الخطوة ٣ — المقدار',
    body: 'تحدّد كم وجهاً تحفظ في الجلسة الواحدة. هذا المقدار يؤثر مباشرة على مدة الخطة المتوقعة.',
    placement: 'auto',
  },
  {
    id: 'plan-step-review',
    selectors: ['[data-tour="wizard-step-review"]'],
    title: 'الخطوة ٤ — ما تحفظه',
    body: 'إن احتجت، تحدّد ما تتقنه مسبقاً (سور أو أجزاء أو صفحات) لنراعيه في الخطة والمراجعة.',
    placement: 'auto',
  },
  {
    id: 'plan-preview',
    selectors: ['[data-tour="plan-preview"]'],
    title: 'معاينة خطتك',
    body: 'بطاقة حية تلخّص اختياراتك فوراً. على الشاشات الكبيرة يمكنك سحبها لأي مكان، وطيّها أو فتحها من زر الطي في رأس البطاقة.',
    placement: 'auto',
  },
  {
    id: 'plan-done',
    title: 'ابدأ بناء خطتك',
    body: 'أنت تعرف المسار الآن. سمِّ خطتك، اختر هدفك، ثم تابع الخطوات حتى إنشاء خطتك المخصصة.',
    placement: 'center',
    isFinal: true,
  },
];
