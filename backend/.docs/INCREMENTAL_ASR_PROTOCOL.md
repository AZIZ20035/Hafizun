# Incremental ASR Protocol (ASP.NET ↔ Python ↔ Frontend)

Matches Python ASR **v0.2.54** (2026-08-01).

ASP follows the Python **word-by-word live** contract:
`partial` / `stable` for live UI, `final(word_stable)` for mushaf scoring, `final(utterance_complete)` for segment end.

Python owns: ASR, VAD, word locking.  
ASP.NET owns: mic capture, SignalR UI, persistence, **comparison / mushaf matching**.

---

## Continuous take until Stop (live captions)

- Live caption grows for the whole mic take; **silence does not end it**.
- Finish / history / `UtteranceComplete` only on `manual_stop` or `utterance_complete=true`.
- Do **not** clear live buffers on `vad` `speech_start` / `speech_end` / `scroll`.
- `partial.text` **replaces** the live line (never append blindly; never score from partial).
- FE: `StopStreaming` = ASR stop (socket stays open); `EndStreaming` = leave / dispose socket.

See [LIVE_CAPTIONS_CONTRACT.txt](./LIVE_CAPTIONS_CONTRACT.txt).

---

## Handshake

1. Connect: `{BaseUrl}/v1/ws/transcribe?model=turbo&preset=low_latency`
2. **Wait for** `session_ready`
3. Send config:

```json
{
  "type": "config",
  "encoding": "pcm_f32le",
  "sample_rate": 16000,
  "gain": 1.0,
  "preset": "low_latency"
}
```

4. Send `{ "type": "start" }`
5. Stream binary PCM (`pcm_f32le`, mono, 16 kHz)

Optional: `{ "type": "flush" }` to force finalize; `{ "type": "stop" }` for logical stop.

**Socket never closes on silence/stop.** After a segment ends, ASP sends `start` again for the next ayah.

See also: [ASR_WEBSOCKET_CONNECTION.txt](./ASR_WEBSOCKET_CONNECTION.txt) Only the client closes on leave/dispose.

---

## Decision table (comparison engine)

| Incoming Python event | `OnLockedWord`? | `OnUtteranceComplete`? | SignalR |
|-----------------------|-----------------|------------------------|---------|
| `partial` | **No** | No | `PartialTranscript` |
| `stable` | **No** (UI only; primary path is `word_stable`) | No | `StableTranscript` |
| `vad` / `speech_start` | No (reset ASR buffers) | No | `VadEvent` |
| `final` + `reason=word_stable` | **Yes — one word** | No | slim `FinalTranscript` + `WordEvaluationResult` |
| `final` + `utterance_complete` | **No** | **Yes** (finalize only) | `FinalTranscript` + `UtteranceComplete` |
| `metrics` / `info` / `pong` / `session_ready` | No | No | (swallowed) |
| `error` | No | No | `AsrError` |
| `session_end` | No | No | `AsrSessionEnd` (socket stays open) |

v0.2.54 locks **+1 word per tick**. ASP still receives one `word_stable` per locked word.

---

## Accept guards (`LockedSpokenWordAdapter`)

ACCEPT mid-ayah lock **iff**:

1. `type == "final"`
2. `utterance_complete != true` (and reason not silence/manual/force)
3. `reason == "word_stable"` **or** `incremental == true` (fallback)
4. `word_index > LastAsrWordIndexInUtterance`
5. `text` non-empty, **exactly one** token
6. `word_count(stable_text) >= word_index + 1`
7. Locked line does not shrink vs previous
8. `repeat != true`

Then:

```text
spokenWord = text
wordIndex  = word_index
lockedLine = stable_text
→ ComparisonEngine.OnLockedWord(...)
→ LastAsrWordIndexInUtterance = word_index
```

On `vad` `speech_start` / utterance complete / session_end:
`LastAsrWordIndexInUtterance = -1`, `LockedTranscript = ""`  
(mushaf cursor is **kept** across speech segments)

---

## Word-by-word final (primary compare input)

```json
{
  "type": "final",
  "text": "الرَّحِيمِ",
  "reason": "word_stable",
  "incremental": true,
  "utterance_complete": false,
  "word_index": 3,
  "stable_text": "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ"
}
```

→ slim `FinalTranscript` (caption first) → `OnLockedWord` → one batched `WordEvaluationResult[]` (with `message` + `sequence`).

## Utterance complete (finalize only)

```json
{
  "type": "final",
  "text": "بِسْمِ … الرَّحِيمِ",
  "reason": "silence_endpoint",
  "utterance_complete": true,
  "stable_text": "…"
}
```

→ history / UI only. **Do not** invent new mid-ayah locks. Optional Quran meta forwarded. Then `{ "type": "start" }` on the same socket.

---

## FE rules

1. Never color mushaf from `PartialTranscript` / `StableTranscript` / `FinalTranscript`.
2. Only `WordEvaluationResult` drives green/red/missing (`message`, `sequence`).
3. `isWordFinal` ≠ ayah finished; `utteranceComplete` / `UtteranceComplete` = segment done.
4. Locked caption is monotonic (never shrink mid-utterance).
5. Apply the full eval array in order (one SignalR message per spoken lock).

See also: [FRONTEND_WORD_EVALUATION_GUIDE.md](./FRONTEND_WORD_EVALUATION_GUIDE.md)

---

## Scoring policy (v0.2.54)

- Primary input: one `word_stable` lock → compare to mushaf cursor (exact then soft).
- Look-ahead: at most **one** skipped mushaf word (exact or soft on the next word only).
  Longer jumps are **disabled** (they caused false `Missing` when ASR drifted).
- Adapter: do not drop locks if `text` has an extra token or `stable_text` is briefly missing
  (synthesize line from previous + word when safe).

---

## Acceptance checklist (v0.2.54)

- [x] Config: `pcm_f32le` + `16000` + `gain` + `preset`
- [x] Stream mono 16 kHz float32
- [x] Forward `partial` / `stable` / `vad`
- [x] Score only locked `word_stable` (one word)
- [x] Guards: monotonic index, non-empty text, stable word count
- [x] Never re-score full silence final
- [x] Never close socket on silence; send `start` for next segment
- [x] `speech_start` resets ASR utterance index/line (keeps mushaf cursor)
