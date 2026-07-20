# 1) مقدمة

يغطي هذا المستند البنية الهندسية (Architecture) الحالية لمشروع "حافظين" (Hafizun) للباك إند استنادًا إلى الكود الفعلي الموجود في المستودع. الهدف الأساسي من هذا الملف هو توثيق المشروع بشكل شامل وواضح لتسهيل فهمه على أي مطور، بالإضافة إلى كونه تمهيدًا وتخطيطًا لتنفيذ ميزة "استعادة كلمة المرور" (Forgot / Reset Password) المطلوبة في Sprint 2. يمكن الرجوع إلى هذا المستند دائمًا عند العمل على تطوير أي ميزات جديدة في الباك إند لضمان الالتزام بمعايير المشروع وهيكلته.

# 2) ملخص سريع: الباك إند ده بيعمل إيه؟

- **إطار العمل واللغة (Framework & Language):** المشروع مبني باستخدام ASP.NET Core (الإصدار الحديث 8/9 بناءً على شكل Minimal APIs) بلغة C#.
- **قاعدة البيانات (Database & ORM):** يستخدم Entity Framework Core مع نوعين من قواعد البيانات:
  - `AppDbContext`: متصل بـ SQL Server (لإدارة المستخدمين وغيرها من البيانات).
  - `QuranDbContext`: متصل بـ SQLite محليًا (مخصص للبيانات المتعلقة بالقرآن الكريم).
- **نظام المصادقة (Authentication):** يستخدم ASP.NET Core Identity لإدارة المستخدمين، مع اعتماد تقنية JSON Web Tokens (JWT) بالإضافة إلى Refresh Tokens. هناك أيضًا تسجيل دخول باستخدام Google (Google OAuth).
- **نمط الـ API (API Style):** يستخدم نمط Minimal APIs مع تطبيق مفهوم Vertical Slice Architecture و CQRS باستخدام مكتبة `MediatR`. يتم تعريف الـ Endpoints عبر واجهة `IEndpoint`.
- **نظام الإيميلات:** يوجد بالفعل نظام إرسال إيميلات متكامل عبر بروتوكول SMTP (باستخدام `System.Net.Mail`) تم إعداده مسبقًا لإرسال روابط تأكيد الحساب.
- **إدارة الإعدادات (Configuration):** يتم استخدام `appsettings.json` ومتغيرات البيئة (Environment Variables) مثل `GOOGLE_CLIENT_ID`.

# 3) خريطة المشروع

هيكل المجلدات الأساسي للباك إند مبني على نهج Features-based (يشبه Vertical Slice Architecture):

```text
src/
  Hafizun/
    Hafizun/
      Common/
        Constants/
        Contracts/
        Enums/
        Extensions/
        Middleware/
        Models/
        Options/
        Services/
      Domain/
        Entities/
      Features/
        Authentication/
        CheckHealth/
        OAuth/
        Quran/
      Migrations/
      Persistence/
      Program.cs
      appsettings.json
```

# 4) كل فولدر مسؤول عن إيه؟

- **`Common/`**: يحتوي على الأكواد المشتركة التي تُستخدم في أكثر من مكان، مثل الـ Middlewares، امتدادات الأكواد (`Extensions`)، النماذج الثابتة (`Models` مثل `RequestResult`)، الـ Interfaces (`Contracts`)، وخدمات البنية التحتية الأساسية مثل إرسال الإيميلات و JWT.
- **`Domain/`**: يضم الكيانات الأساسية (Entities) التي تُمثل جداول قاعدة البيانات مثل `AppUser`، `Surah`، `Juz`، و `RefreshToken`.
- **`Features/`**: هذا هو قلب النظام الفعلي. مقسم إلى مجلدات حسب الخاصية. كل خاصية (مثل Login) تحتوي بداخلها على مسار الـ API الخاص بها (Endpoint)، أمر التنفيذ (Command/Query)، والمعالج (Handler) المسؤول عن الـ Business Logic.
- **`Migrations/`**: ملفات تتبع تغييرات قاعدة البيانات التابعة لـ Entity Framework Core.
- **`Persistence/`**: يحتوي على سياق قواعد البيانات (DbContexts)، وهنا يتم ضبط جداول قواعد البيانات الخاصة بـ SQL Server و SQLite.

# 5) رحلة أي Request جوه الباك إند

