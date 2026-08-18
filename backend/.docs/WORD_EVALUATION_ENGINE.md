# Word Evaluation Engine

Scoring rules (single source of truth): `.docs/COMPARISON_ENGINE_EDGE_CASES.txt`.  
Frontend paint contract: `.docs/FRONTEND_WORD_EVALUATION_GUIDE.md`.

Python owns ASR, VAD, and word locking. ASP.NET owns mushaf matching.
Comparison input is the **locked** ASR line (`LockedSpokenWord.StableText` / `word_stable`), never `partial` captions.

---

## Soft letter matching (ASR-tolerant)

Shadda (`ّ`) **geminates** the previous letter (so `وَٱلَّيۡلِ` ↔ `وَاللَّيْلِ`).

After exact normalized equality fails, matching may still succeed as **soft**:

| Soft rule | Example |
|-----------|---------|
| Optional clitic `و ف ب ك ل` on one side | `إياك` ↔ `وإياك` |
| Optional `ال` on one side | `الصراط` ↔ `صراط` |
| `ص` ↔ `س` | `صراط` ↔ `سراط` |

Soft match → still **Correct**, with note `"Minor form difference"`.


| Concern | Meaning | Effect |
|--------|---------|--------|
| **Word correctness** | Do the *letters* match after Arabic normalization? | Sets `Correct` / `Wrong` and moves (or holds) the cursor |
| **Pronunciation / tashkeel notes** | Do diacritics or original forms differ? | Stored as `Notes[]` only — never blocks the cursor |

If the normalized word matches, the word is **Correct**. Differences in harakat are notes, not failures.

---

## High-level flow

```
User speaks
    │
    ▼
Python ASR
    │  partial            → PartialTranscript (caption only, never scored)
    │  stable (line grew) → StableTranscript + OnLockedWord
    │  final word_stable  → FinalTranscript (slim) + OnLockedWord
    │  final manual_stop  → optional tail catch-up, then UtteranceComplete
    ▼
RecitationStreamingService
    │
    ├─ Guard locked-line growth (no shrink / duplicate)
    ├─ First lock of take stores TakeStartCursor
    ├─ WordComparisonEngine.OnLockedWord(stable_text, cursor, takeStart)
    │       │
    │       ├─ TranscriptAligner (occupancy-constrained semi-global DP)
    │       ├─ ArabicNormalizer (Exact / Soft / None)
    │       └─ Status: Correct / Wrong / Missing / Extra  (Hidden = not emitted)
    │
    ├─ Update SessionState.Cursor + WordStatuses (Extra does not overwrite mushaf)
    └─ SignalR: WordEvaluationResult  [array; only event that colors mushaf]
            │
            ▼
       Frontend paints by wordIndex (last status wins if Extra then Correct)
```

---

## Files added / changed

### New files

| Path | Role |
|------|------|
| `Features/Recitation/Models/WordEvaluation.cs` | Per-word evaluation payload |
| `Features/Recitation/Models/EvaluationNote.cs` | Single pronunciation/tashkeel note |
| `Features/Recitation/Enums/EvaluationNoteType.cs` | Note type constants (`Tashkeel`, `Pronunciation`) |
| `Features/Recitation/Services/ArabicNormalizer.cs` | Strip diacritics + unify letter variants |
| `Features/Recitation/Services/WordComparisonEngine.cs` | Compare spoken vs expected, advance cursor |
| `tests/Hafizun.Tests/Recitation/ArabicNormalizerTests.cs` | Normalizer unit tests |
| `tests/Hafizun.Tests/Recitation/WordComparisonEngineTests.cs` | Engine unit tests |

### Updated files

| Path | Change |
|------|--------|
| `Features/Recitation/Services/RecitationStreamingService.cs` | On ASR `final`: evaluate, update session, emit SignalR |
| `Program.cs` | Register `IWordComparisonEngine` → `WordComparisonEngine` |

Existing pieces reused (not redesigned):

- `SessionState` — `Cursor`, `ExpectedWords`, `WordStatuses`
- `SessionWord` — expected Quran word text + `GlobalIndex`
- `WordStatus` — `Correct`, `Wrong`, `Missing`, `Hidden`, `Extra`
- SignalR hub group per session

---

## Data model

### `WordEvaluation`

```csharp
public sealed class WordEvaluation
{
    public int WordIndex { get; set; }           // SessionWord.GlobalIndex
    public string ExpectedWord { get; set; }     // Original expected text (with tashkeel)
    public string SpokenWord { get; set; }       // What ASR heard
    public WordStatus Status { get; set; }       // Correct | Wrong
    public List<EvaluationNote> Notes { get; set; }
}
```

Example (normalized match, different harakah):

```json
{
  "wordIndex": 10,
  "expectedWord": "الْمُلْكُ",
  "spokenWord": "الْمَلِكُ",
  "status": 1,
  "notes": [
    {
      "type": "Tashkeel",
      "message": "Different harakah"
    }
  ]
}
```

### `EvaluationNote`

```csharp
public sealed class EvaluationNote
{
    public string Type { get; set; }     // "Tashkeel" | "Pronunciation"
    public string Message { get; set; }
}
```

### Note types (`EvaluationNoteType`)

| Constant | When used |
|----------|-----------|
| `Tashkeel` | Letters match; originals differ (missing / extra / different harakah) |
| `Pronunciation` | Letters do **not** match → word is Wrong (`"Different word."`) |

---

## ArabicNormalizer

**File:** `Features/Recitation/Services/ArabicNormalizer.cs`

Static helper used only for **letter-level** equality.

### What it does

