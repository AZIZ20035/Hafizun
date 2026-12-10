# Hafizen Frontend — AI & Team Project Context

**Purpose:** Primary onboarding reference for AI agents and senior contributors. Read this before changing routing, the plan wizard, recitation engine, auth, plan details, review workflows, or dashboard features.

**Canonical design rules:** `.agents/AGENTS.md` (summarized in §5; do not contradict it).

**Last aligned with codebase:** August 2026 (Angular 18 standalone app, `hafizun-frontend`).

---

## 1) Project Overview

### What this frontend is

**Hafizen** (Arabic: حافظين; package name `hafizun-frontend`) is an Arabic-first, RTL web application for Qur'an memorization (*hifz*), scheduled review, live voice recitation scoring (*tarteel*), progress analytics, and guided practice. The UI delivers a modern, premium Islamic product aesthetic (gold/marble/kiswah palette, glass surfaces, ambient lighting glows, micro-animations, and typography tailored for Arabic and Qur'anic text).

*Note: Some internal identifiers and sessionStorage keys use historical/variant spellings (e.g. `hafzein_plan_wizard_draft`, repository name `Hafizun-FrontEnd`). The public branding across UI, landing, and layout is standardized as **حافظين** (Hafizen).*

### Product intent (user/business)

- Help users **create and edit personalized memorization plans** (goal, weekly days, pages per session, prior memorization / review scope).
- Enforce an authenticated **plan selection gate** (`/app/select-plan` or `/app/no-plans`) before entering the authenticated dashboard shell.
- Provide a feature-rich **daily task dashboard (`/app/today`)** powered by active plan context with near/far review task streams, up-next spotlight, and celebratory completion banners.
- Provide an immersive, distraction-free **live recitation portal (`/session`)** utilizing Web Audio API capture, Float32 audio streaming, and real-time SignalR word-by-word evaluation.
- Present a rich **post-recitation summary screen (`/app/session-summary`)** with accuracy breakdowns, AI coach feedback notes, and word-by-word attention cards without mock fallbacks.
- Provide deep **plan management and analytics (`/app/plans`, `/app/plans/:planId`)** including search, filtering, pagination, timeline sessions, and plan deletion.
- Support detailed **memorization session inspection (`/app/plans/:planId/sessions/:sessionId`)** with page breakdown, lazy mutashabihat, and verse statistics.
- Support comprehensive **review task inspection (`/app/plans/:planId/review-tasks/:taskId`)** with tiered mistake filtering, cross-plan occurrence scoping, before/after improvement comparisons, and mutashabihat analysis.
- Provide a dedicated **sessions history log (`/app/plans/:planId/sessions-history`)** with infinite scrolling, type filtering (memorization vs. review), sort options, and accurate navigation to task reports.
- Deliver automated **weekly reflection reports and accuracy analytics (`/app/plans/:planId/reflection-report`, `/app/progress`)** featuring dual RTL SVG accuracy trend charts.
- Offer **focus areas and mistake tracking (`/app/plans/:planId/focus-areas`)** aggregating errors across completed tasks.
- Offer **profile management (`/app/profile`)**, **onboarding coachmark tours (`/app/guide`)**, and **internal help (`/app/faq`)**.
- Marketing landing page (`/`) with GSAP hero animations, bento feature grids, interactive recitation preview, and landing FAQs.

### Primary user journeys (current implementation status)

