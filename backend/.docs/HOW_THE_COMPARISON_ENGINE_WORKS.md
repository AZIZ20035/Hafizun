# How the comparison engine works

Simple walkthrough of mushaf scoring in Hafizun (ASP.NET).

Python ASR **hears** and **locks** words. This engine **compares** those locked words to the Quran text and paints each mushaf word.

Partial captions are never scored. Only a locked line (`stable_text`) is scored.

---

## Who owns what

| Piece | Owner |
|-------|--------|
| Audio, VAD, transcription, word locking | Python ASR |
| Match locked words to the mushaf | C# comparison engine |
| Colors on screen | Frontend, from `WordEvaluationResult` only |

---

## Word statuses

| Status | Number | Meaning | Cursor |
|--------|--------|---------|--------|
| Hidden | 0 | Not recited yet (gray). Not sent to the FE. | Unchanged |
| Correct | 1 | Letters match **and** harakat match (green) | Advances |
| Wrong | 2 | Different letters, **or** letters match but harakat differ / ASR has no tashkeel (red) | Advances |
| Missing | 3 | User skipped this word and continued later | Advances past the hole |
| Extra | 4 | Spoken-only (insert, practice repeat). Does **not** recolor a mushaf word. | Held |

---

## The live path (one lock)

```
FE audio
  → RecitationHub
  → Python ASR (partial / stable / final word_stable)
  → LockedSpokenWordAdapter  (reject partial, duplicate, shrink, repeat=true)
  → WordComparisonEngine.OnLockedWord
  → TranscriptAligner
  → SignalR WordEvaluationResult
  → session Cursor + WordStatuses
```

---

## Steps inside one score

### 1. Take the locked line

Use `stable_text` (the full locked caption so far), not the live partial.

- Same line as last time → do nothing.
- First lock of this take → score the **whole** line from the current cursor.
- Line only **grew** at the end → score the **new tail** only.
- Line was **rewritten** (gap-repair) → realign this take from `TakeStartCursor`, emit only status **changes**.

The mushaf **cursor never goes backward**.

### 2. Split into tokens

Split on spaces. Then muqatta'at preprocess may split merged ASR (`المذلك` → `الم` + `ذلك`) on ayah 1 of those surahs.

### 3. Lookback (did they go back?)

Look at the last **3 ayah starts** behind the cursor.

| What they said | Result |
|----------------|--------|
| A **skipped** (Missing) run again | Overlay: rescore those old `wordIndex` values. Cursor **stays**. Unread words after the cursor stay Hidden. Leftover spoken is Extra. |
| An already **Correct** ayah again | Extra + `"Repeated earlier ayah."` Do not overwrite Correct. Do not paint the next ayah Wrong. |
| Matches the **current** unread word better | Normal forward scoring (step 4). |

A Missing hole wins even if the next unread word looks like the first retry token (unless the current word is a clearly better 2-token match).

### 4. Align spoken vs mushaf (forward)

From the cursor, match spoken tokens to expected words (letter forms first: Exact / Soft / none).

Think: “use every spoken token; do not force the rest of the surah to Missing.”

| Alignment | Status |
|-----------|--------|
| Same letters (Exact or Soft) | Then **harakat gate** (step 5) |
| Different letters | Wrong (`Different word.`) |
| Spoken token with no mushaf word | Extra (cursor held) |
| Mushaf word skipped, later distinctive hit | Missing, then Correct/Wrong on the hit |
| Expected words not reached yet | Stay Hidden |

**Occupancy:** each spoken token is used once. If the locked line still contains a match for a mushaf word, that word is never Missing.

**Horizon:** only look a limited distance ahead (~48 words). Not a greedy jump across the surah.

Ayah markers (`١`) are auto-Correct when the cursor passes them. They are not recited.

### 5. Harakat gate (after letters match)

Alignment stays letter-based so `الْمَلِكُ` still maps to `الْمُلْكُ` (same letters). Only the **color** changes.

| Letters | Harakat | Status |
|---------|---------|--------|
| Match | Match (or mushaf has no marks) | Correct |
| Match | Different marks | Wrong — `"Different harakah"` |
| Match | Mushaf has marks, spoken has none | Wrong — `"Missing tashkeel"` |
| No match | — | Wrong — `"Different word."` |

Muqatta'at aliases (`اللام` vs `الٓمٓ`) skip this gate — the user said letter names, not the written harakat.

Soft letter notes (`Minor form difference`) can still appear. They do not turn a harakat error green.

### 6. Send the result

`WordEvaluationMessageFactory` sets `message` (first note if present).

Streaming writes Correct / Wrong / Missing into `WordStatuses`. **Extra is not written** (FE still receives Extra events).

`session.Cursor` = next unread mushaf index.

Frontend paints **only** from `WordEvaluationResult`, by `wordIndex`. A later packet may flip an earlier Missing word to Correct/Wrong if the user returned to a skip.

---

## Small examples

**Correct then continue**

Spoken `تبارك` vs mushaf `تبارك` → Correct, cursor +1.

**Harakat**

`كُلِّ` vs `كل` → letters match, no spoken tashkeel → Wrong, `"Missing tashkeel"`, cursor still +1.

**Skip**

Expected `هل ترى من فطور`, spoken `هل ترى فطور` → `من` Missing, `فطور` Correct.

**Insert**

Spoken extra `في` → Extra, cursor held, next mushaf word stays Hidden until it is actually said.

**Retry a skip**

Skipped `4 5 6`, said `7 8 9`, then said `4 5 6` again → `4 5 6` rescore; `7 8 9` stay as they were; unread `a b c…` stay Hidden.

**Repeat a correct ayah**

Ayah already Correct, said again → Extra, cursor held, next ayah not painted Wrong.

---

## Stop take

User Stop clears the locked caption for this take. The mushaf cursor and `WordStatuses` stay. The next take starts from that cursor.

Accuracy at end of session counts Correct vs Wrong/Missing from `WordStatuses`.

---

## Main files

| File | Role |
|------|------|
| `WordComparisonEngine.cs` | Live entry: `OnLockedWord` |
| `TranscriptAligner.cs` | Lookback + occupancy alignment + harakat emit |
| `LookbackAyah.cs` | Retry Missing vs practice Extra |
| `ArabicNormalizer.cs` | Letter match + `HarakatMatch` |
| `LockedSpokenWordAdapter.cs` | Python event → locked line |
| `WordEvaluationMessageFactory.cs` | FE `message` string |

Scoring rules in detail: `.docs/COMPARISON_ENGINE_EDGE_CASES.txt`.  
Frontend contract: `.docs/FRONTEND_WORD_EVALUATION_GUIDE.md`.
