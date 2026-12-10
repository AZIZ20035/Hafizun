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
  private readonly maxVisible = 3;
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
    const variant = options.variant ?? 'info';
    const duplicate = this.toasts().find(
      (toast) => toast.message === message && toast.variant === variant
    );
    if (duplicate) {
      this.restartTimer(duplicate.id, options.durationMs ?? duplicate.durationMs);
      return;
    }

    const id = this.nextId++;
    const toast: Toast = {
      id,
      message,
      variant,
      durationMs: options.durationMs ?? (options.action ? 7000 : 4200),
      action: options.action,
    };

    this.toasts.update((list) => {
      const next = [...list, toast];
      const overflow = next.length - this.maxVisible;
      if (overflow <= 0) return next;

      next.slice(0, overflow).forEach((oldToast) => this.clearTimer(oldToast.id));
      return next.slice(overflow);
    });

    this.restartTimer(id, toast.durationMs);
  }

  info(message: string, options: Omit<Parameters<ToastService['show']>[1], 'variant'> = {}): void {
    this.show(message, { ...options, variant: 'info' });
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
    this.clearTimer(id);
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  private restartTimer(id: number, durationMs: number): void {
    this.clearTimer(id);
    if (durationMs <= 0) return;

    const timer = setTimeout(() => this.dismiss(id), durationMs);
    this.timers.set(id, timer);
  }

  private clearTimer(id: number): void {
    const timer = this.timers.get(id);
    if (!timer) return;
    clearTimeout(timer);
    this.timers.delete(id);
  }
}