| Journey | Status | Entry / Route | Notes |
|---------|--------|---------------|-------|
| Discover product | **Implemented** (marketing) | `/` → `LandingComponent` | GSAP hero, bento grid, interactive recitation demo |
| Register / login / email confirm | **Implemented** | `/auth/*` | Bearer token auth, refresh rotation, password reset |
| Post-login plan selection gate | **Implemented** | `/app/select-plan`, `/app/no-plans` | Enforced before accessing `/app/*` dashboard routes |
| Create memorization plan (wizard) | **Implemented** (core flow) | `/plans/create/*` (auth required) | 4-step wizard with conditional flows (`PlanWizardStateService`) |
| Edit existing plan (wizard) | **Implemented** | `/plans/edit/:planId/*` (auth required) | Pre-populated wizard draft updating existing plan |
| Daily review & task execution | **Implemented** | `/app/today` | Active plan tasks, spotlight, goal banner, task start |
| Live recitation session (*tarteel*) | **Implemented** | `/app/session-setup` → `/session` | AudioWorklet capture, SignalR hub streaming, live mushaf |
| Post-recitation session summary | **Implemented** | `/app/session-summary` | Real backend stats, AI coach feedback, word attention |
| Plans dashboard & catalog | **Implemented** | `/app/plans`, `/app/plans/:planId` | Paged grid, status filters, timeline, deletion modal |
| Memorization session details | **Implemented** | `/app/plans/:planId/sessions/:sessionId` | Page breakdown, lazy mutashabihat, recitation result |
| Review task details & mistakes | **Implemented** | `/app/plans/:planId/review-tasks/:taskId` | Tiered mistake filters, before/after diff, mutashabihat |
| Plan sessions history | **Implemented** | `/app/plans/:planId/sessions-history` | Infinite scroll history, type filter, search, exact task routing |
| Weekly reflection report & charts | **Implemented** | `/app/plans/:planId/reflection-report`, `/app/progress` | Weekly AI advice, dual SVG trend charts (sessions vs. revisions) |
| Focus areas & mistake aggregation | **Implemented** | `/app/plans/:planId/focus-areas` | Plan-wide mistake counts, error categories, page breakdowns |
| User profile & settings | **Implemented** | `/app/profile` | Display preferences, avatar upload, password change |
| Interactive guide / coachmark tour | **Implemented** | `/app/guide` | Triggers tour and redirects to `/app/today` |
| In-app FAQ & help center | **Implemented** | `/app/faq` | Searchable accordion help questions |

### Major frontend domains

| Domain | Location | Notes |
|--------|----------|--------|
| Marketing / landing | `src/app/features/hello/` | GSAP hero, bento grids, interactive preview, landing FAQs |
| Auth | `src/app/features/auth/` | Login, register, email confirm, password reset |
| Plan creation & edit wizard | `src/app/features/plans/` | 4-step wizard supporting Create & Edit modes (`PlanWizardStateService`) |
| Plans catalog & details | `src/app/features/plans/` | Paged catalog (`PlansComponent`), details timeline & deletion (`PlanDetailsComponent`) |
| Memorization session details | `src/app/features/plans/session-details/` | Single memorization session details, lazy mutashabihat, recitation results |
| Review task details & mistakes | `src/app/features/plans/review-task-details/` | Review task details, tiered mistakes explorer, before/after comparison |
| Shared completed session view | `src/app/features/plans/components/completed-session-view/` | Shared presentational view for completed memorization and review tasks |
| Sessions history log | `src/app/features/plans/sessions-history/` | Paginated/infinite-scroll history of completed sessions with exact report routing |
| Reflection reports & analytics | `src/app/features/plans/reflection-report/` | Weekly reflection report, AI advice, dual SVG accuracy trend charts |
| Focus areas tracking | `src/app/features/plans/focus-areas/` | Cross-task mistake analysis, error categories (wrong, missing, extra) |
| Post-session summary | `src/app/features/session-summary/` | Real-time post-recitation summary, AI coach feedback, attention words, confetti |
| Active plan gate | `src/app/features/{select-plan,no-plans}/` | Fullscreen post-login selection gate before dashboard entry |
| Today / daily tasks | `src/app/features/today/` | Active plan tasks, daily goal banner, spotlight, filters, task execution |
| Recitation & audio engine | `src/app/features/{session-setup,tarteel}/`, `core/services/` | AudioWorklet mic capture, SignalR hub, live mushaf evaluation |
| Profile & account | `src/app/features/profile/` | Tabbed settings (display, account, privacy, help), avatar upload |
| Global infrastructure | `src/app/core/` | HTTP interceptors, auth guards, plan-context guards, theme, toast, audio, hub, sidebar |
| Shared UI/models | `src/app/shared/` | Toast container, modal dialogs, FAQ content, API models |

---

## 2) Frontend Tech Stack

Specific to **this** repo (not generic Angular guidance).

