import {
  Component,
  computed,
  inject,
  signal,
  OnInit,
  OnDestroy,
  NgZone,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';
import { PLAN_GOAL_LABELS } from '../../models/plan-wizard.models';
import {
  computePlanEstimate,
  formatDaysPerWeekLabel,
  formatPagesLabel,
} from '../../utils/plan-estimate.util';

// ── Helpers ────────────────────────────────────────────────────────────────
const STORAGE_POS_KEY       = 'hafizun_plan_preview_pos';
const STORAGE_COLLAPSE_KEY  = 'hafizun_plan_preview_collapsed';
const CARD_WIDTH_EXPANDED   = 292;
const CARD_WIDTH_COLLAPSED  = 220;
const CARD_HEIGHT_EXPANDED  = 450;
const CARD_HEIGHT_COLLAPSED = 54;

function toArabicDigits(value: number): string {
  return String(value).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

function formatSessions(count: number): string {
  if (count === 1) return 'جلسة واحدة';
  if (count === 2) return 'جلستان';
  if (count <= 10) return `${toArabicDigits(count)} جلسات`;
  return `${toArabicDigits(count)} جلسة`;
}

// ── Component ──────────────────────────────────────────────────────────────
@Component({
  selector: 'app-plan-preview-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './plan-preview-card.component.html',
  styleUrl: './plan-preview-card.component.css',
})
export class PlanPreviewCardComponent implements OnInit, OnDestroy {
  private readonly state = inject(PlanWizardStateService);
  private readonly zone  = inject(NgZone);

  readonly draft = this.state.draft;

  // ── UI state ─────────────────────────────────────────────
  readonly isCollapsed   = signal(false);
  readonly isDragging    = signal(false);
  readonly position      = signal<{ x: number; y: number } | null>(null);

  // Used to skip a click-toggle if the user just finished a drag
  private _dragMoved = false;

  private readonly _dragStartMouse = { x: 0, y: 0 };
  private readonly _dragStartCard  = { x: 0, y: 0 };

  private readonly _onMouseMove = this._handleMouseMove.bind(this);
  private readonly _onMouseUp   = this._handleMouseUp.bind(this);
  private readonly _onTouchMove = this._handleTouchMove.bind(this);
  private readonly _onTouchEnd  = this._handleTouchEnd.bind(this);

  // ── Lifecycle ─────────────────────────────────────────────
  ngOnInit(): void {
    // Restore collapse state
    if (localStorage.getItem(STORAGE_COLLAPSE_KEY) === 'true') {
      this.isCollapsed.set(true);
    }

    // Restore or compute default position
    const saved = localStorage.getItem(STORAGE_POS_KEY);
    if (saved) {
      try {
        const p = JSON.parse(saved) as { x: number; y: number };
        const w = window.innerWidth;
        const h = window.innerHeight;
        this.position.set({
          x: Math.max(0, Math.min(w - CARD_WIDTH_COLLAPSED, p.x)),
          y: Math.max(60, Math.min(h - CARD_HEIGHT_COLLAPSED, p.y)),
        });
        return;
      } catch { /* fall through to default */ }
    }
    this._setDefaultPosition();
  }

  ngOnDestroy(): void {
    document.removeEventListener('mousemove', this._onMouseMove);
    document.removeEventListener('mouseup',   this._onMouseUp);
    document.removeEventListener('touchmove', this._onTouchMove);
    document.removeEventListener('touchend',  this._onTouchEnd);
  }

  // ── Default position: right side (RTL), vertically centred ──
  private _setDefaultPosition(): void {
    const margin = 20;
    const h = typeof window !== 'undefined' ? window.innerHeight : 800;
    const w = typeof window !== 'undefined' ? window.innerWidth  : 1280;
    this.position.set({
      x: w - CARD_WIDTH_EXPANDED - margin,
      y: Math.max(80, Math.round((h - CARD_HEIGHT_EXPANDED) / 2)),
    });
  }

  // ── Computed inline style for position ───────────────────
  readonly cardStyle = computed((): Record<string, string> => {
    const pos = this.position();
    if (!pos) return {};
    return {
      left:      `${pos.x}px`,
      top:       `${pos.y}px`,
      right:     'auto',
      transform: 'none',
    };
  });

  // ── Collapse toggle ───────────────────────────────────────
  toggleCollapse(): void {
    if (this._dragMoved) return;           // ignore if this was a drag
    this.isCollapsed.update(v => !v);
    localStorage.setItem(STORAGE_COLLAPSE_KEY, String(this.isCollapsed()));
  }

  // ── Mouse drag ────────────────────────────────────────────
  onDragMouseDown(event: MouseEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    this._startDrag(event.clientX, event.clientY);
    document.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('mouseup',   this._onMouseUp);
  }

  private _handleMouseMove(event: MouseEvent): void {
    this._moveDrag(event.clientX, event.clientY);
  }

  private _handleMouseUp(): void {
    this._endDrag();
    document.removeEventListener('mousemove', this._onMouseMove);
    document.removeEventListener('mouseup',   this._onMouseUp);
  }

  // ── Touch drag ────────────────────────────────────────────
  onDragTouchStart(event: TouchEvent): void {
    if (event.touches.length !== 1) return;
    event.preventDefault();
    const t = event.touches[0];
    this._startDrag(t.clientX, t.clientY);
    document.addEventListener('touchmove', this._onTouchMove, { passive: false });
    document.addEventListener('touchend',  this._onTouchEnd);
  }

  private _handleTouchMove(event: TouchEvent): void {
    event.preventDefault();
    this._moveDrag(event.touches[0].clientX, event.touches[0].clientY);
  }

  private _handleTouchEnd(): void {
    this._endDrag();
    document.removeEventListener('touchmove', this._onTouchMove);
    document.removeEventListener('touchend',  this._onTouchEnd);
  }

  // ── Shared drag logic ────────────────────────────────────
  private _startDrag(mx: number, my: number): void {
    const pos = this.position();
    this._dragStartMouse.x = mx;
    this._dragStartMouse.y = my;
    this._dragStartCard.x  = pos?.x ?? 0;
    this._dragStartCard.y  = pos?.y ?? 0;
    this._dragMoved = false;
    this.zone.run(() => this.isDragging.set(true));
  }

  private _moveDrag(mx: number, my: number): void {
    const dx = mx - this._dragStartMouse.x;
    const dy = my - this._dragStartMouse.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) this._dragMoved = true;

    const collapsed = this.isCollapsed();
    const cardW = collapsed ? CARD_WIDTH_COLLAPSED : CARD_WIDTH_EXPANDED;
    const cardH = collapsed ? CARD_HEIGHT_COLLAPSED : CARD_HEIGHT_EXPANDED;

    const newX = Math.max(0, Math.min(window.innerWidth  - cardW, this._dragStartCard.x + dx));
    const newY = Math.max(0, Math.min(window.innerHeight - cardH, this._dragStartCard.y + dy));

    this.zone.run(() => this.position.set({ x: newX, y: newY }));
  }

  private _endDrag(): void {
    this.zone.run(() => this.isDragging.set(false));
    const pos = this.position();
    if (pos) localStorage.setItem(STORAGE_POS_KEY, JSON.stringify(pos));
  }

  // ── Data signals ─────────────────────────────────────────
  readonly planName = computed(() => {
    const name = this.draft().planName?.trim();
    return name || null;
  });

  readonly goalLabel = computed(() => {
    const goal = this.draft().goal;
    return goal ? PLAN_GOAL_LABELS[goal] : null;
  });

  readonly daysLabel = computed(() => {
    const count = this.draft().practiceDays.length;
    if (count <= 0) return null;
    return formatDaysPerWeekLabel(count);
  });

  readonly daysDetail = computed(() => this.state.formattedPracticeDays() || null);

  readonly paceLabel = computed(() => {
    const d = this.draft();
    if (d.goal === 'review-only') return 'مراجعة فقط';
    const label = formatPagesLabel(d.pagesPerSession, d.customPagesValue);
    return label || null;
  });

  readonly estimate = computed(() => {
    const d = this.draft();
    return computePlanEstimate({
      goal: d.goal,
      practiceDaysCount: d.practiceDays.length,
      pagesPerSession: d.pagesPerSession,
      customPagesValue: d.customPagesValue,
      customGoalSelections: d.customGoalSelections,
      juzList: this.state.juzList(),
      surahList: this.state.surahList(),
    });
  });

  readonly sessionsLabel = computed(() => {
    const est = this.estimate();
    return est ? formatSessions(est.totalSessions) : null;
  });

  readonly highlightLine = computed(() => {
    const est = this.estimate();
    if (est) return `${est.summaryLine} · ${est.durationText}`;
    const parts: string[] = [];
    const days = this.daysLabel();
    const pace = this.paceLabel();
    if (days) parts.push(days);
    if (pace && this.draft().goal !== 'review-only') parts.push(pace);
    return parts.length ? parts.join(' · ') : null;
  });

  readonly helperText = computed(() => {
    const d = this.draft();
    if (d.goal === 'custom' && (!d.customGoalSelections || d.customGoalSelections.length === 0)) {
      return 'حدّد سور أو أجزاء الهدف المخصص لإكمال المعاينة';
    }
    if (d.pagesPerSession === 0) {
      const val = d.customPagesValue;
      if (val === null || val === undefined) return 'أدخل عدد الأوجه في الجلسة';
      if (val < 1 || val > 20) return 'عدد الأوجه يجب أن يكون بين ١ و ٢٠';
    }
    return null;
  });

  readonly totalSlots  = computed(() => (this.draft().goal === 'review-only' ? 2 : 6));

  readonly filledCount = computed(() => {
    let n = 0;
    if (this.planName())   n++;
    if (this.goalLabel())  n++;
    if (this.draft().goal === 'review-only') return n;
    if (this.daysLabel())  n++;
    if (this.paceLabel())  n++;
    if (this.estimate())   n++;
    if (this.sessionsLabel()) n++;
    return n;
  });
}
