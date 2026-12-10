import { signalStore, withState, withMethods, patchState } from '@ngrx/signals';

/**
 * Global App Store — lightweight signal-based state management via @ngrx/signals.
 *
 * HOW TO USE THIS FILE:
 * ─────────────────────
 * This is just a starter/example. You have two options:
 *
 * Option A — Global state (things shared across many features, e.g. auth user, theme):
 *   Add state slices here in this file.
 *
 * Option B — Feature-local store (recommended for most cases):
 *   Create a store file inside your feature folder:
 *   e.g. features/quran/quran.store.ts
 *   Then use signalStore() exactly like below, scoped to that feature.
 *
 * EXAMPLE — Auth state (expand as needed):
 */

export interface AppState {
  theme: 'light' | 'dark';
  isLoading: boolean;
}

export const AppStore = signalStore(
  { providedIn: 'root' },

  withState<AppState>({
    theme: 'light',
    isLoading: false,
  }),

  withMethods((store) => ({
    setTheme(theme: 'light' | 'dark') {
      patchState(store, { theme });
    },
    setLoading(isLoading: boolean) {
      patchState(store, { isLoading });
    },
  }))
);
