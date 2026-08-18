import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AiCoachComment, WordAttentionItem } from '../../models/session-summary.models';

@Component({
  selector: 'app-ai-coach-notes',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="coach-board">
      <header class="coach-head">
        <div class="coach-title-wrap">
          <span class="coach-mark" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M12 2a8 8 0 0 0-8 8c0 5.25 7 13 8 13s8-7.75 8-13a8 8 0 0 0-8-8z"/>
              <circle cx="12" cy="10" r="3"/>
            </svg>
          </span>
          <div>
            <h2 id="coach-heading" class="coach-title">ملاحظات المدرب</h2>
            <p class="coach-sub">توصيات لتجويد هذه الجلسة</p>
          </div>
        </div>
        <span class="coach-count">{{ toArabicNumerals(comments.length) }}</span>
      </header>

      <div class="coach-scroll">
        <div class="notes" *ngIf="comments.length; else emptyNotes">
          <article
            *ngFor="let comment of comments"
            class="note"
            [attr.data-kind]="comment.kind"
          >
            <div class="note-top">
              <span class="note-kind">{{ kindLabel(comment.kind) }}</span>
            </div>
            <h3 class="note-title">{{ comment.title }}</h3>
            <p class="note-text">{{ comment.text }}</p>
          </article>
        </div>

        <ng-template #emptyNotes>
          <p class="empty">لا توجد ملاحظات لهذه الجلسة.</p>
        </ng-template>

        <section class="words" *ngIf="attentionWords.length > 0" aria-labelledby="words-heading">
          <h3 id="words-heading" class="words-title">كلمات تحتاج انتباهاً</h3>
          <div class="word-list">
            <article *ngFor="let item of attentionWords" class="word-chip">
              <div class="word-row">
                <span class="word-quran">{{ item.expectedWord }}</span>
                <span class="word-ayah">آية {{ toArabicNumerals(item.ayahNumber) }}</span>
              </div>
              <p class="word-reason">{{ item.reason }}</p>
            </article>
          </div>
        </section>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        min-height: 0;
      }

      .coach-board {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
        border-radius: 1.25rem;
        border: 1px solid rgba(207, 168, 60, 0.26);
        overflow: hidden;
        backdrop-filter: blur(18px);
      }

      :host-context([data-theme='light']) .coach-board {
        background: rgba(250, 249, 245, 0.86);
      }

      :host-context([data-theme='dark']) .coach-board {
        background: rgba(13, 13, 13, 0.78);
        border-color: rgba(207, 168, 60, 0.2);
      }

      .coach-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
        padding: 0.85rem 1.05rem 0.7rem;
        border-bottom: 1px solid rgba(207, 168, 60, 0.16);
        flex-shrink: 0;
      }

      .coach-title-wrap {
        display: flex;
        align-items: center;
        gap: 0.65rem;
        min-width: 0;
      }

      .coach-mark {
        width: 2.1rem;
        height: 2.1rem;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 0.7rem;
        background: rgba(207, 168, 60, 0.14);
        color: #aa7c11;
        border: 1px solid rgba(207, 168, 60, 0.28);
        flex-shrink: 0;
      }

      :host-context([data-theme='dark']) .coach-mark {
        color: #f3e5ab;
      }

      .coach-title {
        margin: 0;
        font-size: 0.98rem;
        font-weight: 800;
        line-height: 1.3;
      }

      .coach-sub {
        margin: 0.1rem 0 0;
        font-size: 0.7rem;
        font-weight: 600;
        opacity: 0.55;
      }

      .coach-count {
        min-width: 1.85rem;
        height: 1.85rem;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 999px;
        font-size: 0.75rem;
        font-weight: 800;
        background: rgba(207, 168, 60, 0.16);
        color: #aa7c11;
        border: 1px solid rgba(207, 168, 60, 0.3);
      }

      :host-context([data-theme='dark']) .coach-count {
        color: #f3e5ab;
      }

      .coach-scroll {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        padding: 0.85rem 1.05rem 1rem;
        scrollbar-width: thin;
        scrollbar-color: rgba(207, 168, 60, 0.45) transparent;
      }

      .notes {
        display: grid;
        grid-template-columns: 1fr;
        gap: 0.55rem;
      }

      @media (min-width: 1280px) {
        .notes {
          grid-template-columns: 1fr 1fr;
        }
      }

      .note {
        padding: 0.75rem 0.85rem;
        border-radius: 0.95rem;
        border: 1px solid rgba(207, 168, 60, 0.18);
        background: rgba(207, 168, 60, 0.05);
      }

      :host-context([data-theme='dark']) .note {
        background: rgba(26, 26, 26, 0.55);
        border-color: rgba(207, 168, 60, 0.16);
      }

      .note-kind {
        display: inline-block;
        font-size: 0.62rem;
        font-weight: 800;
        letter-spacing: 0.02em;
        color: #aa7c11;
      }

      :host-context([data-theme='dark']) .note-kind {
        color: #f3e5ab;
      }

      .note-title {
        margin: 0.2rem 0 0.25rem;
        font-size: 0.86rem;
        font-weight: 800;
        line-height: 1.35;
      }

      .note-text {
        margin: 0;
        font-size: 0.78rem;
        font-weight: 600;
        line-height: 1.65;
        opacity: 0.82;
      }

      .empty {
        margin: 0.5rem 0;
        font-size: 0.85rem;
        font-weight: 600;
        opacity: 0.6;
      }

      .words {
        margin-top: 0.95rem;
        padding-top: 0.75rem;
        border-top: 1px solid rgba(207, 168, 60, 0.16);
      }

      .words-title {
        margin: 0 0 0.55rem;
        font-size: 0.78rem;
        font-weight: 800;
      }

      .word-list {
        display: grid;
        grid-template-columns: 1fr;
        gap: 0.45rem;
      }

      @media (min-width: 1100px) {
        .word-list {
          grid-template-columns: 1fr 1fr;
        }
      }

      .word-chip {
        padding: 0.55rem 0.7rem;
        border-radius: 0.85rem;
        border: 1px solid rgba(207, 168, 60, 0.2);
        background: transparent;
      }

      .word-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
      }

      .word-quran {
        font-family: 'Amiri', serif;
        font-size: 1.15rem;
        font-weight: 700;
        color: #aa7c11;
        line-height: 1.4;
      }

      :host-context([data-theme='dark']) .word-quran {
        color: #f3e5ab;
      }

      .word-ayah {
        font-size: 0.62rem;
        font-weight: 700;
        opacity: 0.55;
        flex-shrink: 0;
      }

      .word-reason {
        margin: 0.2rem 0 0;
        font-size: 0.72rem;
        font-weight: 600;
        line-height: 1.5;
        opacity: 0.72;
      }
    `,
  ],
})
export class AiCoachNotesComponent {
  @Input() comments: AiCoachComment[] = [];
  @Input() attentionWords: WordAttentionItem[] = [];

  kindLabel(kind: AiCoachComment['kind']): string {
    if (kind === 'praise') return 'إشادة';
    if (kind === 'rule') return 'حكم تجويدي';
    return 'للتحسين';
  }

  toArabicNumerals(num: number): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(num).replace(/[0-9]/g, (w) => arabicDigits[parseInt(w, 10)]);
  }
}
