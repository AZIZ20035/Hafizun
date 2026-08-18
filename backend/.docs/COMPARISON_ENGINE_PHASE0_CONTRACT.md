# Phase 0 — Comparison engine contract freeze

**Date:** 2026-08-17  
**Status:** freeze only. No scoring rewrite in this phase.  
**Scope:** document live I/O so Phase 1+ cannot break the pipeline.

This note is the freeze. `.docs/COMPARISON_ENGINE_EDGE_CASES.txt` describes the **current failed** banded DP (scores, HealOccupancy, band 48/128). Do not treat that file as the target algorithm.

---

## 1. Live pipeline (unchanged)

```
FE PCM (pcm_f32le, 16 kHz)
  → SignalR RecitationHub
  → RecitationStreamingService
  → IPythonAsrClient / PythonAsrClient
  → Python ASR (ASR + VAD + word locking)

Python events
  → RecitationStreamingService switch
       partial  → SignalR PartialTranscript          (never scored)
       stable   → SignalR StableTranscript
                  + OnLockedWord IFF locked line grew (catch-up)
       final(word_stable) → SignalR FinalTranscript (slim)
                  + OnLockedWord from stable_text
       final(manual_stop / utterance_complete)
                  → optional tail catch-up OnLockedWord
                  → OnUtteranceComplete (no full-line rescore)
       vad / error / session_end → UI only
```

Python owns ASR, VAD, locking. ASP.NET owns mushaf matching.

Comparison input is the **locked** line (`LockedSpokenWord.StableText` / `word_stable`), never `partial` captions.

---

## 2. Public comparison contract (frozen)

### 2.1 Interface

`IWordComparisonEngine` in `WordComparisonEngine.cs`

| Method | Live vs test | Role |
|--------|----------------|------|
| `OnLockedWord(expectedWords, cursor, spoken, priorStatuses?, previousLockedLine?)` | **Live** | Primary API. Called from `RecitationStreamingService.OnLockedWordAsync`. |
| `CompareNextWord(...)` | Tests / thin wrapper | One spoken string from `cursor`. |
| `Compare(...)` | Tests | Spoken token list from `cursor`. |

DI: `Program.cs` → `AddSingleton<IWordComparisonEngine, WordComparisonEngine>()`.

### 2.2 Inputs (`OnLockedWord`)

| Argument | Source | Meaning |
|----------|--------|---------|
| `expectedWords` | `SessionState.ExpectedWords` | Mushaf session list. `SessionWord.GlobalIndex` is the FE `wordIndex`. Fields: `Text` (Uthmani), `ImlaeiText`, `NormalizedText`, `SurahNumber`, `AyahNumber`, `WordNumber`, `PageNumber`. |
| `cursor` | `SessionState.Cursor` | Next unscored recitable index (markers may sit at/after cursor). Starts at 0. |
| `spoken` | `LockedSpokenWord` | Built by `LockedSpokenWordAdapter` from locked ASR only. |
| `spoken.StableText` | Python `stable_text` / `stable` | **Source of truth** — full locked line **after** this lock. |
| `spoken.Words` | Growth vs previous locked line | Newly locked token(s). Usually 1; phrase chunk / gap-repair may be many. |
| `spoken.WordIndex` | ASR `word_index` or derived | 0-based index in the growing locked line. Streaming uses it for monotonic ASR intake, not mushaf index. |
| `priorStatuses` | `SessionState.WordStatuses` | `wordIndex → WordStatus`. Unscored words stay `Hidden` (0) and must **not** be emitted as Missing. |
| `previousLockedLine` | `SessionState.LockedTranscript` **before** this lock is committed | Used to detect monotonic append vs rewrite / gap-repair. |

`LockedSpokenWord` is never built from `partial`.

### 2.3 Outputs (`WordComparisonResult`)

| Field | Meaning |
|-------|---------|
| `Evaluations` | Delta batch for this lock. Empty ⇒ no SignalR paint. Sorted by `wordIndex`. |
| `NewCursor` | Next mushaf index. Streaming assigns `session.Cursor = result.NewCursor`. |

Each `WordEvaluation`:

| Field | SignalR JSON | Meaning |
|-------|--------------|---------|
| `WordIndex` | `wordIndex` | `SessionWord.GlobalIndex` (mushaf), **not** ASR word index. |
| `ExpectedWord` | `expectedWord` | Mushaf `Text` (Uthmani display). Empty on trailing Extra beyond end. |
| `SpokenWord` | `spokenWord` | ASR token(s) for this eval. Empty on Missing / marker auto-Correct. |
| `Status` | `status` | Enum **number**: 0 Hidden, 1 Correct, 2 Wrong, 3 Missing, 4 Extra. Live evals should be 1–4 only. |
| `Notes` | `notes[]` | `{ type, message }`. Types: `Pronunciation`, `Tashkeel`. |
| `Message` | `message` | Short UI string from `WordEvaluationMessageFactory`. |
| `Sequence` | `sequence` | Assigned by streaming (`++session.EvaluationSequence`), not the aligner. |

