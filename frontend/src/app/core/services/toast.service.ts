import { Injectable, signal } from '@angular/core';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface ToastAction {
  label: string;
  route?: string[];
  queryParams?: Record<string, string>;
}

export interface Toast {
  id: number;
  message: string;
  variant: ToastVariant;
  durationMs: number;
  action?: ToastAction;
}

@Injectable({
  providedIn: 'root',
})
export class ToastService {
  private nextId = 1;
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

  readonly toasts = signal<Toast[]>([]);

  show(
    message: string,
    options: {
      variant?: ToastVariant;
      durationMs?: number;
      action?: ToastAction;
    } = {}
  ): void {
    const id = this.nextId++;
    const toast: Toast = {
      id,
      message,
      variant: options.variant ?? 'info',
      durationMs: options.durationMs ?? 5500,
      action: options.action,
    };

    this.toasts.update((list) => [...list, toast]);

    if (toast.durationMs > 0) {
      const timer = setTimeout(() => this.dismiss(id), toast.durationMs);
      this.timers.set(id, timer);
    }
  }

  success(message: string, options: Omit<Parameters<ToastService['show']>[1], 'variant'> = {}): void {
    this.show(message, { ...options, variant: 'success' });
  }

  warning(message: string, options: Omit<Parameters<ToastService['show']>[1], 'variant'> = {}): void {
    this.show(message, { ...options, variant: 'warning' });
  }

  error(message: string, options: Omit<Parameters<ToastService['show']>[1], 'variant'> = {}): void {
    this.show(message, { ...options, variant: 'error' });
  }

  dismiss(id: number): void {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }
}
