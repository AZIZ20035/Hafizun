# Memorization Scheduling Refinements — Progress & Handoff Summary

هذا المستند يلخص التغييرات المعمارية والبرمجية التي تم تنفيذها بنجاح في **الباك إند (Backend)**، بالإضافة إلى المهام المتبقية التي ينبغي تنفيذها في **الفرونت إند (Frontend)** لاستكمال ميزة جدولات جلسات الحفظ وربط حالات الجلسات وإدارة الغياب.

---

## 1. التغييرات التي تمت في الباك إند (Backend Completed Changes)

### أ. التجريد وحقن التبعيات (IEgyptDateTimeHelper & DI)
- **إنشاء واجهة `IEgyptDateTimeHelper`**:
  - المسار: `src/Hafizun/Hafizun/Common/Contracts/IEgyptDateTimeHelper.cs`
  - تم تحويل الكلاس `EgyptDateTimeHelper` من كلاس استاتيكي static إلى كلاس ينفذ هذه الواجهة لتمكين التست والتزقين السلس عبر DI.
- **تسجيل الخدمة في DI**:
  - المسار: `src/Hafizun/Hafizun/Program.cs`
  - تم تسجيل `IEgyptDateTimeHelper` كـ `Scoped` لضمان توافقه مع دورة حياة `AppDbContext`.
- **تحديث كل الـ Handlers لاستخدام `IEgyptDateTimeHelper`**:
  - `CreateMemorizationSessionHandler`
  - `EditMemorizationSessionsHandler`
  - `EndLiveSessionHandler`
  - `ProcessExpiredMemorizationSessionsOrchestrator`
  - `StartLiveSessionHandler`

---

### ب. كيانات النطاق والـ Database Migration
- **إضافة خاصية `IsFirstAttemptWindow`**:
  - المسار: `src/Hafizun/Hafizun/Domain/Entities/PlanMemorizationSession.cs`
  - تم إضافة خاصية `public bool IsFirstAttemptWindow { get; set; }` لتحديد ما إذا كانت النافذة هي المحاولة الأولى للموعد الأصلي أم نافذة إعادة (Retry/Recovery).
- **إعدادات EF Core والتهجير**:
  - المسار: `src/Hafizun/Hafizun/Persistence/Configurations/PlanMemorizationSessionConfiguration.cs`
  - تم ضبط القيمة الافتراضية `HasDefaultValue(false)` لضمان التوافق مع البيانات القديمة الحالية.
  - تم إنشاء ملف التغيير في قواعد البيانات: `src/Hafizun/Hafizun/Migrations/20260814140000_AddIsFirstAttemptWindow.cs` وتحديث الـ `AppDbContextModelSnapshot.cs`.
- **رصيد الغياب المتتالي `ConsecutiveAbsenceBalance`**:
  - مضاف سابقاً وموجود على كيان `Plan` لمتابعة عدد حالات التخلف المتتالية عن الجلسات (يقبل قيم سالب من 0 إلى -3 حيث يؤدي -3 لإغلاق الخطة `Status = PlanStatus.Closed`).

---

### ج. منطق العمل وقواعد الحظر (Business Rules & Session Gating)

#### 1. المحاولة الأولى (`IsFirstAttemptWindow = true`):
- **قاعدة الموعد**: التسميع **مشروط ومحكوم فقط** بيوم الموعد المحدد في التوقيت المحلي لمصر (Egypt Standard Time - `ExpireAt`).
- **التنفيذ**: في `StartLiveSessionHandler` تم تطبيق حظر يمنع بدء التسميع إذا كان اليوم الحالي في مصر أقل من تاريخ اليوم المحدد لـ `ExpireAt`.

#### 2. محاولة الإعادة / التعافي (`IsFirstAttemptWindow = false`):
- **قاعدة النافذة**: التسميع **متاح مرن** في أي وقت بين تاريخ بداية النافذة وتاريخ انتهائها `[AvailableAt, ExpireAt]`.

#### 3. الانتقال بين الحالات:
- الجلسات القادمة غير المفتوحة عند إنشائها تكون `IsFirstAttemptWindow = true`.
- عند نجاح جلسة وفتح الجلسة التالية (`EndLiveSessionHandler`) تم ضبط الجلسة الجديدة المفتوحة بـ `IsFirstAttemptWindow = true`.
- عند فشل جلسة أو غياب المستخدم عنها وتأجيلها (`ProcessExpiredMemorizationSessionsOrchestrator` أو إعادة جدولة) يتم ضبط الجلسة المؤجلة بـ `IsFirstAttemptWindow = false` لتمكين نافذة إعادة مرنة.

---

### د. إسقاط البيانات في الـ API Responses
- **`GetPlanMemorizationSessionsResponse`**:
  - المسار: `src/Hafizun/Hafizun/Features/PlanManagement/PlanMemorizationSession/GetByPlanId/GetPlanMemorizationSessionsResponse.cs`
  - تم إضافة الحقول: `AvailableAt`, `ExpireAt`, `IsFirstAttemptWindow`.