Event name: **`WordEvaluationResult`**. Payload is the evaluations **array**. This is the **only** event that colors mushaf words.

### 2.4 Status semantics (target, Phase 1+)

| Status | When | Cursor |
|--------|------|--------|
| Correct | Exact or soft letter match (tashkeel notes allowed) | Advance past word |
| Wrong | Substitution on current expected word | Advance past word |
| Missing | Expected word absent from locked line **and** a later distinctive spoken hit consumes a later mushaf word | Advance past skipped words |
| Extra | Spoken-only token (insertion, trailing beyond mushaf, prior-ayah re-say) | Cursor **held** (except Extra-beyond-end keeps cursor at end) |
| Hidden | Not yet recited. **Do not emit.** Unused expected suffix stays Hidden. | Unchanged |

Occupancy (hard): a spoken token is consumed **at most once**. A mushaf word whose matching token is still unused in the locked line **must not** be Missing.

### 2.5 Notes currently used

| Message | Typical status |
|---------|----------------|
| `Minor form difference` | Correct (soft) |
| `Different harakah` | Correct (both sides have tashkeel, vowel signature differs) |
| `Skipped or missed word.` | Missing |
| `Different word.` | Wrong |
| `Extra word.` / `Extra word beyond expected text.` | Extra |
| `Repeated earlier ayah.` | Extra (re-say). Constant: `MonotonicTranscriptAligner.RepeatedAyahNote` |

---

## 3. Which Python events call `OnLockedWord`

Implemented in `RecitationStreamingService` + `LockedSpokenWordAdapter`.

| Python event | Calls `OnLockedWord`? | Why |
|--------------|----------------------|-----|
| `partial` | **No** | Live caption only (`PartialTranscript`). |
| `stable` and locked line **grew** vs `session.LockedTranscript` | **Yes** | Phrase chunk / gap-repair catch-up (`TryAcceptLockedGrowth`). |
| `stable` with no growth | No | UI `StableTranscript` only. |
| `final` + `reason=word_stable` + `incremental != false` + not utterance-complete | **Yes** | Primary scoring path (`TryAccept`). |
| Same, but adapter rejects (duplicate, shrink, `repeat`, empty) | No | Logged; no score. |
| `final` + `manual_stop` / `utterance_complete` | Optional **tail only** | `TryAcceptTail` if locked line still grew. Then `OnUtteranceComplete` — **no** full-line rescore. |
| `vad` (incl. scroll / context_scroll) | **No** | Do not reset cursor or locked caption. |
| `error` / `session_end` / `session_ready` / metrics | No | |

After a successful lock, streaming also runs `TryCatchUpLockedGrowthAsync` if `final.stable_text` is longer than what was just scored.

**Intake guards (keep):** no shrink of `stable_text`; no identical duplicate; `repeat != true`; score locked growth only.

---

## 4. Cursor and incremental rules (frozen intent)

1. **Monotonic append:** new line = previous tokens + new tail → score **only the tail** from current `cursor`. Do not re-emit already-correct prefix as new errors.
2. **Non-monotonic / gap-repair:** realign safely; emit a **delta** vs `priorStatuses`. Do not double-paint already-Correct words unless status actually changed.
3. **Cursor never jumps backward** except an explicit, tested re-say/rewind rule (Phase 3: re-say previous ayah → Extra + note, cursor **held**).
4. Duplicate lock (same line) → empty evaluations, cursor unchanged.
5. Stop take clears `LockedTranscript` / utterance counters; WebSocket stays open; next take scores from current mushaf cursor.

---

## 5. Files — replace vs keep

### Replace (Phase 1–2; scoring only)

| File | Why |
|------|-----|
| `Features/Recitation/Services/MonotonicTranscriptAligner.cs` | Failed banded DP + `HealOccupancy` + dual paths. Delete and replace. |
| `Features/Recitation/Services/WordComparisonEngine.cs` | Thin live adapter over the aligner. Keep **interface + DI type name**; replace internals in Phase 2. `ExtractRecitableSubWords` may move into the new aligner. |
| `tests/Hafizun.Tests/Recitation/WordComparisonEngineTests.cs` | Rewrite against new deterministic rules (Phase 1 isolated, Phase 2 incremental, Phase 3 edge cases). |
| `.docs/COMPARISON_ENGINE_EDGE_CASES.txt` | Replace in Phase 5 with the new scoring rules (one place). Do not edit in Phase 0. |

### Keep (do not touch unless a later phase needs a thin adapter)

