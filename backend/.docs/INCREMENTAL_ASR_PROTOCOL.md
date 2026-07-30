# Incremental ASR Protocol (ASP.NET ↔ Python ↔ Frontend)

Python now locks confident words mid-recitation. **Not every `final` is a finished ayah.**

Handshake / PCM / config → start is unchanged.

---

## Python → ASP events

### 1) `partial` (updated)

Live line while speaking.

| Field | Meaning |
|-------|---------|
| `text` / `hypothesis` | Full live hypothesis |
| `stable` | Locked words (safe to keep) |
| `words[]` | Per-word `{ text, state: "stable"\|"partial" }` |

### 2) `stable` (new)

Locked prefix grew (monotonic — never shrinks during one utterance).

| Field | Meaning |
|-------|---------|
| `text` | Full locked prefix |
| `new_text` | Newly locked slice |
| `incremental` | Usually true |
| `reason` | e.g. `local_agreement` |

### 3) `final` (two kinds)

| Kind | Detect | Meaning |
|------|--------|---------|
| **Word commit** | `incremental == true` OR `reason == "word_stable"` OR `utterance_complete == false` | One locked word mid-ayah |
| **Utterance done** | `utterance_complete == true` (or classic silence/manual/force without incremental) | Finished segment |

---

## What ASP does

| Event | ASP action | SignalR to FE |
|-------|------------|---------------|
| `partial` | Update live buffers | `PartialTranscript` (object) |
| `stable` | Grow `LockedTranscript` (monotonic) | `StableTranscript` |
| `final` word | Compare **new word** only → evaluation | `FinalTranscript` (`isWordFinal: true`) + `WordEvaluationResult` |
| `final` utterance | Compare full text (skips already-matched) → clear locked buffer | `FinalTranscript` (`utteranceComplete: true`) + `WordEvaluationResult` + `UtteranceComplete` |
| `session_end` | Clear locked buffer | `AsrSessionEnd` |

---

## SignalR payloads (FE)

### `PartialTranscript`

```json
{
  "text": "بِسْمِ اللَّهِ الرَّحْمَٰنِ",
  "stable": "بِسْمِ اللَّهِ",
  "hypothesis": "بِسْمِ اللَّهِ الرَّحْمَٰنِ",
  "words": [
    { "text": "بِسْمِ", "state": "stable" },
    { "text": "اللَّهِ", "state": "stable" },
    { "text": "الرَّحْمَٰنِ", "state": "partial" }
  ]
}
```

### `StableTranscript`

```json
{
  "text": "بِسْمِ اللَّهِ",
  "newText": "اللَّهِ",
  "incremental": true,
  "reason": "local_agreement"
}
```

### `FinalTranscript`

```json
{
  "text": "اللَّهِ",
  "stableText": "بِسْمِ اللَّهِ",
  "reason": "word_stable",
  "incremental": true,
  "utteranceComplete": false,
  "isWordFinal": true
}
```

Word colors still come from **`WordEvaluationResult`** (unchanged shape).

### `UtteranceComplete`

Same shape as utterance `FinalTranscript`. Use to save verse / reset live UI for next ayah.

---

## FE rules

1. **Do not** treat every `FinalTranscript` as a finished ayah.
2. If `isWordFinal === true` → lock that word in the live line; apply `WordEvaluationResult`.
3. If `utteranceComplete === true` (or `UtteranceComplete` event) → save verse, reset live buffers.
4. Locked text is **monotonic** during one utterance (only grows).
5. On `AsrSessionEnd` / new `StartStreaming` → clear live buffers.
6. Recommended UI:
   - `LockedText` ← `stable` / `StableTranscript` / word-final `stableText`
   - `LiveTail` ← partial hypothesis minus locked prefix
   - `CompletedVerses` ← only utterance-complete finals

---

## Breaking note

`PartialTranscript` and `FinalTranscript` are now **objects**, not plain strings.
Update FE listeners accordingly (or read `.text` / `.stable`).