- **`GetPlanDetailsResponse`**:
  - المسار: `src/Hafizun/Hafizun/Features/PlanManagement/Plan/GetPlanDetails/`
  - تم إضافة `ConsecutiveAbsenceBalance` في الـ DTO والـ Handler والـ Orchestrator لإرساله للشاشة.

---

## 2. المهام المتبقية للفرونت إند (Pending Frontend Tasks)

الفرونت إند حالياً تم إرجاعه بالكامل لفرع `main` النظيف، والتغييرات المطلوبة لتنفيذها على الفرونت هي كالآتي:

---

### 1. تحديث النماذج واجهات البيانات (`src/app/features/plans/models/plan.models.ts`)
1. **تحديث `PlanStatus` Enum**:
   - إضافة `Closed = 4`.
   - تحديث `PLAN_STATUS_LABELS`:
     ```typescript
     export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
       [PlanStatus.Draft]: 'مسودة',
       [PlanStatus.Active]: 'نشطة',
       [PlanStatus.Completed]: 'مكتملة',
       [PlanStatus.Cancelled]: 'ملغاة',
       [PlanStatus.Closed]: 'مغلقة',
     };
     ```
2. **تحديث `PlanMemorizationSession`**:
   - إضافة الحقول التالية:
     ```typescript
     export interface PlanMemorizationSession {
       sessionId: string;
       orderIndex: number;
       pages: number[];
       status: PlanItemStatus;
       availableAt?: string;
       expireAt?: string;
       isFirstAttemptWindow?: boolean;
       completedAt?: string;
     }
     ```
3. **تحديث `GetPlanDetailsResponse`**:
   - إضافة `consecutiveAbsenceBalance?: number;`.

---

### 2. إضافة منطق حساب توقيت مصر وضبط الصلاحيات (`PlanDetailsComponent`)
- **حساب التاريخ بتوقيت مصر (Egypt Standard Time - Africa/Cairo)**:
  - إنشاء دالة مساعدة تحول التاريخ النصي إلى توقيت مصر `YYYY-MM-DD` للمقارنة مع التاريخ الحالي.
- **تطبيق قواعد الجلب والـ Gating للجلسة النشطة (`mapSessions`)**:
  - إذا كانت الخطة مغلقة (`plan.status === PlanStatus.Closed` أو `4`): يمنع بدء أي جلسة وتظهر رسالة "الخطة مغلقة بسبب تكرار الغياب".
  - إذا كانت الجلسة متاحة (`PlanItemStatus.Available`):
    - إذا كانت محاولة أولى (`isFirstAttemptWindow === true`):
      - التسميع متاح فقط إذا كان اليوم الحالي بتوقيت مصر يطابق تاريخ `expireAt`.
      - إذا كان اليوم الحالي قبل تاريخ الموعد: تعطيل الزر وعرض رسالة "يُتاح التسميع لهذه الجلسة في يوم موعدها المحدد".
    - إذا كانت محاولة إعادة (`isFirstAttemptWindow === false`):
      - التسميع متاح في أي وقت طالما اليوم ضمن النافذة `[availableAt, expireAt]`.

---

### 3. إضافة التنبيهات والبنرات في الواجهة (`plan-details.component.html`)
1. **بانر تنبيه رصيد الغياب (Absence Warning Banner)**:
   - يظهر عندما تكون الخطة نشطة وكان `consecutiveAbsenceBalance < 0`.
   - يتم حساب الغياب المتبقي قبل الإغلاق: `remaining = Math.max(0, 3 - Math.abs(consecutiveAbsenceBalance))`.
   - نص التنبيه: *"لديك غياب متكرر سابق. المتبقي قبل إغلاق الخطة: X مرة"*.
2. **بانر الخطة المغلقة (Closed Plan Banner)**:
   - يظهر عندما تكون حالة الخطة `Closed`.
   - نص التنبيه: *"تم إغلاق هذه الخطة تلقائياً بسبب تكرار الغياب (٣ مرات متتالية)"*.
3. **تحديث زر بدء الجلسة في الكروت التقويمية/الجدول الأسبوعي**:
   - تعطيل زر "ابدأ الآن" عندما تكون الجلسة غير مسموح ببدئها بناءً على قواعد الـ gating، وإظهار تلميح (Tooltip) أو رسالة توضيحية لسبب عدم الإتاحة.

---

### ملخص حالة المشروع
- **Backend Workspace**: جميع التعديلات قائمة وصحيحة، والمشروع يعمل دون أي خطأ برمي (0 Compilation Errors).
- **Frontend Workspace**: متواجد على فرع `main` بنظافة كاملة، وجاهز لتطبيق الخطوات أعلاه.