| File | Role |
|------|------|
| `Services/ArabicNormalizer.cs` | Letter-match primitive (Exact / Soft / None). Keep unless a later phase proves it must change. |
| `Services/WordEvaluationMessageFactory.cs` | FE `message` strings. |
| `Services/LockedSpokenWordAdapter.cs` | Python event → `LockedSpokenWord`. |
| `Services/RecitationStreamingService.cs` | Event routing; calls `OnLockedWord`. Phase 4 only if contract requires a thin change. |
| `Asr/PythonAsrClient.cs`, `IPythonAsrClient.cs`, `AsrServerEvent.cs`, factory | Handshake, `pcm_f32le` 16 kHz, event parse. |
| `Hubs/RecitationHub.cs` | SignalR. |
| `Models/LockedSpokenWord.cs`, `SessionWord.cs`, `WordEvaluation.cs`, `EvaluationNote.cs`, `SessionState.cs`, `AsrClientPayloads.cs` | Shapes. |
| `Enums/WordStatus.cs`, `EvaluationNoteType.cs` | Status / note types. |
| Start/End session, stores, Quran dataset loaders | Session word list + cursor persistence. |
| `tests/.../ArabicNormalizerTests.cs` | Keep. |
| `tests/.../LockedSpokenWordAdapterTests.cs` | Keep. |
| `tests/.../WordEvaluationMessageFactoryTests.cs` | Keep. |

No `LockedTranscriptAligner.cs` remains (already removed). Do not restore greedy K-skip.

---

## 6. Why the current engine is treated as failed

What is on disk today (`MonotonicTranscriptAligner`):

- Banded Needleman–Wunsch (band 48, retry 128).
- Soft match scored close to Exact (`ScoreSoft = 3` vs `ScoreExact = 4`).
- Post-pass **`HealOccupancy`** fighting the DP path.
- **`AlignCumulativeDelta`** realigns the **full** locked line from mushaf index 0, then diffs — prefix recolor / cursor shift on rewrite.
- Dual live paths: monotonic tail `Align(cursor, tail)` vs full-line `AlignCumulativeDelta`.
- Compounds, ayah re-say, marker emit, collapse-by-wordIndex stacked around DP.

That is heuristic pile-on on top of a banded DP. It still mis-labels Correct / Wrong / Missing / Extra, skips ayahs, and shifts mid/long surahs. **Do not patch it.** Replace it.

Greedy K-skip (earlier) failed on common-word traps (`من`, `في`, `هل`): look-ahead Exact-matched a later duplicate and marked the real word Missing, shifting every later pair. Do not restore it.

---

## 7. Algorithm recommendation (Phase 1 target)

**Semi-global affine-gap alignment (Needleman–Wunsch variant) with occupancy as a first-class constraint — not a heal pass.**

### Recurrence (spoken fully consumed; expected suffix free)

Let spoken tokens `S[1..m]`, recitable mushaf units `E[cursor .. cursor+n)` (markers stripped from DP; auto-Correct when passed).

- **Match Exact** → Correct  
- **Match Soft** → Correct + optional notes (must **not** be cheaper than keeping a distinctive later Exact on the true word)  
- **Substitute** → Wrong  
- **Insert spoken** (affine) → Extra  
- **Delete expected** (affine) → Missing **only if** that unit is not still occupiable by an unused spoken token  

Semi-global on expected: terminate at `i = m` (all spoken used) and `j* = argmax` so the **unused expected suffix is unscored (Hidden)**, never mass-Missing.

### Occupancy (hard, in the model)

1. Each spoken token is used in at most one operation (match / sub / extra).  
2. If mushaf word `E[j]` Exact- or Soft-matches some **still-unused** spoken token, the path **must not** emit Missing for `E[j]`. Prefer Extra (insertion) or hold until that token is consumed.  
3. True skip: expected words with **no** remaining spoken match, plus a later **distinctive** hit → Missing then Correct.

This beats greedy cursor because insertions, deletions, and substitutions compete on the **whole locked line** (or tail), so `هل من ترى من فطور` can Extra the first `من` and Correct `ترى` instead of jumping to the second `من`.

This beats the current banded DP because:

- Occupancy is in the alignment, not `HealOccupancy`.
- Soft cannot authorize a skip of a word still in the line.
- No 48/128 look-ahead band that jumps across ayahs on common stems.
- Incremental path scores the tail only; full realign is rewrite-only and emits delta.

Compounds (`يا يحيى`): one expected unit may consume K consecutive spoken tokens (match as a block in DP, or a compound consume move). Partial first token alone → Wrong, advance.

Ayah markers (`١`, structural Unicode): not recitable; auto-Correct with empty spoken when the cursor reaches them.

Letter matching stays `ArabicNormalizer` (`MatchLetters` / precomputed Exact vs Soft). `لله` must not match `الله` (existing normalizer tests).

---

