# Incremental ASR Protocol (ASP.NET ↔ Python ↔ Frontend)

Matches Python ASR live word-lock contract (incl. gap-repair / `طباقا` catch-up).

ASP follows the Python **word-by-word live** contract:
`partial` for live preview, `stable` for locked-prefix UI (+ score when the locked line grows),
`final(word_stable)` for primary mushaf scoring, `final(manual_stop)` for take end.

Python owns: ASR, VAD, word locking, gap-repair.  
ASP.NET owns: mic capture, SignalR UI, persistence, **comparison / mushaf matching**.

---

## Continuous take until Stop (live captions)

- Live caption grows for the whole mic take; **silence does not end it**.
- Finish / history / `UtteranceComplete` only on `manual_stop` or `utterance_complete=true`.
- Do **not** clear live buffers on `vad` `speech_start` / `speech_end` / `scroll` / `context_scroll`.
- `partial.text` **replaces** the live line (never append blindly; never score from partial).
- FE: `StopStreaming` = ASR stop (socket stays open); `EndStreaming` = leave / dispose socket.

See [LIVE_CAPTIONS_CONTRACT.txt](./LIVE_CAPTIONS_CONTRACT.txt).

---

## Handshake

1. Connect: `{BaseUrl}/v1/ws/transcribe?model=turbo&preset=low_latency`
2. Send config (matches Python `/v1/protocol` frontend_quickstart):

```json
{
  "type": "config",
  "encoding": "pcm_f32le",
  "sample_rate": 16000,
  "gain": 1.0,
  "preset": "low_latency"
}
```

3. Send `{ "type": "start" }`
4. **Wait for** `session_ready` (then stream PCM)
5. Stream binary PCM (`pcm_f32le`, mono, 16 kHz)

> Do not reconnect per audio chunk. One WebSocket per user session.  
> FE must resample mic audio to **16 kHz mono** before `SendAudioChunk` — ASP does not resample.

Optional: `{ "type": "flush" }` to force finalize; `{ "type": "stop" }` for logical stop.

**Socket never closes on silence/stop.** After a segment ends, ASP sends `start` again for the next take.

---

## Decision table (comparison engine)

| Incoming Python event | `OnLockedWord`? | `OnUtteranceComplete`? | SignalR |
|-----------------------|-----------------|------------------------|---------|
| `partial` | **No** | No | `PartialTranscript` |
| `stable` (locked prefix grew) | **Yes** — catch-up from longer locked line (phrase chunk / gap-repair) | No | `StableTranscript` + `WordEvaluationResult` |
| `stable` (no growth vs locked) | **No** | No | `StableTranscript` |
| `vad` (incl. `scroll` / `context_scroll`) | **No** — keep scoring; do not reset cursor | No | `VadEvent` |
| `final` + `reason=word_stable` + `incremental!=false` | **Yes** — from `stable_text` growth (`incremental` missing ⇒ true) | No | slim `FinalTranscript` + `WordEvaluationResult` |
| `final` + `manual_stop` / `utterance_complete` | Optional tail catch-up only | **Yes** (finalize) | `FinalTranscript` + `UtteranceComplete` |
| `metrics` / `info` / `pong` / `session_ready` | No | No | (swallowed) |
| `error` | No | No | `AsrError` |
| `session_end` | No | No | `AsrSessionEnd` (socket stays open) |

---

## Accept guards (`LockedSpokenWordAdapter`)

ACCEPT mid-take lock **iff**:

1. `type == "final"`
2. `reason == "word_stable"`
3. `incremental != false` (missing `incremental` counts as true)
4. `utterance_complete != true` (and not `manual_stop`)
5. `repeat != true`
6. `stable_text` (or synthesized line) does **not shrink** vs previous locked caption
7. Line grew **or** changed (not an identical duplicate)

**Also** accept locked-prefix growth from `type=stable` when the locked line is strictly longer than `LockedTranscript` (phrase chunk / gap-repair catch-up). Never score from `partial`.

Then:

```text
lockedLine = stable_text   // source of truth (gap-repair safe)
newWords   = tokens(lockedLine)[prevCount..]
→ ComparisonEngine.OnLockedWord(...)  // cumulative align on full lockedLine
→ LockedTranscript = lockedLine
```

**Do not** gate primarily on `word_index` — gap-repair / scroll may lag or repeat index while `stable_text` still grows.

On utterance complete / session_end only:  
`LastAsrWordIndexInUtterance = -1`, `LockedTranscript = ""`  
(mushaf cursor is **kept**)

---

## Word-by-word final (primary compare input)

```json
{
  "type": "final",
  "text": "طِبَاقا",
  "reason": "word_stable",
  "incremental": true,
  "utterance_complete": false,
  "stable_text": "تَبَارَكَ ... سَمَاوَاتٍ طِبَاقا",
  "repeat": false
}
```

→ slim `FinalTranscript` (caption first) → `OnLockedWord` (full `stable_text`) → `WordEvaluationResult[]`.

Gap-repair may append a previously dropped word (e.g. `طباقا`) into `stable_text`. Treat `stable_text` growth as catch-up: advance any newly appeared locked tokens.

## Utterance complete (finalize only)

```json
{
  "type": "final",
  "text": "…",
  "reason": "manual_stop",
  "incremental": false,
  "utterance_complete": true,
  "stable_text": "…"
}
```

→ optional tail catch-up from `stable_text`, then `UtteranceComplete`. **Not** the main scoring path.

---

## FE rules

1. Never color mushaf from `PartialTranscript` / `StableTranscript` / `FinalTranscript`.
2. Only `WordEvaluationResult` drives green/red/missing (`message`, `sequence`).
3. `isWordFinal` ≠ ayah finished; `utteranceComplete` / `UtteranceComplete` = segment done.
4. Locked caption is monotonic (never shrink mid-utterance).
5. Apply the full eval array in order (one SignalR message per spoken lock).

See also: [FRONTEND_WORD_EVALUATION_GUIDE.md](./FRONTEND_WORD_EVALUATION_GUIDE.md)

---

## Scoring policy

- Primary input: `word_stable` → compare via cumulative `stable_text` alignment (exact then soft).
- Arabic normalization before lexical compare (tashkeel strip, alef fold) — `ArabicNormalizer`.
- Adapter: do not drop locks when `word_index` is stale if `stable_text` grew; synthesize line from previous + `text` when `stable_text` briefly missing.

---

## Acceptance checklist

- [x] Config: `pcm_f32le` + `16000` + `gain` + `preset`
- [x] Stream mono 16 kHz float32; one WS per session
- [x] Forward `partial` / `stable` / `vad`
- [x] Score `word_stable` (`incremental` missing ⇒ true); also catch up when `stable` locked prefix grows
- [x] `stable_text` is monotonic source of truth (multi-word catch-up)
- [x] Continue through `context_scroll` (no scoring pause / cursor reset)
- [x] Never re-score full silence/`manual_stop` as the primary path
- [x] Never close socket on silence; send `start` for next take
- [x] Do **not** reset locked caption on `speech_start`
