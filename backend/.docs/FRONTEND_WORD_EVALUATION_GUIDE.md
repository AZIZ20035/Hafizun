# Frontend Guide: How to Handle Word Evaluation (SignalR)

This is the **exact** contract between ASP.NET Recitation and the frontend.
If the UI looks wrong, almost always the FE is using the wrong event or applying status incorrectly.

---

## Golden rules

1. **Never** color words from `PartialTranscript` / `StableTranscript` / `FinalTranscript`.
2. **Never** move the cursor from transcript events — only from `WordEvaluationResult`.
3. **Only** update word colors / notes / cursor from `WordEvaluationResult`.
4. `Correct` + notes = still **green** (notes are warnings, not failures). Use `message` for toast/tooltip text.
5. `Wrong` = **red**, cursor **still advances** (do not block on wrong words).
6. Apply updates by `wordIndex` (sorted ascending). Also honor `sequence` for animation order across bursts.
7. Captions come from `PartialTranscript` / `StableTranscript` / slim `FinalTranscript` (`isWordFinal`). Scoring is separate and batched.
8. **Continuous take until Stop:** do not treat silence / `VadEvent` as ayah finished. Save / clear live caption only on `UtteranceComplete` (`manual_stop`).
9. On `PartialTranscript`, **replace** the live caption with `text` — never append onto previous chunks.
10. Hub: `StopStreaming()` = user Stop (ASR stop, socket stays open). `EndStreaming()` = leave / close ASR socket.

---

## Setup flow

```
1. REST: StartSession → get sessionId
2. Load expected ayah words into UI (array indexed 0..n-1)
3. Connect SignalR to RecitationHub (JWT)
4. Register ALL listeners BEFORE StartStreaming
5. Invoke StartStreaming(sessionId)
6. Stream audio: SendAudioChunk(float[])
```

Every expected word in the UI should start as:

- status: `Hidden` / gray / unread
- no note icon

Keep local state like:

```ts
type UiWord = {
  index: number;          // must match backend wordIndex / GlobalIndex
  text: string;           // expected Quran word
  status: 'hidden' | 'correct' | 'wrong';
  notes: { type: string; message: string }[];
};

let words: UiWord[] = [...]; // from your ayah load
let cursor = 0;              // optional UI highlight for "current word"
```

---

## SignalR events (listen to all)

### A) `PartialTranscript` — live text ONLY

```ts
connection.on('PartialTranscript', (payload: {
  text: string;
  stable?: string;
  words?: { text: string; state: string }[];
}) => {
  setLiveCaption(payload.text); // subtitle / live line under mic
  // DO NOT touch words[i].status
});
```

**Purpose:** show what ASR thinks right now. Temporary. Will change.

---

### B) `FinalTranscript` — caption / flags (object)

```ts
connection.on('FinalTranscript', (payload: {
  text: string;
  stableText: string;
  reason: string;
  incremental: boolean;
  utteranceComplete: boolean;
  isWordFinal: boolean;
  wordIndex?: number;
  chunk?: boolean;
}) => {
  // Caption only — DO NOT color from this
  if (payload.isWordFinal) {
    // Slim mid-ayah lock: one word in text, full line in stableText
    setLastLockedWord(payload.text);
    setLockedCaption(payload.stableText);
  }
  if (payload.utteranceComplete) setLastVerseCaption(payload.stableText);
});
```

**Purpose:**
- `isWordFinal: true` → one locked word mid-ayah (payload is **slim** — no Quran meta)
- `utteranceComplete: true` → segment ended; optional Quran fields may appear

---

### C) `WordEvaluationResult` — THE ONLY SOURCE OF TRUTH FOR WORD UI