## 8. Edge cases (docs + existing tests) → later phases

From `.docs/COMPARISON_ENGINE_EDGE_CASES.txt` and `WordComparisonEngineTests`:

### Phase 1 — isolated aligner (unit tests only)

| Case | Existing test (today) |
|------|------------------------|
| Sequential exact; cursor advances | `CompareNextWord_ExactMatch_Advances` |
| Soft: Uthmani vs imlaei, ال-drop, shadda | `Duha_WalLayl`, `QuranicOrthography_Rahman`, `SoftClitic`, `AlDropSirat`, `UthmaniSamawat_*` |
| Substitution then continue | `DifferentWord_IsWrong`, `Compare_Batch_ContinuesAfterWrong` |
| Common-word trap | `Compare_CommonWordTrap_DoesNotMissingWhenWordStillInSpoken` |
| True skip + later distinctive | `Compare_TrueSkip_AbsentWords_StillMissing`, `Compare_TrueSkip_AyahEndWordsAbsent_*` |
| Ayah marker auto-Correct | `Compare_SkipsAyahMarker` |
| Trailing extra | `CompareNextWord_ExtraSpokenAfterEnd_IsExtra`, `Compare_LastWordCorrect_TrailingExtraDoesNotOverride` |
| `لله` ≠ `الله` | `CompareNextWord_Lillah_DoesNotMatch_Allah` |
| Compound `يا يحيى` | `Compare_MultiTokenImlaei_BothTokens_IsCorrect`, `PartialCompoundToken_IsWrong_Advances` |
| Occupancy: token in line never Missing | `Compare_Occupancy_TibaqaInSpoken_*`, `Compare_DpTie_SpokenWordsPresent_AreNotMissing`, `Compare_WideWindowHeal_*` |
| Tashkeel note vs missing tashkeel | `TashkeelDifference_IsCorrectWithNote`, `MissingTashkeel_IsCorrect_WithoutFalseNote` |

### Phase 2 — incremental `OnLockedWord`

| Case | Existing test |
|------|----------------|
| Cumulative `بسم` → `بسم الله` delta | `OnLockedWord_CumulativeStableText_EmitsDeltaOnly` |
| Monotonic append does not rescore prefix | `OnLockedWord_MonotonicAppend_DoesNotRescorePrefix` |
| Duplicate lock emits nothing | implied by empty-eval early return |
| Gap-repair catch-up | adapter tests + streaming `TryAcceptLockedGrowth` (Phase 4 live) |

### Phase 3 — recitation edge cases

| Required named test | Existing overlap |
|---------------------|------------------|
| Similar adjacent `الرحمن` / `الرحيم` do not skip | `CompareNextWord_SimilarWordHold_DoesNotSkip` |
| Skip one ayah; intervening Missing; later Correct | `Align_SkipOneAyah_MissingThenCorrect` |
| Re-say previous ayah start → Extra + note; cursor held | `CompareNextWord_ResayPreviousAyahStart_IsExtra_KeepsCursor` |
| Spoken beyond mushaf end → Extra | `ExtraSpokenAfterEnd` |
| Full Al-Mulk 3-style line, zero false Missing | `Compare_FullGoodMulkAyah3_ZeroMissing`, `Compare_FullMulkAyah3_*` |
| Common particle insertion does not shift rest | common-word trap + Mulk occupancy |
| Wrong in the middle does not freeze remainder | `Compare_Batch_ContinuesAfterWrong` |

### Phase 4 — live pipeline (no unit-only)

Same Python client; score only locked growth; SignalR shape unchanged.

### Phase 5 — hardening

`OnLockedWord_LongSession_StaysInteractive` (~200 locks / ~2000 words, tens of ms Debug).

---

## 9. Phase 0 acceptance (you run)

1. Python ASR still connects and emits `partial` / `stable` / `final(word_stable)`.  
2. This phase changed **no scoring behavior** (no edits under the aligner / engine except this note).  
3. Handshake, audio format, SignalR event names, dataset loaders unchanged.

### Go / no-go to Phase 1

- [ ] Contract above matches what you observe live (events → `OnLockedWord` table).  
- [ ] You accept: replace `MonotonicTranscriptAligner` with occupancy-constrained semi-global alignment; keep `IWordComparisonEngine.OnLockedWord` + `WordEvaluation` shape.  
- [ ] You accept: unused expected suffix stays Hidden, not Missing.  
- [ ] You accept: `ArabicNormalizer` stays the letter-match primitive for Phase 1.  
- [ ] You tell me to proceed to **Phase 1**.

---

## 10. Phase 0 change log

| Path | Change |
|------|--------|
| `.docs/COMPARISON_ENGINE_PHASE0_CONTRACT.md` | Added (this freeze). |
| All comparison / ASR / hub / dataset code | **Unchanged.** |