لو أخذنا `Login` كمثال، فإليك كيف تتم معالجة الطلب:
1. **دخول الطلب:** الـ HTTP Request يصل إلى `app.MapPost` المعرّف في ملف `Features/Authentication/Login/LoginEndpoint.cs`.
2. **الـ Validation:** يتم التأكد من صحة المدخلات من خلال `FluentValidation` (المفعل في `Program.cs`).
3. **استقبال الطلب (Endpoint):** يقوم الـ Endpoint باستلام بيانات الطلب `LoginCommand` وتوجيهها إلى الـ `LoginHandler`.
4. **التنفيذ (Business Logic):** داخل `LoginHandler.cs`، يتم التحقق من الإيميل وكلمة المرور باستخدام `UserManager`.
5. **الاتصال بقاعدة البيانات:** يتم إنشاء Access Token و Refresh Token وحفظ الأخير في `AppDbContext`.
6. **الرد (Response):** يتم تغليف النتيجة في `RequestResult<LoginResponse>`، ويقوم الـ Endpoint بإرجاع `200 OK` مع الـ Tokens، أو `400 BadRequest` بناءً على النجاح والفشل. في حال حدث أي خطأ (Exception)، سيقوم `ExceptionHandlingMiddleware` باصطياده وإرجاع استجابة موحدة.

# 6) نظام Authentication الحالي

- **التسجيل (Register):** يقوم بإنشاء مستخدم عبر `UserManager`، ثم يقوم بإرسال إيميل التأكيد (Confirm Email) من خلال `EmailConfirmationService`.
- **تسجيل الدخول (Login):** يتأكد من مطابقة الإيميل وكلمة المرور عبر `UserManager.CheckPasswordAsync`. يجب أن يكون الحساب مفعلًا (Email Confirmed). إذا نجح الدخول، يتم إنشاء JWT وتوليد Refresh Token.
- **تأمين المسارات (Authorization):** يتم باستخدام `app.UseAuthentication()` و `[Authorize]` عبر إعدادات `JwtBearer`.
- **الـ Refresh Token:** يتم إنشاؤه وتشفيره عبر `TokenHasherService` ثم يتم حفظه في الداتابيز. وهناك خدمة تعمل في الخلفية `RefreshTokenCleanupService` لتنظيف التوكنز القديمة.

*بالنسبة لتغيير كلمة المرور:* الاعتماد كلياً على `UserManager<AppUser>` في الـ Identity هو أمر مريح جداً لأننا سنستطيع استخدام `GeneratePasswordResetTokenAsync` لاحقًا لتوليد التوكن الخاص باستعادة كلمة المرور بشكل آمن.

# 7) المستخدم وكلمة المرور في قاعدة البيانات

كيان المستخدم الأساسي هو `AppUser` الموجود في `Domain/Entities/AppUser.cs` والذي يرث من `IdentityUser`.

| العنصر | مكانه الحقيقي | وظيفته | علاقته باستعادة كلمة المرور |
|---|---|---|---|
| `Id` | موروث من `IdentityUser` | المعرف الفريد للمستخدم | سيتم استخدامه للبحث عن المستخدم. |
| `Email` | موروث من `IdentityUser` | البريد الإلكتروني | سنعتمد عليه لإرسال رابط الاستعادة. |
| `PasswordHash` | موروث من `IdentityUser` | الباسوورد المشفر | سيتم تحديث هذا الحقل بكلمة المرور الجديدة بعد الاستعادة. |
| `EmailConfirmed`| موروث من `IdentityUser` | حالة تأكيد الإيميل | يجب التأكد أننا لا نرسل إعادة التعيين إلا لحساب موثوق (أو حسب الـ Business Logic). |
| `RefreshTokens` | `AppUser.cs` | التوكنز الخاصة بالجلسات | ربما نحتاج لمسح هذه الـ Tokens بعد تغيير كلمة المرور لتسجيل خروج المستخدم من كافة الأجهزة. |

# 8) الـ API الموجودة حاليًا

أهم الـ Endpoints الموجودة بخصوص المستخدمين والمصادقة (في مسار `Features/Authentication/`):

| Method | Path | Purpose | Auth Required? | Input / Body | Response | Main File |
|---|---|---|---|---|---|---|
| POST | `/api/auth/register` | تسجيل حساب جديد | No | `RegisterCommand` | نجاح مع رسالة التأكيد | `RegisterEndpoint.cs` |
| POST | `/api/auth/login` | تسجيل الدخول | No | `LoginCommand` | Access Token + Refresh Token | `LoginEndpoint.cs` |
| POST | `/api/auth/refresh` | تحديث التوكن | No | `RefreshCommand` | توكنز جديدة | `RefreshEndpoint.cs` |
| GET | `/api/auth/confirm-email` | تأكيد الإيميل | No | Query: `userId`, `token` | تأكيد نجاح | `ConfirmEmailEndpoint.cs` |

