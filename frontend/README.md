# 🕌 Hafizun — Frontend

A modern Angular 18 application built with **Vertical Slice Architecture**, **Tailwind CSS**, **DaisyUI**, **Axios**, **NgRx Signals**, and **GSAP** animations.

---

## 📦 Tech Stack

| Tool | Version | Role |
|---|---|---|
| **Angular** | 18 | Core framework (standalone components) |
| **TypeScript** | 5.x | Language |
| **Tailwind CSS** | 3.x | Utility-first styling |
| **DaisyUI** | 5.x | Tailwind component library (buttons, modals, cards…) |
| **Axios** | latest | HTTP client for all API calls |
| **@ngrx/signals** | 18.x | Signal-based state management |
| **GSAP** | latest | Animations (ScrollTrigger, TextPlugin included) |

> **Not included (React-only):** shadcn/ui → use DaisyUI instead. Framer Motion → use GSAP instead.

---

## 🚀 Getting Started

### Prerequisites

- Node.js **v20+**
- npm **v9+**

### Install dependencies

```bash
npm install
```

### Start development server

```bash
npm start
# or
npx ng serve
```

App runs at **http://localhost:4200**

### Build for production

```bash
npx ng build
# output → dist/hafizun-frontend/
```

### Run unit tests

```bash
npx ng test
```

---

## 🗂️ Project Structure

```
src/
├── app/
│   │
│   ├── core/                              # App-wide infrastructure (singletons)
│   │   ├── axios/
│   │   │   ├── axios.instance.ts          # Axios pre-configured with base URL + JWT interceptor
│   │   │   └── axios.service.ts           # Angular wrapper: exposes Axios as RxJS Observables
│   │   ├── http/
│   │   │   ├── api.service.ts             # Alternative: Angular HttpClient base wrapper
│   │   │   ├── auth.interceptor.ts        # Angular HttpClient JWT interceptor
│   │   │   └── error.interceptor.ts       # Angular HttpClient global error handler
│   │   ├── store/
│   │   │   └── app.store.ts               # Global NgRx Signals store (theme, loading…)
│   │   ├── animations/
│   │   │   └── gsap.utils.ts              # GSAP helpers: fadeIn, slideUp, slideInLeft, staggerIn
│   │   └── layout/
│   │       ├── header/                    # → Add your header component here
│   │       ├── sidebar/                   # → Add your sidebar component here
│   │       └── footer/                    # → Add your footer component here
│   │
│   ├── features/                          # ✅ All features live here (vertical slices)
│   │   └── (add your features here)
│   │
│   ├── shared/                            # Reusable across 2+ features
│   │   ├── components/                    # Shared UI components (button, modal, spinner…)
│   │   ├── pipes/                         # Shared Angular pipes
│   │   ├── directives/                    # Shared Angular directives
│   │   └── models/
│   │       └── api-response.model.ts      # Generic ApiResponse<T>, PaginatedResponse<T>
│   │
│   ├── app.component.html                 # Root shell — just <router-outlet />
│   ├── app.config.ts                      # App bootstrap: HttpClient + interceptors registered
│   └── app.routes.ts                      # Root routes — lazy-loads each feature slice
│
├── environments/
│   ├── environment.ts                     # Dev: apiUrl = http://localhost:3000/api
│   └── environment.prod.ts                # Prod: apiUrl = https://api.hafizun.com/api
│
├── styles.css                             # Tailwind directives (@base, @components, @utilities)
├── tailwind.config.js                     # Tailwind + DaisyUI config (4 themes)
└── tsconfig.json                          # Path aliases configured (@core, @shared, @features, @env)
```

### The Golden Rule

```
Used only in ONE feature?         →  features/[name]/
Used in TWO or more features?     →  shared/
App-wide infrastructure?          →  core/
```

---

## 🔧 Path Aliases

Instead of messy relative imports, use these clean aliases anywhere in the project:

```typescript
import { AxiosService }  from '@core/axios/axios.service';
import { AppStore }      from '@core/store/app.store';
import { slideUp }       from '@core/animations/gsap.utils';
import { ApiResponse }   from '@shared/models/api-response.model';
import { environment }   from '@env/environment';
```

---

## 🎨 Theming with DaisyUI

The active theme is set on the `<html>` tag in `src/index.html`:

```html
<html lang="en" data-theme="light">
```

Available themes (configured in `tailwind.config.js`): `light` | `dark` | `cupcake` | `corporate`

To switch theme dynamically at runtime:

```typescript
document.documentElement.setAttribute('data-theme', 'dark');
```