| Area | Choice | Where / how |
|------|--------|-------------|
| Framework | **Angular 18** | Standalone components, lazy routes, `provideRouter`, `provideHttpClient` |
| Language | **TypeScript 5.5** | `strict: true`, path aliases in `tsconfig.json` |
| Styling | **Tailwind CSS 3** + **DaisyUI 4** | `tailwind.config.js`, `src/styles.css` |
| Fonts | **Cairo** (UI, `@fontsource/cairo`), **Amiri** (Qur'an text), **surah-name-v2-icon / quran-common** (surah/juz calligraphy) |
| Real-time WebSocket | **@microsoft/signalr** | `RecitationHubService` (`/hubs/recitation`) with automatic reconnect & JWT negotiate |
| Audio Capture & DSP | **Web Audio API + AudioWorklet** | `RecitationAudioService`, `pcm-processor.worklet.ts` (16 kHz mono Float32 chunks) |
| HTTP (primary) | **Angular `HttpClient`** | `ApiService` + `authInterceptor` + `errorInterceptor` in `app.config.ts` |
| HTTP (secondary) | **Axios** | `core/axios/` — used mainly by **landing** health check |
| State Management | **Angular signals** (`signal`, `computed`, `effect`) | Wizard state, active plan state, auth state, profile state, sidebar state |
| Global store | **@ngrx/signals** | `core/store/app.store.ts` — starter only; features use dedicated signal services |
| Data Visualizations | **Custom SVG charts** | Dual RTL line/area accuracy charts in `ReflectionReportComponent` (no heavy chart library) |
| Animations | **@angular/animations** (wizard transitions), **GSAP** (landing), Canvas confetti | `plan-wizard-shell` animations; `core/animations/gsap.utils.ts`; `ConfettiCanvasComponent` |
| Forms | Reactive forms & Template-driven forms | Auth screens, plan search/filters, profile settings, session setup |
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

- `APP_INITIALIZER` → `AuthService.initSession()` (silent token refresh on boot if refresh token exists).
- HTTP interceptors: `authInterceptor` (attaches Bearer token), then `errorInterceptor` (handles 401 refresh queue, error redirects).
- Animations enabled globally (`provideAnimationsAsync`).

---

## 3) Current Folder / Feature Structure

```text
src/app/
├── app.component.*          # Root: router-outlet + toast container + custom scrollbar
├── app.config.ts
├── app.routes.ts            # Top-level route map & guards
├── core/
│   ├── animations/          # GSAP helpers & easing definitions
│   ├── axios/               # Axios instance (landing health check)
│   ├── guards/              # authGuard, authChildGuard, authMatchGuard, planContextGuard, planContextChildGuard
│   ├── http/                # ApiService, authInterceptor, errorInterceptor
│   ├── layout/              # dashboard-layout, header, sidebar, bottom-nav
│   └── services/            # auth, token, theme, toast, user-profile, active-plan, sidebar,
│                            # recitation-session, recitation-api, recitation-hub, recitation-audio, quran-data
├── features/
│   ├── auth/                # login, register, forgot/reset password, check-email, email-confirmed
│   ├── hello/               # landing page + presentational sections (hero, features, bento, preview, faq)
│   ├── select-plan/         # Post-login fullscreen plan selector gate
│   ├── no-plans/            # Empty state for users with no plans created
│   ├── plans/               # Plan wizard, plans catalog, details, reports, and history
│   │   ├── components/      # completed-session-view, plan-wizard-shell, goal-selection, weekly-rhythm, session-pace, etc.
│   │   ├── plan-details/    # Plan details screen with timeline, review task buckets, edit CTA, delete modal
│   │   ├── session-details/ # Memorization session details: page breakdown, lazy mutashabihat, Quran text & statistics
│   │   ├── review-task-details/ # Review task details: tiered mistakes explorer, before/after diff, mutashabihat
│   │   ├── sessions-history/    # Infinite-scroll / paginated completed sessions log with exact routing
│   │   ├── reflection-report/   # Weekly reflection report, AI advice, dual SVG trend charts
│   │   ├── focus-areas/         # Cross-task mistake analysis and error category tracking
│   │   ├── models/          # plan.models.ts, plan-wizard.models.ts, mutashabihat.models.ts, reflection-report.models.ts
│   │   ├── services/        # plan.service.ts, plan-wizard-state.service.ts, quran-metadata.service.ts, mutashabihat.service.ts
│   │   └── utils/           # plan-estimate.util.ts, egypt-date.util.ts
│   ├── today/               # Daily tasks dashboard (spotlight, near/far filters, goal banner, sticky bar)
│   ├── session-setup/       # Recitation setup (surah/juz selection, range pickers, mic test modal, backend handshake)
│   ├── tarteel/             # Fullscreen live recitation portal (mushaf view, word evaluation, ASR captions, notes sheet)
│   ├── session-summary/     # Post-session summary (accuracy hero, AI coach notes, attention words, confetti, share modal)
│   ├── profile/             # User settings (display, account, privacy, FAQ help), avatar upload
│   ├── onboarding/          # Interactive guide and coachmark tour launcher
│   ├── internal-faq/        # Dedicated in-app FAQ accordion page
│   └── not-found/, server-error/, maintenance/
└── shared/
    ├── components/          # toast-container, faq-content, etc.
    ├── models/              # api-response, auth.model, profile.model
    └── validators/          # password validators, username rules
```

### Placement rules (enforced by team convention)

- **One feature only** → `features/[name]/`
- **Two+ features** → `shared/`
- **App-wide singletons** → `core/`
- Large views → split into orchestrator + presentational components under `features/[name]/components/`.

---

## 4) Routing Map

### Top-level (`app.routes.ts`)

| Path | Guard | Loads | Description |
|------|-------|-------|-------------|
| `''` | — | `landingRoutes` | Landing marketing page |
| `auth` | guest on layout children | `authRoutes` | Login, register, password recovery |
| `plans` | `authMatchGuard` | `plansRoutes` | Wizard parent: `/plans/create/*` and `/plans/edit/:planId/*` |
| `app/select-plan` | `authGuard` | `SelectPlanComponent` | Fullscreen plan picker gate (no dashboard chrome) |
| `app/no-plans` | `authGuard` | `NoPlansComponent` | Zero-plans gate (redirects to wizard create) |
| `session` | `authGuard` | `TarteelComponent` | Fullscreen immersive live recitation portal |
| `app` | `authGuard` + `planContextGuard`, `authChildGuard` + `planContextChildGuard` | `DashboardLayoutComponent` | Authenticated dashboard shell + child routes |
| `server-error` | — | `ServerErrorComponent` | 500 server error screen |
| `maintenance` | — | `MaintenanceComponent` | 503 maintenance screen |
| `not-found` | — | `NotFoundComponent` | 404 screen |
| `**` | — | `NotFoundComponent` | Wildcard fallback |

### Dashboard Child Routes (`/app/*`)

Protected by `authGuard` AND `planContextGuard` (verifies an active plan has been picked this session):

| Path | Component | Status | Description |
|------|-----------|--------|-------------|
| `/app/today` | `TodayComponent` | **Implemented** | Main task dashboard: spotlight, near/far review streams, task launch |
| `/app/plans` | `PlansComponent` | **Implemented** | Plans catalog: search, status filter, pagination, progress bars |
| `/app/plans/:planId` | `PlanDetailsComponent` | **Implemented** | Plan details: progress ring, session timeline, review tasks, edit/delete |
| `/app/plans/:planId/sessions/:sessionId` | `SessionDetailsComponent` | **Implemented** | Memorization session details: page breakdown, lazy mutashabihat, recitation results |
| `/app/plans/:planId/review-tasks/:taskId` | `ReviewTaskDetailsComponent` | **Implemented** | Review task details: tiered mistakes explorer, before/after diff, mutashabihat |
| `/app/plans/:planId/sessions-history` | `SessionsHistoryComponent` | **Implemented** | Infinite scroll session history, type filters, search, exact task routing |
| `/app/plans/:planId/reflection-report` | `ReflectionReportComponent` | **Implemented** | Weekly AI reflection report, advice, dual SVG accuracy trend charts |
| `/app/plans/:planId/focus-areas` | `FocusAreasComponent` | **Implemented** | Mistake analysis by category (wrong pronunciation, missing, extra words) |
| `/app/manage-plans` | redirect | **Implemented** | Redirects to `/app/plans` |
| `/app/progress` | `ReflectionReportComponent` | **Implemented** | Progress analytics & weekly reflection report |
| `/app/session-setup` | `SessionSetupComponent` | **Implemented** | Surah/juz picker, verse range config, mic check modal |
| `/app/session-summary` | `SessionSummaryComponent` | **Implemented** | Post-recitation summary: AI coach notes, attention words, share modal |
| `/app/tarteel` | redirect | **Implemented** | Redirects to `/app/session-setup` |
| `/app/profile` | `ProfileComponent` | **Implemented** | Account settings, display prefs, avatar upload, password change |
| `/app/guide` | `OnboardingComponent` | **Implemented** | Triggers coachmark tour and redirects to `/app/today` |
| `/app/faq` | `InternalFaqComponent` | **Implemented** | In-app help & FAQ accordion |
| `/app` | redirect | **Implemented** | Redirects to `/app/today` |

### Plan Wizard Routes (`features/plans/plans.routes.ts`)

Parent route: **`/plans`** (protected by `authMatchGuard`).

| Route Path | Mode | Shell Component | Child Segments |
|------------|------|-----------------|----------------|
| `/plans/create` | Create | `PlanWizardShellComponent` | `goal`, `rhythm`, `pace`, `previous-memorization` |
| `/plans/edit/:planId` | Edit | `PlanWizardShellComponent` | `goal`, `rhythm`, `pace`, `previous-memorization` |

---

## 5) Design System and Non-Negotiable UI Rules

**Full spec:** `.agents/AGENTS.md`. Below is the operational summary for agents.

### Brand & color palette

| Token | Hex | Usage |
|-------|-----|--------|
| Marble | `#faf9f5` | Light backgrounds |
| Kiswah | `#0d0d0d` | Dark base surfaces |
| Charcoal | `#1a1a1a` | Light-mode text / dark surface contrast |
| Gold | `#cfa83c` | Primary accent, active indicators, borders |
| Gold light | `#f3e5ab` | Secondary accent, badges |
| Gold dark | `#aa7c11` | Hover states, active borders |

Tailwind extensions: `marble`, `kiswah`, `gold`, `charcoal` in `tailwind.config.js`. DaisyUI themes: **`light`** and **`dark`** only.

### RTL & typography

- `index.html`: `lang="ar"` `dir="rtl"`.
- UI: **Cairo** (global override in `styles.css`).
- Qur'an text: **Amiri** via `.font-quran`, `.font-arabic`, `.font-amiri`.
- Surah & Juz glyphs: `.font-surah-icon` (`surah001` .. `surah114`), `.font-quran-common` (`juz001` .. `juz030`).

### Strict prohibitions

- **No emojis** in production UI. Use vector SVGs or Lucide icons exclusively.
- **SVG icons only** (inline or components).
- **No Qur'anic ayah text inside image assets** — render as HTML text with Amiri font.
- **Dual theme mandatory** for every new/changed surface: light + dark via `[data-theme="light"|"dark"]` on `document.documentElement` (`ThemeService`).
- In **component CSS**, use `:host-context([data-theme="dark"])` (or light); global rules in `styles.css` use `[data-theme="dark"] ...`.

### Layout & UX

- **Mobile-first**; min touch target **48×48px**.
- **Mobile:** bottom navigation bar + center FAB (`bottom-nav.component.html` → `/app/session-setup`).
- **Desktop:** right-hand sidebar (`sidebar.component.html`).
- **Fullscreen portal:** `/session` removes all dashboard chrome for immersion during recitation.

---

## 6) Plan Creation & Edit Wizard

### Purpose

Collect or update plan name, goal type, practice days, pace, and prior memorization scope, then persist via `POST /api/plans` (create) or `PUT /api/plans/{id}` (edit).

### Architecture & Modes

- **State Service:** `PlanWizardStateService` (`src/app/features/plans/services/plan-wizard-state.service.ts`).
- **Signals:**
  - `mode`: `'create' | 'edit'`
  - `editingPlanId`: `string | null`
  - `draft`: `PlanWizardDraft` (synced to `sessionStorage` key `hafzein_plan_wizard_draft`)
- **Initialization in Edit Mode:** When navigating to `/plans/edit/:planId`, the shell/service calls `initEditMode(planId)`, fetches details from `PlanService.getPlanById(id)`, pre-populates the draft signal, and sets `mode = 'edit'`.
- **Submission:**
  - Create mode: `PlanService.createPlan(payload)` → `POST /api/plans`.
  - Edit mode: `PlanService.editPlan(id, payload)` → `PUT /api/plans/{id}`.

### Steps & Conditional Flows

| Step # | Route Segment | Component | Behavior |
|--------|---------------|-----------|----------|
| 1 | `goal` | `GoalSelectionComponent` | Plan name + Goal selection (`complete-quran`, `juz-amma`, `custom`, `review-only`). Custom goal triggers overlay dialog. `review-only` skips steps 2–3 directly to step 4. |
| 2 | `rhythm` | `WeeklyRhythmComponent` | Day selector (Saturday..Friday) with floating schedule guidance panel. |
| 3 | `pace` | `SessionPaceComponent` | Pages per session (preset 1/2/3 or custom 1–20). For `complete-quran`, submits directly from this step. |
| 4 | `previous-memorization` | `PreviousMemorizationComponent` | Surah/Juz/Page range selector for prior memorized portions. Submits for `juz-amma`, `custom`, and `review-only`. |

---

## 7) Active Plan Gate & Session Context

### Why it exists

Users can have multiple memorization plans. The dashboard requires an active plan context to show today's tasks, review queues, and recitation targets.

### Mechanism

1. **`ActivePlanService`** (`src/app/core/services/active-plan.service.ts`):
   - Stores `currentPlanId` and `currentPlanName` in memory + `sessionStorage` (`hafizun_plan_picked_this_login`).
   - `resolveContext(force)`: Checks if a plan was selected during this browser session. If not, fetches user plans via `PlanService.getPlans()`. If zero plans exist, returns `'no-plans'`. If plans exist, returns `'select'`.
   - `selectPlan(planId, planName)`: Calls `PUT /api/profile/current-plan` and sets local session pick.
2. **`planContextGuard`** (`src/app/core/guards/plan-context.guard.ts`):
   - Protects `/app/*` routes (except exempt routes `/app/select-plan`, `/app/no-plans`, `/app/guide`).
   - If context is `'no-plans'` → redirects to `/app/no-plans`.
   - If context is `'select'` → redirects to `/app/select-plan`.
3. **`SelectPlanComponent`** (`src/app/features/select-plan/`):
   - Displays all user plans in gold/dark interactive cards.
   - On selection, saves active plan and navigates to `/app/today`.

---

## 8) Live Recitation Engine & SignalR Pipeline

### Architecture

```text
Microphone (16 kHz mono)
   │
   ▼
[AudioWorklet: pcm-processor] ── Float32Array PCM chunks (~20-40ms)
   │
   ▼
[RecitationAudioService] ── pcmChunk$
   │
   ▼
[RecitationSessionService] ── startLiveSession()
   │
   ├── 1. POST /api/recitation/session/start (or live-recitation/session/start)
   ├── 2. RecitationHubService.connect(jwt) ── /hubs/recitation
   ├── 3. Hub.invoke('StartStreaming', sessionId)
   ├── 4. Hub.send('SendAudioChunk', float[] samples) [Non-blocking]
   │
   ▼
SignalR Server Events
   ├── PartialTranscript / StableTranscript ── locked caption line
   ├── VadEvent (speech_start / speech_end) ── mic UI visualizer
   ├── FinalTranscript / UtteranceComplete ── finalized line captions
   ├── WordEvaluationResult (ONLY source for mushaf word colors & cursor)
   └── ProvisionalEvaluationResult (real-time unconfirmed word highlight)
```

### Word Evaluation States (`WordStatus`)

- `pending`: Word not yet recited (default text color).
- `current`: Word currently expected at cursor position (gold highlight / pulse).
- `provisional`: Hypothesized recognition before final scoring (subtle gold tint).
- `correct`: Word matched accurately (emerald green).
- `wrong`: Pronunciation or wording mismatch (ruby red with tooltip explanation).
- `missing`: Word skipped during recitation (neutral gray).
- `extra`: Additional word recited outside text.

### Recitation Portal (`/session`) & Summary Hand-off

- **Component:** `TarteelComponent` (`src/app/features/tarteel/`).
- **Features:** Distraction-free fullscreen mode, Mushaf verse blocks, word-click note inspection, live audio visualizer bars, session pause/resume modals, mistake sheet drawer, multi-surah intermission modal, and end session confirmation.
- **End Session Hand-off:**
  - On complete/finish, calls `endLiveTaskSession()` (for plan tasks) or `endSession()` (for free recitation).
  - Receives `LiveSessionEndSummaryDto` with verified backend statistics, AI coach feedback, and words needing attention.
  - Automatically navigates to `/app/session-summary` (`SessionSummaryComponent`).
  - `SessionSummaryComponent` displays real accuracy score, word stats, dynamic AI comments, attention list, confetti canvas, and share modal with zero mock fallbacks.

---

## 9) Backend Integration Contracts

### Standard API response wrapper

```typescript
export interface ApiResponse<T> {
  success?: boolean;
  isSuccess?: boolean;
  message?: string;
  data?: T;
  errorCode?: number;
  errors?: string[];
}
```

### Endpoints overview

| Category | Method | Path | Service / Component | Notes |
|----------|--------|------|---------------------|-------|
| **Auth** | `POST` | `/api/auth/login` | `AuthService` | Returns tokens & user profile |
| | `POST` | `/api/auth/register` | `AuthService` | Username validation matches ASP.NET Identity |
| | `POST` | `/api/auth/refresh` | `AuthService` | Token refresh with `{ refreshToken }` |
| | `POST` | `/api/auth/logout` | `AuthService` | Revokes server session |
| | `POST` | `/api/auth/google-login` | `AuthService` | OAuth exchange |
| **Profile** | `GET` | `/api/profile/details` | `UserProfileService` | Fetches full user profile |
| | `PUT` | `/api/profile/edit` | `UserProfileService` | Updates account info & password |
| | `PUT` | `/api/profile/image` | `UserProfileService` | Multipart form avatar upload |
| | `PUT` | `/api/profile/current-plan` | `ActivePlanService` | Updates active plan for user |
| **Plans** | `POST` | `/api/plans` | `PlanService` | Create plan |
| | `GET` | `/api/plans` | `PlanService` | Paged plans list with search/filter/sort |
| | `GET` | `/api/plans/{id}` | `PlanService` | Plan details with sessions & review tasks |
| | `PUT` | `/api/plans/{id}` | `PlanService` | Edit plan |
| | `DELETE` | `/api/plans/{id}` | `PlanService` | Delete plan |
| | `GET` | `/api/plans/{id}/review-tasks` | `PlanService` | Paged review tasks for today dashboard |
| | `GET` | `/api/plans/{id}/sessions` | `PlanService` | Paged session history with duration & accuracy |
| | `GET` | `/api/plans/{id}/reflection-report` | `PlanService` | Weekly AI reflection report & accuracy points |
| | `GET` | `/api/plans/tasks/{taskId}/result` | `PlanService` | Recitation result, word results, and report for task |
| | `GET` | `/api/plans/review-tasks/{taskId}/mistakes` | `PlanService` | Aggregated mistakes for pending review task |
| **Recitation** | `POST` | `/api/recitation/session/start` | `RecitationApiService` | Start single-surah free recitation session |
| | `POST` | `/api/live-recitation/session/start` | `RecitationApiService` | Start task-based session (`{ taskId, taskType }`) |
| | `DELETE` | `/api/recitation/session/end/{id}` | `RecitationApiService` | End free session (`?aborted=&durationSeconds=`) |
| | `DELETE` | `/api/live-recitation/session/end/{id}` | `RecitationApiService` | End task session (`?aborted=&durationSeconds=`) |
| **Quran Data** | `GET` | `/api/quran/metadata` | `QuranMetadataService` | Surahs & Juzs metadata |
| | `GET` | `/api/quran/surahs` | `QuranDataService` | Live surahs list |
| | `GET` | `/api/quran/ayahs` | `QuranDataService` | Ayah text & word tokens |
| | `GET` | `/api/quran/pages/{pageNumber}/mutashabihat` | `MutashabihatService` | Mutashabihat phrases & occurrences for page |

---

## 10) Known Technical Debt, Risks & Mismatches

1. **Dual HTTP client:** Landing health check uses Axios directly, whereas all core application features use Angular `HttpClient` with Bearer auth interceptors. Keep new code strictly on `ApiService` (`HttpClient`).
2. **SignalR Connection State on Reconnect:** When SignalR auto-reconnects, it receives a new connection ID. `RecitationHubService` automatically re-invokes `StartStreaming(sessionId)`, but if backend session state timed out during disconnect, the user is alerted via toast to restart.
3. **Audio Permissions & Worklet Support:** Recitation relies on browser microphone access and AudioWorklet support. In environments where AudioWorklet is restricted (e.g. non-HTTPS/localhost), a graceful fallback/alert is shown.
4. **Active Plan Session Reset on Logout:** Logging out clears the `hafizun_plan_picked_this_login` sessionStorage key to guarantee the user picks their active plan upon their next login.
5. **No Mock Fallbacks in Summaries & Completed Views:** Completed session views and session summaries rely strictly on live backend DTOs and client recitation session state. If backend returns null, empty/error states are displayed rather than synthetic mock text.
6. **Task ID & Type Resolution in History:** In `SessionsHistoryComponent`, clicking a historical session card resolves the exact target route (`session-details` vs. `review-task-details`) using `recitationResultId`, `taskId`, surah text matching, and date heuristics.
7. **Lazy Loading for Mutashabihat:** In `CompletedSessionViewComponent`, mutashabihat data is loaded lazily upon selecting the `mutashabihat` tab to avoid unnecessary HTTP requests when users are only reviewing overview or words.

---

## 11) Quick Reference (Cheat Sheet)

### Key Files & Locations

| Area | Location |
|------|----------|
| Design Guidelines | `.agents/AGENTS.md` |
| Route Map | `src/app/app.routes.ts` |
| Plan Wizard Routes | `src/app/features/plans/plans.routes.ts` |
| Plan Wizard State | `src/app/features/plans/services/plan-wizard-state.service.ts` |
| Active Plan State | `src/app/core/services/active-plan.service.ts` |
| Recitation Session | `src/app/core/services/recitation-session.service.ts` |
| Recitation Hub | `src/app/core/services/recitation-hub.service.ts` |
| Recitation Audio | `src/app/core/services/recitation-audio.service.ts` |
| Recitation API | `src/app/core/services/recitation-api.service.ts` |
| Plan Service | `src/app/features/plans/services/plan.service.ts` |
| Completed Session View | `src/app/features/plans/components/completed-session-view/completed-session-view.component.ts` |
| Review Task Details | `src/app/features/plans/review-task-details/review-task-details.component.ts` |
| Sessions History | `src/app/features/plans/sessions-history/sessions-history.component.ts` |
| Reflection Report | `src/app/features/plans/reflection-report/reflection-report.component.ts` |
| Focus Areas | `src/app/features/plans/focus-areas/focus-areas.component.ts` |
| Session Summary | `src/app/features/session-summary/session-summary.component.ts` |
| User Profile Service | `src/app/core/services/user-profile.service.ts` |
| Theme Service | `src/app/core/services/theme.service.ts` |
| Toast Service | `src/app/core/services/toast.service.ts` |

### Key Route Paths

```text
/                                       Marketing Landing Page
/auth/login                             Authentication
/plans/create/goal                      Plan Creation Wizard Start
/plans/edit/:planId/goal                Plan Edit Wizard Start
/app/select-plan                        Post-Login Plan Picker Gate
/app/no-plans                           Zero-Plans Prompt
/app/today                              Daily Tasks & Review Dashboard
/app/plans                              Plans Catalog Grid
/app/plans/:planId                      Plan Details & Sessions Timeline
/app/plans/:planId/sessions/:sessionId  Memorization Session Details
/app/plans/:planId/review-tasks/:taskId Review Task Details & Mistakes Explorer
/app/plans/:planId/sessions-history     Plan Sessions History Log
/app/plans/:planId/reflection-report    Weekly AI Reflection Report & Charts
/app/plans/:planId/focus-areas          Focus Areas & Mistakes Aggregation
/app/progress                           Progress Analytics / Weekly Reflection Report
/app/session-setup                      Recitation Configuration & Mic Check
/session                                Fullscreen Live Recitation Portal
/app/session-summary                    Post-Recitation Summary & AI Coach Notes
/app/profile                            User Settings & Preferences
/app/guide                              Coachmark Tour Trigger
/app/faq                                In-App Frequently Asked Questions
```

---

*End of context document.*