# 9) Validation وError Handling

- **نظام التحقق (Validation):** يتم استخدام `FluentValidation` ويتم تسجيل جميع الـ Validators تلقائيًا في `Program.cs`.
- **الأخطاء (Error Handling):** النظام يمتلك `ExceptionHandlingMiddleware` للتعامل مع أي Unhandled Exceptions. بالإضافة إلى أن جميع الـ Handlers تقوم بإرجاع نموذج موحد `RequestResult<T>` الذي يحتوي على حالة النجاح (`IsSuccess`)، البيانات (`Data`)، والرسالة (`message`).
- **الخصوصية (Privacy):** بالنسبة لـ Forgot Password يجب أن نقوم بإرجاع نجاح دائمًا (Neutral Success Message) سواء كان الإيميل مسجلًا أو غير مسجل في النظام، لتجنب هجمات User Enumeration.

# 10) Configuration وEnvironment Variables

الإعدادات موجودة في ملفات `appsettings.json` بالإضافة إلى متغيرات البيئة.

| متغير البيئة | موجود حاليًا؟ | مسؤوليته | هل سيهمنا في Forgot Password؟ |
|---|---|---|---|
| `MonsterConnection` | نعم (`appsettings.json`) | الاتصال بقاعدة بيانات SQL Server الرئيسية | لا بشكل مباشر (مهيأ مسبقاً). |
| `GOOGLE_CLIENT_ID` | نعم (Environment Variable) | تسجيل دخول جوجل | لا يهمنا هنا. |
| `EmailSettings:Host` | نعم (`appsettings.json`) | سيرفر الإيميل (SMTP) | **نعم جداً**، سنستخدم نفس الإعدادات لإرسال إيميل الـ Reset. |
| `EmailSettings:FrontendBaseUrl` | نعم (`appsettings.json`) | رابط الفروتن إند | **نعم**، سيتم الاعتماد عليه لبناء الرابط الذي سيصل للمستخدم `http://localhost:4200/auth/reset-password?token=...`. |

# 11) نظام الإيميلات الحالي

المشروع يمتلك نظام إيميل قوي ومُفعّل:
- **المزود:** يعتمد على SMTP (وتم إعداده حاليًا باستخدام Gmail في `appsettings.json`).
- **الخدمات المسؤولة:** 
  - `SmtpEmailService.cs`: المسؤولة عن التواصل الفعلي عبر `SmtpClient`.
  - `EmailConfirmationService.cs`: المسؤولة عن صياغة إيميل التأكيد وبناء الرابط.
- **ماذا ينقصنا للاستعادة؟:** كل ما ينقصنا هو بناء خدمة مشابهة (مثلاً `PasswordResetEmailService`) أو توسيع النظام الحالي ليتمكن من صياغة إيميل استعادة كلمة المرور وإرساله.

# 12) Security Review خاصة باستعادة كلمة المرور

عند تنفيذ ميزة الـ Forgot Password لاحقًا، يجب مراعاة الأمور الأمنية التالية:
- **[مطلوب] رسالة نجاح موحدة:** الرد يجب أن يكون واحدًا بغض النظر عما إذا كان الإيميل موجودًا في قاعدة البيانات أم لا.
- **[مطلوب] تأمين التوكن:** سيتم استخدام `UserManager.GeneratePasswordResetTokenAsync` لأنه ينشئ توكن صالح لمرة واحدة ولمدة محدودة ويتم تشفيره.
- **[مطلوب] حماية الـ Logs:** عدم طباعة الـ Token في أي `ILogger`.
- **[مطلوب لاحقًا] إبطال الجلسات:** بعد نجاح تغيير الباسوورد، يُستحسن استدعاء `RefreshTokenService.RevokeAllUserTokensAsync(user.Id)` لطرد أي جهاز آخر.
- **[غير مطبق/يحتاج لقرار] Rate Limiting:** لا يبدو أن هناك Rate Limiting مفعل حالياً في المشروع. يجب سؤال الفريق إن كانوا يحتاجونه لحماية الـ Endpoint من الـ Spam.

# 13) Forgot / Reset Password: الملفات المتوقع تعديلها لاحقًا

**ملفات سيتم إنشاؤها جديدة:**
1. `Features/Authentication/ForgotPassword/ForgotPasswordCommand.cs`
2. `Features/Authentication/ForgotPassword/ForgotPasswordHandler.cs`
3. `Features/Authentication/ForgotPassword/ForgotPasswordEndpoint.cs`
4. `Features/Authentication/ResetPassword/ResetPasswordCommand.cs`
5. `Features/Authentication/ResetPassword/ResetPasswordHandler.cs`
6. `Features/Authentication/ResetPassword/ResetPasswordEndpoint.cs`
7. `Common/Services/PasswordResetEmailService.cs` (أو وضعها داخل نفس الفولدر كخدمة فرعية).