To add more themes, visit [daisyui.com/docs/themes](https://daisyui.com/docs/themes/) and add them to `tailwind.config.js`.

---

## 🌐 API Configuration

Change the API base URL in the environment files:

```typescript
// src/environments/environment.ts  (development)
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000/api',   // ← change this
};
```

All API calls go through **Axios** (`AxiosService`) which automatically:
- Attaches the JWT Bearer token from `localStorage`
- Redirects to `/auth/login` on 401
- Redirects to `/forbidden` on 403

---

## 🗄️ State Management — NgRx Signals

The app uses `@ngrx/signals` — a lightweight, signal-based state management (no Redux boilerplate).

**Global store** is at `src/app/core/store/app.store.ts` for shared app-level state (theme, loading indicator, etc.).

**Feature-level store** — create one inside your feature folder for local state:

```typescript
// features/quran/quran.store.ts
import { signalStore, withState, withMethods, patchState } from '@ngrx/signals';

export const QuranStore = signalStore(
  { providedIn: 'root' },
  withState({ surahs: [], isLoading: false }),
  withMethods((store) => ({
    setLoading(v: boolean) { patchState(store, { isLoading: v }); },
  }))
);
```

---

## ✨ Animations — GSAP

GSAP is pre-configured with `ScrollTrigger` and `TextPlugin`. Use the helpers from `gsap.utils.ts` or raw GSAP:

```typescript
import { gsap, fadeIn, slideUp, staggerIn } from '@core/animations/gsap.utils';

ngAfterViewInit() {
  // Using helpers
  fadeIn(this.headerRef.nativeElement);
  slideUp(this.cardRef.nativeElement, 0.8, 0.2); // duration, delay

  // Stagger a list
  staggerIn(this.items.map(i => i.nativeElement), 0.12);

  // Raw GSAP for full control
  gsap.timeline()
    .from('.hero-title', { y: -30, opacity: 0, duration: 0.6 })
    .from('.hero-subtitle', { y: 20, opacity: 0, duration: 0.5 }, '-=0.3');
}
```

---

## ➕ How to Add a New Feature

Follow these 5 steps every time you add a new feature. Example: adding a **Students** feature.

### Step 1 — Create the feature folder

```
src/app/features/students/
```

### Step 2 — Define your models

```typescript
// features/students/student.model.ts
export interface Student {
  id: string;
  name: string;
  email: string;
  progress: number;
}
```

### Step 3 — Create the API service

```typescript
// features/students/student.service.ts
import { Injectable } from '@angular/core';
import { AxiosService } from '@core/axios/axios.service';
import { Student } from './student.model';
import { ApiResponse } from '@shared/models/api-response.model';

@Injectable({ providedIn: 'root' })
export class StudentService {
  constructor(private axios: AxiosService) {}

  getAll() {
    return this.axios.get<ApiResponse<Student[]>>('students');
  }

  getById(id: string) {
    return this.axios.get<ApiResponse<Student>>(`students/${id}`);
  }

  create(data: Partial<Student>) {
    return this.axios.post<ApiResponse<Student>>('students', data);
  }
}
```

### Step 4 — Create the component

```typescript
// features/students/students.component.ts
import { Component, inject, OnInit, signal } from '@angular/core';
import { StudentService } from './student.service';
import { Student } from './student.model';

@Component({
  selector: 'app-students',
  standalone: true,
  templateUrl: './students.component.html',
})
export class StudentsComponent implements OnInit {
  private studentService = inject(StudentService);
  students = signal<Student[]>([]);
  isLoading = signal(true);

  ngOnInit() {
    this.studentService.getAll().subscribe({
      next: (res) => {
        this.students.set(res.data);
        this.isLoading.set(false);
      },
    });
  }
}
```

```html
<!-- features/students/students.component.html -->
@if (isLoading()) {
  <span class="loading loading-spinner loading-lg"></span>
} @else {
  <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
    @for (student of students(); track student.id) {
      <div class="card bg-base-100 shadow-md">
        <div class="card-body">
          <h2 class="card-title">{{ student.name }}</h2>
          <p>{{ student.email }}</p>
          <progress class="progress progress-primary" [value]="student.progress" max="100"></progress>
        </div>
      </div>
    }
  </div>
}
```

### Step 5 — Register the route

```typescript
// features/students/students.routes.ts
import { Routes } from '@angular/router';

export const studentRoutes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./students.component').then((m) => m.StudentsComponent),
  },
];
```

```typescript
// app.routes.ts — add this entry
{
  path: 'students',
  loadChildren: () =>
    import('./features/students/students.routes').then((m) => m.studentRoutes),
}
```

**Done!** Navigate to `/students` and your feature is live. 🎉

---

## 📋 Available Scripts

| Command | Description |
|---|---|
| `npm start` | Start dev server at localhost:4200 |
| `npx ng build` | Production build → `dist/` |
| `npx ng test` | Run unit tests |
| `npx ng generate component [name]` | Generate a new component |
| `npx ng generate service [name]` | Generate a new service |

---

## 📄 License

MIT