1. **Strip tashkeel** — Unicode ranges `\u0610–\u061A`, `\u064B–\u065F`, and `\u0670` (dagger alef)
2. **Strip tatweel** (`ـ`)
3. **Unify alef variants** — `آ أ إ ٱ` → `ا`
4. **Map** `ة` → `ه`, `ى` → `ي`
5. Trim whitespace

### Examples

| Input | Normalized |
|-------|------------|
| `الْمُلْكُ` | `الملك` |
| `الْمَلِكُ` | `الملك` |
| `أحمد` | `احمد` |
| `على` | `علي` |

`HasTashkeel(text)` detects whether any diacritic remains (used when building notes).

---

## WordComparisonEngine

**File:** `Features/Recitation/Services/WordComparisonEngine.cs`  
**Aligner:** `Features/Recitation/Services/TranscriptAligner.cs`

Live API: `OnLockedWord(expectedWords, cursor, spoken, priorStatuses, previousLockedLine, takeStartCursor)`.

| Spoken vs mushaf | Status | Cursor |
|------------------|--------|--------|
| Exact / Soft | Correct | Advance |
| Substitution | Wrong | Advance |
| Spoken-only | Extra | Held (except beyond end) |
| Expected-only + later distinctive hit | Missing, then Correct | Advance past skip |
| Unused expected suffix | Hidden (not emitted) | Unchanged |

Occupancy: a spoken token is consumed once. A mushaf word that still matches an unused locked token is never Missing. Cursor never jumps backward. Re-say of a previous ayah start is Extra + `"Repeated earlier ayah."`

Incremental: monotonic append scores the **tail** only. Gap-repair realigns from persisted `TakeStartCursor` and emits status **changes** only.

Scores and edge cases: `.docs/COMPARISON_ENGINE_EDGE_CASES.txt`.

### Example walkthrough

Expected: `تبارك الذي بيده الْمُلْكُ`  
Spoken:   `تبارك الذي بيده الْمَلِكُ`

| Step | Spoken | Status | Notes | Cursor after |
|------|--------|--------|-------|--------------|
| 1 | تبارك | Correct | — | 1 |
| 2 | الذي | Correct | — | 2 |
| 3 | بيده | Correct | — | 3 |
| 4 | الْمَلِكُ vs الْمُلْكُ | Correct | Different harakah | 4 |

Wrong-word example:

| Expected | Spoken | Status | Cursor |
|----------|--------|--------|--------|
| الملك | المالك | Wrong | advances |

---

## Integration: RecitationStreamingService

**File:** `Features/Recitation/Services/RecitationStreamingService.cs`

On locked growth (`stable` catch-up or `final` + `word_stable`):

1. Forward caption events unchanged (`PartialTranscript` / `StableTranscript` / slim `FinalTranscript`).
2. `OnLockedWordAsync` → `comparisonEngine.OnLockedWord(...)` with `TakeStartCursor`.
3. Extra does **not** overwrite Correct/Wrong/Missing in `session.WordStatuses`.
4. `session.Cursor = result.NewCursor`.
5. Emit SignalR **`WordEvaluationResult`** (the evaluations array). `status` is the enum **number**.

DI: `AddSingleton<IWordComparisonEngine, WordComparisonEngine>()`.

Stop take (`manual_stop`) clears `LockedTranscript` and `TakeStartCursor`, keeps the mushaf cursor, keeps the ASR socket open.

---

## SignalR contract

| Event | Payload | Colors mushaf? |
|-------|---------|----------------|
| `PartialTranscript` | live caption | **No** |
| `StableTranscript` / `FinalTranscript` | caption / flags | **No** |
| **`WordEvaluationResult`** | `WordEvaluation[]` | **Yes — only this** |

`status`: 1 Correct, 2 Wrong, 3 Missing, 4 Extra. Correct + notes stays green.

Full FE algorithm: `.docs/FRONTEND_WORD_EVALUATION_GUIDE.md`.

---

## How pieces work together

```
┌─────────────────────┐
│   StartSession      │  Loads Quran words → SessionState
│                     │  Cursor = 0, WordStatuses = Hidden
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│  RecitationHub      │  StartStreaming / SendAudioChunk
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ StreamingService    │  Forwards PCM → Python ASR
└──────────┬──────────┘
           │ locked stable_text
           ▼
┌─────────────────────┐     ┌──────────────────┐
│ StreamingService    │────►│ OnLockedWord     │
│ OnLockedWordAsync   │     │ TranscriptAligner│
└──────────┬──────────┘     └────────┬─────────┘
           │                         │
           │                         ▼
           │                ┌──────────────────┐
           │                │ ArabicNormalizer │
           │                └──────────────────┘
           │
           ├─ update Cursor + WordStatuses
           └─ WordEvaluationResult → clients
```

1. **Session start** builds the expected word list and initializes the cursor.
2. **Audio** flows Hub → StreamingService → ASR; finals come back on the same service.
3. **Engine** owns comparison rules; **Normalizer** owns letter equality.
4. **Session state** is the source of truth for cursor and statuses.
5. **SignalR** pushes rich evaluations so the UI can show status + notes without re-running logic.

---

## Tests

Project: `tests/Hafizun.Tests`

| Suite | Covers |
|-------|--------|
| `ArabicNormalizerTests` | Tashkeel strip, alef unify, tatweel, ة/ى, null/empty |
| `WordComparisonEngineTests` | Exact match, tashkeel-only Correct + note, missing tashkeel, wrong word (no advance), stop on first wrong, start from mid-cursor |

Run:

```bash
dotnet test tests/Hafizun.Tests/Hafizun.Tests.csproj
```

---

## Design benefits

- Cursor does not stop on small pronunciation / harakah differences.
- Users still get real-time feedback via notes.
- Word mistakes and pronunciation issues stay separate.
- Future Tajweed checks can add more note types without changing the Correct/Wrong core.
