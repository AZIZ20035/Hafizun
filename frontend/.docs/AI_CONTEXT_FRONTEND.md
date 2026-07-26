# Hafizun Frontend — AI & Team Project Context

**Purpose:** Primary onboarding reference for AI agents and senior contributors. Read this before changing routing, the plan wizard, auth, or UI.

**Canonical design rules:** `.agents/AGENTS.md` (summarized in §5; do not contradict it).

**Last aligned with codebase:** July 2026 (Angular 18 standalone app, `hafizun-frontend`).

---

## 1) Project Overview

### What this frontend is

**Hafizun** (Arabic: حافظين; package name `hafizun-frontend`) is an Arabic-first, RTL web app for Qur'an memorization (*hifz*), structured review, progress tracking, and guided practice. The UI targets a premium Islamic product feel (gold/marble/kiswah palette, glass surfaces, micro-animations).

Note: Some internal strings use alternate spellings (`hafzein` in sessionStorage key, “Hifz AI” in CSS comments). Brand in UI is predominantly **حافظين**; landing/meta sometimes uses **حافظون**.

### Product intent (user/business)

- Help users **create a personalized memorization plan** (goal, weekly days, pages per session, prior memorization / review scope).
- After login, provide a **dashboard shell** for daily work, plans, recitation (*tarteel*), progress, and profile.
- Landing page markets the product and demonstrates flows (GSAP, bento grids, AI playground section).

### Primary user journeys (current implementation status)

| Journey | Status | Entry |
|--------|--------|--------|
| Discover product | **Implemented** (marketing) | `/` → `LandingComponent` |
| Register / login / email confirm | **Implemented** | `/auth/*` |
| Create memorization plan (wizard) | **Implemented** (core flow) | `/plans/create/*` (auth required) |
| Use app dashboard | **Partial** (shell + placeholders) | `/app/*` |
| Manage / list plans after creation | **Partial** (stub screens; post-create navigates to manage-plans) | `/app/manage-plans`, `/app/plans` |

### Major frontend domains

| Domain | Location | Notes |
|--------|----------|--------|
| Marketing / landing | `src/app/features/hello/` | Sub-components under `components/` |
| Auth | `src/app/features/auth/` | Layout + standalone email-confirmed page |
| Plan creation wizard | `src/app/features/plans/` | Only fully built product flow |
| Authenticated app | `src/app/features/{today,plans,manage-plans,tarteel,progress,profile,session-setup}/` | Mostly placeholder copy |
| Global infrastructure | `src/app/core/` | HTTP, guards, layout, theme, toast |
| Shared UI/models | `src/app/shared/` | Toasts, validators, `ApiResponse` |

---

## 2) Frontend Tech Stack

Specific to **this** repo (not generic Angular guidance).