**ملفات سيتم تعديلها:**
- لا يوجد ملفات رئيسية سيتم تعديلها سوى إضافة الـ Endpoints الجديدة وإضافة أي إعدادات جديدة تخص الـ Expiry Time الخاص بالتوكن إذا لزم الأمر في `Program.cs` (في الـ Identity Options، رغم أن الافتراضي يكفي).

# 14) سيناريو تنفيذي مقترح للـ API

سيكون لدينا 2 Endpoints:

1. **Request Reset Link:**
   - **الـ Path:** `POST /api/auth/forgot-password`
   - **الـ Body:** `{ "email": "user@example.com" }`
   - **العمليات الداخلية:** يبحث عن الإيميل. إن وجده، يولد التوكن `GeneratePasswordResetTokenAsync`، يرسل الإيميل، ثم يرجع `200 OK` برسالة "تم إرسال الرابط إن كان الإيميل مسجلًا". إن لم يجده، يرجع نفس الرسالة فورًا.
2. **Confirm Password Reset:**
   - **الـ Path:** `POST /api/auth/reset-password`
   - **الـ Body:** `{ "email": "...", "token": "...", "newPassword": "..." }`
   - **العمليات الداخلية:** يطلب `UserManager.ResetPasswordAsync(user, token, newPassword)`. إن فشل لأي سبب (توكن منتهي، توكن خطأ)، يرجع `400 BadRequest`. إن نجح، يقوم بحذف الـ Refresh Tokens، ويرجع `200 OK`.

# 15) اختبارات الباك إند المطلوبة لاحقًا

عند التنفيذ، يجب اختبار الحالات التالية:
- تمرير إيميل غير مسجل والتأكد أن الـ Response لا يشير لخطأ، بل يقول بأنه أرسل الرابط.
- تمرير إيميل مسجل واستلام الإيميل الفعلي وبداخله الرابط.
- محاولة استخدام Token تم التلاعب به أو منتهي الصلاحية والتأكد من الفشل.
- التغيير الناجح لكلمة المرور ومحاولة الدخول بالباسوورد القديم (للتأكد من الفشل) ثم بالجديد (للتأكد من النجاح).
- التأكد من أن التغيير الناجح يقوم بتسجيل خروج المستخدم من الأجهزة الأخرى.

# 16) دليل سريع لفهم أي Feature Backend جديدة

لتفهم كيف تعمل أي Feature في هذا المشروع:
1. اذهب أولاً إلى `Features/` وابحث عن اسم الخاصية (مثلاً `Register`).
2. افتح ملف الـ `...Endpoint.cs` لترى الـ Route والـ HTTP Method الذي يدعمه.
3. افتح ملف الـ `...Command.cs` أو `...Query.cs` لتعرف ما هي المدخلات التي يتوقعها من الـ Frontend.
4. افتح `...Handler.cs` لتقرأ الـ Business Logic وتعرف مع أي جدول في الداتابيز يتعامل.
5. الـ Validation تجده غالبًا في ملفات مخصصة بأسماء مثل `...Validator.cs` أو مع الـ Command. الأخطاء تُدار أوتوماتيكيًا ولست بحاجة لعمل `try/catch` إلا لحالات خاصة.

# 17) خلاصة عملية قبل بدء التنفيذ

**مستوى جاهزية الباك إند:** الباك إند جاهز تمامًا (100%) لاستيعاب الميزة الجديدة. نظام الـ Identity يهيئ لنا أدوات التوكن، ونظام الـ Email مهيأ وشغال لإرسال الروابط.
**قرارات الفريق المطلوبة:**
- هل نحتاج لتطبيق Rate Limit على طلب الـ Forgot Password لتجنب استنزاف سيرفرات الـ Email الخاصة بـ Gmail (لأن حد إرسال الإيميلات قد يستهلك)؟
**خطوات التنفيذ اللاحقة باختصار:**
1. إنشاء الـ Feature فولدر الخاص بـ `ForgotPassword` و `ResetPassword`.
2. تصميم القوالب البرمجية للـ Commands والـ Handlers.
3. إنشاء خدمة إرسال الإيميل الخاص بإعادة التعيين بنفس نمط إيميل التأكيد.
4. تفعيل وربط الـ Endpoints وتجربة التوكن.
