# Comparison Algorithm (Simple)

This is the core algorithm used to compare ASR speech with mushaf words.

## Algorithm name

- **Occupancy-constrained semi-global affine-gap alignment**
- Implemented in `TranscriptAligner`
- Conceptually based on **Needleman-Wunsch / Gotoh DP**

## Input

- Expected mushaf words (with cursor position)
- Locked ASR text (`stable_text`) split into spoken tokens

## Output

- `WordEvaluation` list for this lock
- Updated cursor (`NewCursor`)

## Main steps

1. **Tokenize locked text**
   - Ignore partial text, score only locked line.

2. **Handle lookback (retry/repeat)**
   - Check recent ayahs behind cursor.
   - If user retries Missing words: rescore those old indexes (overlay), keep cursor.
   - If user repeats already-correct ayah: mark spoken as Extra.

3. **Build DP window**
   - Take expected words from cursor with bounded horizon.
   - Keep search local and fast.

4. **Run DP alignment**
   - Match / Substitute / Insert / Delete with affine gap penalties.
   - Spoken tokens are consumed once (occupancy rule).

5. **Convert operations to statuses**
   - Match letters -> then harakat gate:
     - harakat match => Correct
     - harakat mismatch/missing => Wrong
   - Substitute => Wrong
   - Insert => Extra
   - Delete => Missing (only when allowed by occupancy guards)

6. **Post-processing**
   - Reclaim stranded occupancy cases.
   - Collapse evaluations and apply user-facing messages.

## Important behavior rules

- Cursor does **not** move backward.
- Unused expected suffix stays **Hidden** (not Missing).
- Extra does not overwrite stored mushaf word status.
- Muqatta'at aliases skip harakat gate.

## Status meaning

- `Correct`: right letters + right harakat
- `Wrong`: wrong letters OR harakat mismatch/missing
- `Missing`: skipped expected word
- `Extra`: spoken word not mapped to expected position
- `Hidden`: not evaluated yet

## Key files

- `src/Hafizun/Hafizun/Features/Recitation/Services/TranscriptAligner.cs`
- `src/Hafizun/Hafizun/Features/Recitation/Services/WordComparisonEngine.cs`
- `src/Hafizun/Hafizun/Features/Recitation/Services/LookbackAyah.cs`
- `src/Hafizun/Hafizun/Features/Recitation/Services/ArabicNormalizer.cs`