```ts
type EvaluationNote = {
  type: string;      // "Tashkeel" | "Pronunciation"
  message: string;
};

type WordEvaluation = {
  wordIndex: number;
  expectedWord: string;
  spokenWord: string;
  status: number;    // enum number (see below)
  notes: EvaluationNote[];
  message: string;   // ready-to-show UI string
  sequence: number;  // monotonic per session — paint / animate in this order
};

connection.on('WordEvaluationResult', (evaluations: WordEvaluation[]) => {
  // ONE array per ASR locked word (may include Missing + Correct in one batch)
  applyEvaluations(evaluations);
});
```

> Backend sends **one `WordEvaluationResult` array per locked spoken word**, already sorted by `wordIndex`.  
> Phrase bursts still produce multiple events (one per lock), each with its own sorted batch.  
> Prefer `sequence` when animating across bursts so paint order stays real-time.

#### Status numbers (ASP enum)

| Number | Name | UI color | Cursor |
|-------:|------|----------|--------|
| `0` | Hidden | gray | — |
| `1` | Correct | **green** | move past this word |
| `2` | Wrong | **red** | advance to next word |
| `3` | Missing | muted / skipped | advance past |
| `4` | Extra | optional badge | — |

> If your client somehow receives strings (`"Correct"`), support both number and string.

---

## Exact FE algorithm (copy this)

```ts
function applyEvaluations(evaluations: WordEvaluation[]) {
  if (!Array.isArray(evaluations) || evaluations.length === 0) return;

  // Already sorted by wordIndex; sequence is monotonic for animation.
  for (const e of evaluations) {
    const i = e.wordIndex;
    if (i < 0 || i >= words.length) continue;

    const statusNum = typeof e.status === 'string'
      ? statusFromName(e.status)
      : e.status;

    if (statusNum === 1) {
      words[i].status = 'correct';
    } else if (statusNum === 2) {
      words[i].status = 'wrong';
    } else if (statusNum === 3) {
      words[i].status = 'missing';
    }

    words[i].notes = e.notes ?? [];
    words[i].uiMessage = e.message; // ready-made string for tooltip / toast
    words[i].lastExpected = e.expectedWord;
    words[i].lastSpoken = e.spokenWord;
  }

  const last = evaluations[evaluations.length - 1];
  const lastStatus = typeof last.status === 'string'
    ? statusFromName(last.status)
    : last.status;

  if (lastStatus === 1 || lastStatus === 2 || lastStatus === 3) {    cursor = last.wordIndex + 1;
  }

  renderWords();
}

function statusFromName(name: string): number {
  switch (name) {
    case 'Hidden': return 0;
    case 'Correct': return 1;
    case 'Wrong': return 2;
    case 'Missing': return 3;
    case 'Extra': return 4;
    default: return 0;
  }
}
```

---

## How each word should look

### Layer 1 — status color

| State | Look |
|-------|------|
| Not yet evaluated | gray / default |
| `Correct` | green |
| `Wrong` | red |
| Current cursor word | underline / highlight (optional) |

### Layer 2 — notes indicator

If `notes.length > 0`:

```
الْمُلْكُ  🟢  ⚠
```

- Still green if Correct
- Warning means pronunciation/tashkeel note exists
- Soft ASR form matches (e.g. `وإياك` vs `إياك`) stay **green** with note `"Minor form difference"`

On tap/click of ⚠:

```
Expected: الْمُلْكُ
Said:     الْمَلِكُ
Issue:    Different harakah
```

Use:

- `expectedWord` / `spokenWord` from that evaluation
- `notes[0].message` (or list all notes)

---

## Example payloads and correct UI

### Example 1 — correct with missing tashkeel

Backend sends:

```json
[
  {
    "wordIndex": 0,
    "expectedWord": "بِسْمِ",
    "spokenWord": "بسم",
    "status": 1,
    "notes": [
      { "type": "Tashkeel", "message": "Missing tashkeel information" }
    ]
  }
]
```

**Correct UI**

- Word 0 = **green**
- Show ⚠
- Cursor → word 1

**Wrong UI (common FE bug)**

