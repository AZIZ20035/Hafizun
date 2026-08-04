# Word Evaluation Engine

This document explains the word evaluation feature inside **Recitation**: what was built, how each piece works, and how they connect.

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
Python ASR (emit_mode: words)
    │  final word_stable  →  one Arabic word + word_index
    │  final utterance_complete → optional new tail only
    ▼
RecitationStreamingService
    │
    ├─ Guard ASR word_index order (monotonic per utterance)
    ├─ WordComparisonEngine.CompareNextWord(spoken)
    │       │
    │       ├─ Skip ayah markers (in mushaf order)
    │       ├─ ArabicNormalizer (letter-level)
    │       ├─ Status: Correct / Wrong / Missing (look-ahead)
    │       └─ Notes: Tashkeel / Pronunciation
    │
    ├─ Update SessionState.Cursor + WordStatuses
    └─ SignalR: WordEvaluationResult  [one eval at a time, ordered by wordIndex]
            │
            ▼
       Frontend paints that mushaf word immediately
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
  "status": "Correct",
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

### Input

- `expectedWords` — full list from the session (Quran range)
- `cursor` — index of the next expected word
- `spokenWords` — tokenized ASR final transcript

### Output (`WordComparisonResult`)

- `Evaluations` — list of `WordEvaluation` for this batch
- `NewCursor` — updated cursor after processing

### Decision tree (current)

```
1. Receive Python FINAL (full sentence)
2. Split sentence into words
3. Skip non-recitable markers at cursor (e.g. ayah number "١")
4. If final is cumulative (repeats already-matched words),
   drop that spoken prefix
5. For each remaining spoken word:
      Skip markers again if needed
      Normalize(expected) == Normalize(spoken)?
             │
       yes   │   no
             ▼
          Correct              Wrong (mark red)
             │                   │
             │                   ├─ Cursor ADVANCES
             │                   └─ Continue with next spoken word
             └─ Cursor advances (+ tashkeel notes if originals differ)
6. Skip any markers after the last match
7. Emit WordEvaluationResult
```

### Cursor rule

Cursor movement depends **only** on normalized letter match (plus auto-skip of digit/ayah markers).

- Correct → advance  
- Wrong → also advance (mark red, keep evaluating the rest of the sentence)  
- Marker like `١` → auto-Correct / skip (user never speaks it)  
- Cumulative Python finals → already-said prefix is ignored  

Notes never stop the cursor.

### Example walkthrough

Expected: `تبارك الذي بيده الْمُلْكُ`  
Spoken:   `تبارك الذي بيده الْمَلِكُ`

| Step | Spoken | Normalized | Status | Notes | Cursor after |
|------|--------|------------|--------|-------|--------------|
| 1 | تبارك | match | Correct | — | 1 |
| 2 | الذي | match | Correct | — | 2 |
| 3 | بيده | match | Correct | — | 3 |
| 4 | الْمَلِكُ vs الْمُلْكُ | both `الملك` | Correct | Different harakah | 4 |

Wrong-word example:

| Expected | Spoken | Normalized | Status | Cursor |
|----------|--------|------------|--------|--------|
| الملك | المالك | `الملك` ≠ `المالك` | Wrong | unchanged |

---

## Integration: RecitationStreamingService

**File:** `Features/Recitation/Services/RecitationStreamingService.cs`

On each ASR event of type `"final"`:

1. Still forward raw text as `FinalTranscript` (unchanged for clients that need it).
2. Call `EvaluateFinalTranscriptAsync`:
   - Split transcript on whitespace → spoken words
   - `comparisonEngine.Compare(ExpectedWords, Cursor, spokenWords)`
   - Write each evaluation’s `Status` into `session.WordStatuses[WordIndex]`
   - Set `session.Cursor = result.NewCursor`
   - Persist via `sessionStore.UpdateAsync`
   - Emit SignalR event (below)

DI registration in `Program.cs`:

```csharp
builder.Services.AddSingleton<IWordComparisonEngine, WordComparisonEngine>();
```

`RecitationStreamingService` is already a singleton and receives the engine via constructor injection.

---

## SignalR contract

| Event | Payload | When |
|-------|---------|------|
| `FinalTranscript` | `string` | ASR final text (existing) |
| **`WordEvaluationResult`** | `List<WordEvaluation>` | After evaluation of that final |

Frontend should subscribe to `WordEvaluationResult` and:

**Layer 1 — status**

- Green → `Correct`
- Red → `Wrong`
- Gray → still `Hidden` / not yet reached (`Missing` reserved for unanswered expected words)

**Layer 2 — notes**

- If `Notes.Count > 0`, show a warning indicator (e.g. ⚠)
- On open: show Expected / Said / Issue message

Cursor UI should advance whenever status is `Correct`, even if notes exist.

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
           │ final text
           ▼
┌─────────────────────┐     ┌──────────────────┐
│ StreamingService    │────►│ WordComparison   │
│ EvaluateFinal...    │     │ Engine           │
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