| Area | Choice | Where / how |
|------|--------|-------------|
| Framework | **Angular 18** | Standalone components, lazy routes, `provideRouter`, `provideHttpClient` |
| Language | **TypeScript 5.5** | `strict: true`, path aliases in `tsconfig.json` |
| Styling | **Tailwind CSS 3** + **DaisyUI 4** | `tailwind.config.js`, `src/styles.css` |
| Fonts | **Cairo** (UI, local `@fontsource/cairo`) + **Amiri** (Qur'an, Google Fonts in `index.html`) |
| HTTP (primary) | **Angular `HttpClient`** | `ApiService` + interceptors in `app.config.ts` |
| HTTP (secondary) | **Axios** | `core/axios/` — used mainly by **landing** health check; **does not** attach in-memory JWT |
| State | **Angular signals** (`signal`, `computed`) | Wizard: `PlanWizardStateService`; auth: `AuthService` signals |
| Global store | **@ngrx/signals** | `core/store/app.store.ts` — **starter only**; theme actually uses `ThemeService` |
| Animations | **@angular/animations** (wizard route transitions), **GSAP** (landing) | `plan-wizard-shell` animations; `core/animations/gsap.utils.ts` |
| Forms | Reactive forms | Auth screens |
| Auth tokens | **Access token in memory**, refresh in localStorage/sessionStorage | `TokenService` |
| API base URL | `environment.apiUrl` | Dev: `https://localhost:5001/api`; prod: `https://api.hafizun.com/api` |

### Path aliases

```text
@core/*     → src/app/core/*
@shared/*   → src/app/shared/*
@features/* → src/app/features/*
@env/*      → src/environments/*
```

### Bootstrap (`app.config.ts`)

- `APP_INITIALIZER` → `AuthService.initSession()` (silent refresh if refresh token exists, no access token in memory).
- HTTP interceptors: `authInterceptor`, then `errorInterceptor`.
- Animations enabled globally.

---

## 3) Current Folder / Feature Structure

```text
src/app/
├── app.component.*          # Root: router-outlet + toast container + custom scrollbar
├── app.config.ts
├── app.routes.ts            # Top-level route map
├── core/
│   ├── animations/          # GSAP helpers
│   ├── axios/               # Axios instance + RxJS wrapper (limited use)
│   ├── guards/              # authGuard, authChildGuard, authMatchGuard, guestChildGuard
│   ├── http/                # ApiService, auth + error interceptors
│   ├── layout/              # dashboard-layout, header, sidebar, bottom-nav
│   ├── services/            # auth, token, theme, toast, user-profile
│   └── store/               # AppStore (NgRx signals example)
├── features/
│   ├── auth/                # login, register, forgot/reset password, check-email, email-confirmed
│   ├── hello/               # landing + presentational sections
│   ├── plans/               # ★ plan wizard (routes, models, services, components)
│   ├── today/, progress/, tarteel/, profile/, session-setup/
│   ├── manage-plans/, plans/  # dashboard placeholders (different from /plans/create wizard)
│   ├── not-found/, server-error/, maintenance/
│   └── ...
└── shared/
    ├── components/          # e.g. toast-container
    ├── models/              # api-response, auth.model, profile.model
    └── validators/          # password validators
```

### Placement rules (enforced by team convention)

- **One feature only** → `features/[name]/`
- **Two+ features** → `shared/`
- **App-wide singletons** → `core/`
- Large views → split under `features/[name]/components/` (see landing, plans wizard).

---

## 4) Routing Map

### Top-level (`app.routes.ts`)

| Path | Guard | Loads |
|------|-------|--------|
| `''` | — | `landingRoutes` → `LandingComponent` at `/` |
| `auth` | guest on layout children | `authRoutes` |
| `plans` | `authMatchGuard` | `plansRoutes` (wizard) |
| `app` | `authGuard` + `authChildGuard` | `DashboardLayoutComponent` + child routes |
| `server-error` | — | `ServerErrorComponent` |
| `maintenance` | — | `MaintenanceComponent` |
| `not-found` | — | `NotFoundComponent` |
| `**` | — | `NotFoundComponent` |

### Auth (`features/auth/auth.routes.ts`)

| Path | Component |
|------|-----------|
| `/auth/email-confirmed` | `EmailConfirmedComponent` (outside auth layout) |
| `/auth/login` | `LoginComponent` |
| `/auth/register` | `RegisterComponent` (also handles `?code=` Google exchange → `/plans/create/goal`) |
| `/auth/check-email` | `CheckEmailComponent` |
| `/auth/forgot-password` | `ForgotPasswordComponent` |
| `/auth/reset-password` | `ResetPasswordComponent` |
| `/auth` | redirect → `login` |

**Login redirect:** `returnUrl` query param, default `/app/today`. Email flows link with `returnUrl=/plans/create/goal`.

### Plan wizard (`features/plans/plans.routes.ts`)

Parent: **`/plans/create`** → `PlanWizardShellComponent` (shell + stepper + outlet).

| Child path | Component | URL |
|------------|-----------|-----|
| `goal` | `GoalSelectionComponent` | `/plans/create/goal` |
| `rhythm` | `WeeklyRhythmComponent` | `/plans/create/rhythm` |
| `pace` | `SessionPaceComponent` | `/plans/create/pace` |
| `previous-memorization` | `PreviousMemorizationComponent` | `/plans/create/previous-memorization` |
| `` | redirect | → `goal` |

There is **no** separate `/summary` route; success UI is embedded in `SessionPaceComponent` and `PreviousMemorizationComponent`.

### Dashboard (`/app/*`)

| Path | Component | Status |
|------|-----------|--------|
| `/app/today` | `TodayComponent` | Placeholder |
| `/app/plans` | `PlansComponent` | Placeholder |
| `/app/manage-plans` | `ManagePlansComponent` | Placeholder |
| `/app/tarteel` | `TarteelComponent` | Placeholder |
| `/app/progress` | `ProgressComponent` | Placeholder |
| `/app/profile` | `ProfileComponent` | **Implemented** on `feature/profile` branch (full settings UI, profile API, avatar upload); placeholder on other branches |
| `/app/session-setup` | `SessionSetupComponent` | Placeholder |
| `/app` | redirect | → `today` |

### Error routes referenced but missing

- `errorInterceptor` and Axios redirect navigate to **`/forbidden`** on 403 — **no route defined** in `app.routes.ts` (falls through to wildcard not-found unless added).

---

## 5) Design System and Non-Negotiable UI Rules

**Full spec:** `.agents/AGENTS.md`. Below is the operational summary for agents.

### Brand & color (must not introduce random blues/greens/reds)

| Token | Hex | Usage |
|-------|-----|--------|
| Marble | `#faf9f5` | Light backgrounds |
| Kiswah | `#0d0d0d` | Dark base |
| Charcoal | `#1a1a1a` | Light-mode text / dark surfaces |
| Gold | `#cfa83c` | Primary accent |
| Gold light | `#f3e5ab` | Secondary accent |
| Gold dark | `#aa7c11` | Hover/contrast |

Tailwind extensions: `marble`, `kiswah`, `gold`, `charcoal` in `tailwind.config.js`. DaisyUI themes: **`light`** and **`dark`** only.

### RTL & typography

- `index.html`: `lang="ar"` `dir="rtl"`.
- UI: **Cairo** (global override in `styles.css`).
- Qur'an text: **Amiri** via `.font-quran`, `.font-arabic`, `.font-amiri`.

### Strict prohibitions

- **No emojis** in UI.
- **SVG icons only** (inline or components).
- **No Qur'anic ayah text inside image assets** — render as HTML text with Amiri.
- **Dual theme mandatory** for every new/changed surface: light + dark via `[data-theme="light"|"dark"]` on `document.documentElement` (`ThemeService`).
- In **component CSS**, use `:host-context([data-theme="dark"])` (or light); global rules in `styles.css` use `[data-theme="dark"] ...`.
- Utility classes: `.theme-text`, `.theme-text-muted`, CSS variables under `:root` / `[data-theme="dark"]` in `styles.css`.

### Layout & UX

- **Mobile-first**; min touch target **48×48px**.
- **Mobile:** bottom nav + center FAB (`bottom-nav.component.html` → `/app/session-setup`).
- **Desktop:** right sidebar (`sidebar.component.html`).
- Premium patterns: glassmorphism, gold glows, bento grids (landing), bottom-sheet modals on mobile where applicable.

### Component architecture

- No monolithic feature templates; orchestrator + presentational children.
- Scoped component CSS; shared structural styles in `styles.css`.
- Post-change QA checklist in AGENTS.md §11 (theme toggle, states, responsive).

---

## 6) Plan Creation Wizard Overview

### Purpose

Collect plan name + goal type + schedule + pace + (optional) prior memorization / custom memorization scope, then **POST** a normalized payload to **`POST /api/plans`**.

### Wizard shell

- **Component:** `PlanWizardShellComponent` (`features/plans/components/plan-wizard-shell/`).
- **Responsibilities:** Header (back, logo, stepper, theme toggle), animated `<router-outlet>`, footer, hosts `CustomGoalDialogComponent` when overlay open.
- **State:** Injects `PlanWizardStateService`, `ThemeService`.
- **Animations:** `routeAnimations` trigger keyed by `routeAnimationValue()` (1–4) on forward/back navigation.

### Logical steps vs routes

| Step # | Arabic label (stepper) | Route segment | Component |
|--------|------------------------|---------------|-----------|
| 1 | الهدف | `goal` | `GoalSelectionComponent` |
| 2 | الأيام | `rhythm` | `WeeklyRhythmComponent` |
| 3 | المقدار | `pace` | `SessionPaceComponent` |
| 4 | المراجعة | `previous-memorization` | `PreviousMemorizationComponent` |

Stepper **visibility is conditional** (see §8): review-only hides steps 2–3; complete-quran hides step 4 connector and submits from pace.

### Navigation flow (implemented)

```text
goal ──review-only──► previous-memorization ──submit──► success inline
  │
  ├── complete-quran / juz-amma / custom ──► rhythm ──► pace
  │                                              │
  │                    complete-quran ──submit───┤ (skips previous-memorization)
  │                    other goals ──────────────┴──► previous-memorization ──submit──► success inline
```

- **Goal step:** `GoalSelectionComponent.goNext()` branches on `review-only`.
- **Pace step:** `SessionPaceComponent.goNext()` calls `onSubmit()` when `goal === 'complete-quran'`, else goes to `previous-memorization`.
- **Shell back button:** Special case from `previous-memorization` + `review-only` → `goal`; else → `pace`.

### Supporting components (wizard)

| Component | Role |
|-----------|------|
| `CustomGoalDialogComponent` | Full-screen overlay for `custom` goal selections (surah/juz/page range) |
| `SurahSelectorComponent` | Searchable surah picker (Arabic normalization) |
| `PageRangeFormComponent` | Pages 1–604, duplicate detection vs existing items |
| `PlanScheduleGuidanceComponent` | Reusable floating schedule guidance panel for Step 2 (`/rhythm`) & Step 3 (`/pace`) |

### Floating Schedule Guidance (`PlanScheduleGuidanceComponent`)

- **Location:** `src/app/features/plans/components/plan-schedule-guidance/`
- **Render Host & Layout Architecture:**
  - Rendered inside `PlanWizardShellComponent` directly inside `main.w-full.max-w-7xl.relative`.
  - **Desktop ($\ge 1024\text{px}$):** Positioned with `lg:absolute lg:top-0 lg:left-0 lg:w-[280px] xl:w-[310px] z-30`. Anchored in the dedicated left visual margin created by setting the router-outlet wrapper to `max-w-3xl mx-auto` within the `max-w-7xl` shell container, providing a clear 40–80px visual gap from the centered step heading.
  - **Tablet & Mobile ($< 1024\text{px}$):** Renders in-flow at the top of the step content area (`w-full max-w-md mx-auto mb-6 relative z-20`), sitting above the step title area without obscuring headings, cards, or action controls.
- **Status:** **Implemented**
- **Strict Visibility Rules:** Shown ONLY when all conditions below are true:
  1. Active wizard step is Step 2 (`/rhythm`) or Step 3 (`/pace`).
  2. At least one practice day is selected (`practiceDays.length > 0`).
  3. A valid pages-per-session value is selected (`isPaceValid` is true, range 1–20 pages).
  4. Goal is a memorization goal (`complete-quran`, `juz-amma`, `custom`), **never** `review-only`.
  5. Total target page count can be accurately resolved.
  6. Guidance has not been dismissed for current input state.
- **Target Page Resolution:**
  - `complete-quran`: 604 pages.
  - `juz-amma`: 23 pages (Juz 30 range 582–604 resolved from metadata).
  - `custom`: unique page count computed across `customGoalSelections` with page range deduplication (`Set<number>`).
- **Calculation Formulas:**
  - `totalSessions` = $\lceil \text{totalTargetPages} / \text{pagesPerSession} \rceil$
  - `sessionsPerWeek` = `selectedDaysCount`
  - `estimatedWeeks` = $\lceil \text{totalSessions} / \text{selectedDaysCount} \rceil$
- **Copy & Formatting Rules:**
  - **Title:** Exactly `"تقدير مبدئي لخطة الحفظ"`.
  - **Body Template:** `"ستنهي خطتك خلال {sessionsText} في حوالي {weeksText}."` (or `"بهذه الوتيرة ستنهي خطتك في نحو {sessionsText} خلال {weeksText}."`).
  - **Arabic Pluralization:**
    - Sessions: `1` $\rightarrow$ `"جلسة واحدة"`, `2` $\rightarrow$ `"جلستين"`, `3–10` $\rightarrow$ `"{count} جلسات"`, $>10$ $\rightarrow$ `"{count} جلسة"`.
    - Weeks: `1` $\rightarrow$ `"أسبوع واحد"`, `2` $\rightarrow$ `"أسبوعين"`, `3–10` $\rightarrow$ `"{count} أسابيع"`, $>10$ $\rightarrow$ `"{count} أسبوعاً"`.
  - **No Advisory Copy:** All extra advice/CTA copy ("يمكنك زيادة الأيام...") has been removed to keep the card compact, readable, and non-intrusive.
- **Dismiss/Reopen Behavior:** Accessible close button stores an in-memory input state key (`dismissedKey`). Changing selected days, pages per session, or goal automatically invalidates the key and re-opens the updated suggestion.
- **Backend Alignment Note:** Presentational wording uses explicit approximate Arabic copy ("تقدير مبدئي لخطة الحفظ", "حوالي") to present the estimate as an onboarding hint rather than a fixed backend schedule contract.

### Persistence through the flow

- **`PlanWizardStateService`** holds draft in a **`signal`**, mirrored to **`sessionStorage`** key `hafzein_plan_wizard_draft`.
- Quran lists: loaded once via `QuranMetadataService.getQuranMetadata()` → `GET quran/metadata`, mapped to `juzList` / `surahList` signals.

### Backend submission

- **`PlanService.createPlan()`** → `ApiService.post('plans', payload)`.
- Payload built by **`PlanWizardStateService.generatePlanRequest()`** → `CreatePlanRequest`.
- Success handling in pace/previous-memorization: read `ApiResponse<CreatePlanResponse>` (`planId`, `sessionCount`, `reviewTaskCount`), show inline success, **`exitWizard()`** calls `resetWizard()` and navigates to `/app/manage-plans` (or `/app/plans` if no id).

---

## 7) Plan Wizard State Model

**Types:** `src/app/features/plans/models/plan-wizard.models.ts`  
**Service:** `src/app/features/plans/services/plan-wizard-state.service.ts`

### `PlanWizardDraft` fields

| Field | Type | Meaning |
|-------|------|---------|
| `planName` | `string` | Required, trimmed, max 200 chars |
| `goal` | `PlanGoal \| null` | `'complete-quran' \| 'juz-amma' \| 'review-only' \| 'custom'` |
| `practiceDays` | `string[]` | English day names: `'Saturday'` … `'Friday'` (labels shown in Arabic) |
| `pagesPerSession` | `number \| null` | Preset 1/2/3, or **`0` = custom** |
| `customPagesValue` | `number \| null` | Used when `pagesPerSession === 0`; valid range 1–20 |
| `previousMemorization` | `QuranSelectionItem[]` | Prior hifz → maps to **review** arrays in API (except complete-quran) |
| `customGoalSelections` | `QuranSelectionItem[]` | Custom goal memorization targets |

### `QuranSelectionItem`

- `id`, `type`: `'surah' \| 'juz' \| 'page-range'`
- `name`, `subtitle`, optional `number`, `fromPage`, `toPage`

### Overlay / UI signals (not in draft JSON semantics)

- `customGoalOverlayOpen`: boolean signal on state service
- Component-local: `generationStatus`, drawers, tabs in memorization/custom dialog

### Computed validation

| Computed | Rule |
|----------|------|
| `isGoalValid` | `goal !== null` and valid `planName` |
| `isRhythmValid` | `practiceDays.length > 0` |
| `isPaceValid` | preset selected OR custom with 1–20 pages |
| `formattedPracticeDays` | Arabic joined labels |

**Gap:** `isGoalValid` does **not** require `customGoalSelections.length > 0` for `custom` goal (validation deferred to submit on later step / backend).

### `generatePlanRequest()` mapping (critical)

- **Days:** English names → `memorizationSessionDays` as **0=Sunday … 6=Saturday** (`dayMapping` in service).
- **Pages:** Uses `pagesPerSession`, or `customPagesValue` when `pagesPerSession === 0`; floor default **1** if invalid.
- **`complete-quran`:** `memorizationPageRanges: [{ fromPage: 1, toPage: 604 }]`.
- **`juz-amma`:** `memorizationJuzNumbers: [30]`.
- **`custom`:** items → memorization surah/juz/page-range arrays.
- **`previousMemorization`:** appended to **review** surah/juz/ranges when `goal !== 'complete-quran'`.
- **`review-only`:** no memorization arrays from goal helpers; review content comes from `previousMemorization` only.

---

## 8) Current Supported Goal Types and Conditional Flows

| Goal | Product meaning | Wizard path | Stepper UI | Submit location |
|------|-----------------|-------------|------------|-----------------|
| `complete-quran` | Full mushaf hifz | goal → rhythm → pace → **API** | Steps 1–3 visible; step 4 hidden | `SessionPaceComponent.onSubmit()` |
| `juz-amma` | Juz 30 | goal → rhythm → pace → previous-memorization → **API** | All 4 steps | `PreviousMemorizationComponent` |
| `custom` | User-defined surah/juz/pages | Opens overlay on select; same as juz-amma path | All 4 steps | `PreviousMemorizationComponent` |
| `review-only` | Review existing hifz, no new memorization schedule UI | goal → **skip** rhythm & pace → previous-memorization → **API** | Steps 1 + 2 (labeled المراجعة as step 2) | `PreviousMemorizationComponent` |

### Step skipping (implemented)

- **review-only:** `GoalSelectionComponent` → `/plans/create/previous-memorization`.
- **complete-quran:** `SessionPaceComponent` submits without visiting previous-memorization.
- **Stepper HTML:** `*ngIf` on steps 2–3 when `goal !== 'review-only'`; step 4 hidden for `complete-quran`.

### Custom goal overlay (implemented)

- Selecting `custom` sets goal and opens `customGoalOverlayOpen`.
- Confirm writes `customGoalSelections`; cancel with empty selection clears goal.
- Draft vs confirmed discard confirmation in dialog.

### Not implemented / partial

| Item | Status |
|------|--------|
| Dedicated summary/review step before API | **Not implemented** (success summary only after API) |
| Plan detail page by `planId` | **Not implemented** (navigate to manage-plans stub) |
| Fetch/list plans from API on dashboard | **Not implemented** |
| Backend contract for review-only empty `memorizationSessionDays` | **Needs verification** (frontend skips day validation on submit for review-only; payload may still send default pages count) |

---

## 9) Backend Integration Contracts

### Standard API pattern

- Base: `{environment.apiUrl}/{path}` (no trailing slash on path in `ApiService`).
- Wrapper: `ApiResponse<T>` with `success`, `message`, `data`, optional `errorCode` (`shared/models/api-response.model.ts`).
- Components often check: `res.success === false` and `res?.success ?? res?.isSuccess`.

### Auth

| Concern | Implementation |
|---------|----------------|
| Login/register | `AuthService` → `POST login`, `POST register`, etc. |
| Access token | In-memory only (`TokenService`) |
| Refresh token | localStorage (remember me) or sessionStorage |
| Refresh | `POST refresh` with `{ refreshToken }`; single-flight in `errorInterceptor` + `AuthService.refreshToken()` |
| Bearer header | `authInterceptor` on HttpClient (skips login/register/refresh URLs) |
| Session restore | `APP_INITIALIZER` → `initSession()` |

### Username validation (frontend ↔ backend alignment)

ASP.NET Identity allows these characters in usernames: **upper/lowercase letters, digits, `_`, `-`, `.`, `@`, `+`**.

| Location | Regex | Status |
|----------|-------|--------|
| Register form (`register.component.ts`) | `/^[a-zA-Z0-9_\-.@+]*$/` | **Implemented** — aligned with Identity |
| Profile edit form (`profile.component.html`) | `^[a-zA-Z0-9_\-.@+]*$` (HTML `pattern`) | **Implemented** on `feature/profile` branch |

**Note:** The `@` character in Angular 17+ templates must be escaped as `&#64;` in display text (not in `pattern` attributes) to avoid being parsed as block syntax (`@if`, `@for`).

### Profile API

| Endpoint | Method | Service | Status |
|----------|--------|---------|--------|
| `/api/profile/details` | `GET` | `UserProfileService.fetchProfile()` | **Implemented** (on `feature/profile` branch) |
| `/api/profile/edit` | `PUT` | `UserProfileService.editProfile()` | **Implemented** (on `feature/profile` branch) |
| `/api/profile/image` | `PUT` | `UserProfileService.changeProfilePhoto()` | **Implemented** (on `feature/profile` branch) |

Models: `ViewProfileResponse`, `EditProfileRequest`, `ProfileState` in `shared/models/profile.model.ts`.

### Plan creation

```http
POST /api/plans
Body: CreatePlanRequest (see plan-wizard.models.ts)
Response: ApiResponse<{ planId, sessionCount, reviewTaskCount }>
```

Service: `features/plans/services/plan.service.ts`.

### Quran metadata

```http
GET /api/quran/metadata
Response: QuranMetadataResponse { juzs[], surahs[] }  // typed as direct body, not ApiResponse wrapper — verify backend shape if integration fails
```

Service: `features/plans/services/quran-metadata.service.ts`.

### Error interceptor behavior (HttpClient)

- Auth URLs: errors propagate to components.
- **401:** refresh + retry queue.
- **403:** navigate `/forbidden` (**route missing**).
- **404:** `/not-found`.
- **500:** `/server-error`.
- **503:** `/maintenance`.

### Dual HTTP stack risk

| Client | Used by | Auth |
|--------|---------|------|
| HttpClient + interceptors | Auth, plans, metadata | Full JWT + refresh |
| Axios | Landing health check (hardcoded URL in `landing.component.ts`) | No in-memory token; clears refresh tokens on 401 |

**README.md is partially stale** (claims all API via Axios, wrong default apiUrl, mentions cupcake/corporate themes). **Trust this file and source code** over README for architecture.

---

## 10) Current Plans / Post-Creation Screens

| Screen | Route | Status |
|--------|-------|--------|
| Wizard success (inline) | Still on `/plans/create/pace` or `.../previous-memorization` | **Implemented** — loader copy avoids “AI” wording; uses “يتم الآن تجهيز خطتك” |
| Wizard exit CTA | Button → `/app/manage-plans` | **Implemented** |
| Plans hub (dashboard) | `/app/plans` | **Placeholder** — Arabic message that team will build plan browsing |
| Manage plans | `/app/manage-plans` | **Placeholder** — post-create destination |
| Plan details by ID | — | **Not implemented** |
| Today / session execution | `/app/today`, `/app/session-setup` | **Placeholder** |

---

## 11) Implemented UX Decisions and Product Rules

| Rule | Status | Notes |
|------|--------|-------|
| Plan creation loading state without “AI processing” language | **Implemented** | Generating UI in pace + previous-memorization |
| Goal step still mentions AI in subtitle | **Present in UI** | “بالذكاء الاصطناعي” on goal step — product/marketing copy, not loading state |
| Success summary hides memorization-only fields for `review-only` | **Implemented** | `*ngIf="goal !== 'review-only'"` on days/pages/session counts |
| Stepper hides irrelevant steps per goal | **Implemented** | Shell template |
| complete-quran success summary on pace screen | **Implemented** | Hardcoded goal label “ختم القرآن الكريم” on pace success (correct for that submit path only) |
| previous-memorization success summary | **Implemented** | Dynamic goal label including review-only |
| Review-only skips rhythm/pace | **Implemented** | Navigation + stepper |
| Custom goal via overlay, not a route | **Implemented** | |
| Email/register flows deep-link to wizard | **Implemented** | `returnUrl=/plans/create/goal`, Google register → wizard |
| Footer wizard tagline “رفيقك الذكي” | **Implemented** | Marketing wording in shell footer |
| Dark mode for wizard surfaces | **Implemented** (verify when touching) | Extensive Tailwind `dark:` + theme classes |
| Previous step title for review-only | **Same copy as memorization path** | “ماذا تحفظ حاليًا؟” — may need product copy for review-only (**Partial / UX debt**) |

---

## 12) Known Technical Debt / Risks / Open Questions

### Architecture & docs

- **README vs code:** HTTP primary path is HttpClient, not Axios; environment URLs differ; DaisyUI themes list outdated.
- **`AppStore` vs `ThemeService`:** Duplicate concept of theme; only `ThemeService` is used in production UI.
- **`/forbidden` route missing** while interceptors navigate there.
- **Brand spelling:** Hafizun / Hafzein / حافظين / حافظون mixed across package, storage key, sidebar title.

### Wizard complexity hotspots

- **Conditional routing + fixed 4-step animation indices** — review-only and complete-quran don't align with 4 physical steps; animation order may feel odd.
- **`generatePlanRequest()` for review-only** — may send `pagesCountPerSession: 1` and empty `memorizationSessionDays` if user never visited rhythm/pace (**Backend dependent**).
- **Custom goal** — no front validation that selections exist before leaving goal step.
- **Session-pace success** — only used for complete-quran; duplicated success UI in two components (maintain both when changing summary).
- **Quran metadata** — assume unwrapped JSON; if backend returns `ApiResponse<>` wrapper, mapping will break (**Needs verification**).

### HTTP / auth

- Axios 401 handler wipes refresh tokens but does not use `AuthService` refresh flow.
- Landing health check uses **hardcoded** `http://localhost:5001/api/checkhealth` instead of `environment.apiUrl`.

### Dashboard

- Most `/app/*` feature components are **stubs**; FAB and sidebar imply features not built.
- **Profile** (`/app/profile`) is fully implemented on `feature/profile` branch with settings tabs (display, account, privacy, help), profile API integration (`UserProfileService`), avatar upload, and account editing. On other branches it remains a placeholder.
- No API services yet for listing plans, today tasks, tarteel, progress.

### Validation

- Username validation is now aligned with ASP.NET Identity across register and profile forms. Previous regex (`/^[a-zA-Z0-9_]*$/`) was too restrictive — **resolved**.

### UI / design

- Some wizard/advice panels use **amber** utility colors (aligned with tips, not pure gold palette — acceptable for warnings but review against AGENTS.md strict palette rules).
- `previous-memorization` delete button uses red utilities (destructive action).

### Stale / commented code

- `plans.routes.ts` has commented redirect from `plans` root to `create`.

---

## 13) How to Work Safely in This Codebase

### Before changing the plan wizard

1. Read `plan-wizard.models.ts`, `plan-wizard-state.service.ts` (`generatePlanRequest`, validation computeds).
2. Read `plans.routes.ts` and navigation in all four step components + `plan-wizard-shell` back handler.
3. Read `plan-wizard-shell.component.html` for stepper `*ngIf` rules.
4. If touching custom goal: `custom-goal-dialog.component.ts` + goal selection.

### Do not break

- SessionStorage draft key and shape (users mid-wizard).
- Goal-conditional routes (review-only skip, complete-quran early submit).
- `CreatePlanRequest` field mapping (backend contract).
- Auth guards on `/plans` and `/app`.
- Dual-theme styling on any touched template/CSS.

### After UI changes

- [ ] Run app, open affected route(s).
- [ ] Toggle light/dark (`ThemeService` / header or wizard toggle).
- [ ] Test interactive states: disabled next buttons, loading, success, errors (toast).
- [ ] Mobile width + desktop sidebar layout if dashboard touched.
- [ ] Walk `.agents/AGENTS.md` checklist.

### After routing changes

- [ ] Unauthenticated access to `/plans/create` → login with `returnUrl`.
- [ ] All four wizard URLs still load under shell.
- [ ] `exitWizard()` paths still valid.

### After state / payload changes

- [ ] Test all four `PlanGoal` paths end-to-end against backend (or mock).
- [ ] Reload mid-wizard — sessionStorage restore.
- [ ] `resetWizard()` after success clears storage.

### Integration checks

- [ ] HttpClient calls include Bearer after login.
- [ ] 401 refresh still works on plan create + metadata fetch.
- [ ] Handle both `success` and legacy `isSuccess` if touching response parsing.

---

## 14) Recommended Update Process for This File

This document is a **living** team artifact. Update it in the **same PR/task** when you:

1. Add/remove/rename routes or guards.
2. Change wizard steps, goal types, or `CreatePlanRequest` mapping.
3. Implement or stub new dashboard features (move from Partial → Implemented).
4. Change HTTP/auth strategy (interceptors, env URLs).
5. Discover backend mismatches or new product rules.

**Policy:**

- After any **significant** frontend task, edit `AI_CONTEXT_FRONTEND.md`.
- Use explicit status labels: **Implemented | Partial | Planned | Deprecated | Needs verification | Backend dependent**.
- Add new risks to §12; do not delete resolved risks without noting “Fixed in …” if useful.
- Keep §15 quick reference in sync with renames.

If unsure whether a change is “significant,” update the file anyway — stale context is worse than redundant notes.

---

## 15) Quick Reference (Cheat Sheet)

### Read first

| Topic | Path |
|-------|------|
| Design rules | `.agents/AGENTS.md` |
| Root routes | `src/app/app.routes.ts` |
| Wizard routes | `src/app/features/plans/plans.routes.ts` |
| Wizard state + API mapping | `src/app/features/plans/services/plan-wizard-state.service.ts` |
| Models | `src/app/features/plans/models/plan-wizard.models.ts` |
| Create plan API | `src/app/features/plans/services/plan.service.ts` |
| Auth | `src/app/core/services/auth.service.ts`, `token.service.ts` |
| HTTP | `src/app/core/http/api.service.ts`, interceptors |
| Profile | `src/app/core/services/user-profile.service.ts` |
| Profile models | `src/app/shared/models/profile.model.ts` |
| Theme | `src/app/core/services/theme.service.ts`, `src/styles.css` |

### Key services

- `PlanWizardStateService` — wizard draft + metadata lists
- `PlanService` — POST plans
- `QuranMetadataService` — GET quran/metadata
- `AuthService` / `TokenService` — session
- `ThemeService` — `data-theme` on document
- `ToastService` — user feedback
- `UserProfileService` — profile CRUD + avatar + preferences (on `feature/profile` branch)

### Key routes

```text
/                          Landing
/auth/login                Login
/plans/create/goal         Wizard start (auth)
/plans/create/rhythm       Weekly days
/plans/create/pace         Pages per session
/plans/create/previous-memorization
/app/today                 Dashboard default
/app/manage-plans          Post-wizard navigation (stub)
```

### Key components

- Shell: `PlanWizardShellComponent`
- Steps: `GoalSelectionComponent`, `WeeklyRhythmComponent`, `SessionPaceComponent`, `PreviousMemorizationComponent`
- Guidance: `PlanScheduleGuidanceComponent`
- Overlay: `CustomGoalDialogComponent`
- Pickers: `SurahSelectorComponent`, `PageRangeFormComponent`

### Never violate

- RTL, Cairo/Amiri split, no emojis, no ayah images
- Light + dark together for new UI
- Hafizun gold/marble/kiswah palette (no random Material blues)
- Do not assume README HTTP stack is accurate — use HttpClient pattern for new APIs

### Update this file

**Location:** `AI_CONTEXT_FRONTEND.md` (repository root)

---

*End of context document.*