- Marking it red because notes exist ❌
- Ignoring notes and also not moving cursor ❌

---

### Example 2 — wrong word

```json
[
  {
    "wordIndex": 3,
    "expectedWord": "الملك",
    "spokenWord": "المالك",
    "status": 2,
    "notes": [
      { "type": "Pronunciation", "message": "Different word." }
    ]
  }
]
```

**Correct UI**

- Word 3 = **red**
- Cursor advances to word 4
- Rest of the final sentence continues to be evaluated

---

### Example 3 — batch of several corrects in one final

Python final: `"تبارك الذي بيده"`

```json
[
  { "wordIndex": 0, "expectedWord": "تبارك", "spokenWord": "تبارك", "status": 1, "notes": [] },
  { "wordIndex": 1, "expectedWord": "الذي", "spokenWord": "الذي", "status": 1, "notes": [] },
  { "wordIndex": 2, "expectedWord": "بيده", "spokenWord": "بيده", "status": 1, "notes": [] }
]
```

**Correct UI**

- Color words 0,1,2 green in one update
- Cursor → 3

Do **not** only color the last word.

---

## Common FE mistakes that make output “too bad”

| Mistake | Result | Fix |
|---------|--------|-----|
| Coloring from `PartialTranscript` | Flickering wrong colors | Caption only |
| Coloring by comparing FE text to Quran locally | Desync with backend cursor | Trust `WordEvaluationResult` |
| Treating notes as Wrong | Green words become red | Notes ≠ failure |
| Using `spokenWord` position instead of `wordIndex` | Wrong word colored | Always use `wordIndex` |
| Only applying last evaluation in array | Earlier words stay gray | Loop all evaluations |
| Resetting all words on every event | Progress lost | Merge/update by index |
| Not listening to `WordEvaluationResult` | Only live text, no colors | Subscribe to exact event name |
| Event name typo | Silent failure | Exact: `WordEvaluationResult` |

---

## Debug checklist (FE)

In browser console:

```ts
connection.on('PartialTranscript', t => console.log('PARTIAL', t));
connection.on('FinalTranscript', t => console.log('FINAL', t));
connection.on('WordEvaluationResult', e => console.log('EVAL', JSON.stringify(e, null, 2)));
connection.on('AsrError', m => console.error('ASR ERROR', m));
```

Expected order on a finalized segment:

```
PARTIAL ...
PARTIAL ...
FINAL "...."
EVAL [ { wordIndex, status, notes, ... }, ... ]
```

If you see `FINAL` but never `EVAL`:

- Backend didn’t evaluate (empty text / cursor past end), or
- FE not subscribed, or
- ASP not restarted with comparison code

If you see `EVAL` but UI still bad:

- FE logic bug (table above)

---

## What FE should NOT ask Python for

- No word-by-word ASR required
- Partials for display, finals for evaluation
- Backend already splits the final sentence into words

---

## Minimal render pseudocode

```ts
function renderWords() {
  return words.map((w, i) => {
    const color =
      w.status === 'correct' ? 'green' :
      w.status === 'wrong' ? 'red' : 'gray';

    const isCurrent = i === cursor;
    const hasNotes = w.notes.length > 0;

    return (
      <span
        key={i}
        style={{ color, fontWeight: isCurrent ? 'bold' : 'normal' }}
        onClick={() => hasNotes && openNotePopup(w)}
      >
        {w.text}
        {hasNotes ? ' ⚠' : ''}
      </span>
    );
  });
}
```

---

## Summary for FE

| Event | Show as caption? | Color words? | Move cursor? |
|-------|------------------|--------------|--------------|
| `PartialTranscript` | Yes | **No** | **No** |
| `FinalTranscript` | Optional | **No** | **No** |
| `WordEvaluationResult` | No | **Yes** | **Yes** |

**Only `WordEvaluationResult` drives the mushaf word UI.**
