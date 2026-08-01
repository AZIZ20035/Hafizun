# Incremental ASR Protocol (ASP.NET ↔ Python ↔ Frontend)

ASP follows the Python **word-by-word live** contract:
`partial` / `stable` for live UI, `final(word_stable)` for mushaf scoring, `final(utterance_complete)` for segment end.

---

## Handshake

1. Connect: `{BaseUrl}/v1/ws/transcribe?model=turbo&preset=low_latency`
2. Send config:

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
4. Wait for `session_ready`
5. Stream binary PCM (`pcm_f32le`, mono, 16 kHz)

**Socket never closes on silence/stop.** After a segment ends, ASP sends `start` again for the next ayah.

---

## Scoring rule (ASP)

| Event | Score mushaf? | SignalR |
|-------|---------------|---------|
| `partial` | **No** | `PartialTranscript` (caption) |
| `stable` | **No** | `StableTranscript` (locked caption) |
| `vad` | **No** | `VadEvent` (`speech_start` resets utterance buffers) |
| `final` + `word_stable` / `incremental` | **Yes — one word** (`text`) | `FinalTranscript` + `WordEvaluationResult` |
| `final` + `utterance_complete` | **No re-score** | `FinalTranscript` + `UtteranceComplete` |
| `session_end` | No | `AsrSessionEnd` |

ASP does **not** split complete ayahs into words anymore. Python already locks words one-by-one.

---

## Word-by-word final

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

→ `CompareNextWord(text)` → emit `WordEvaluationResult` immediately.

## Utterance complete

```json
{
  "type": "final",
  "text": "بِسْمِ … الرَّحِيمِ",
  "reason": "silence_endpoint",
  "utterance_complete": true,
  "stable_text": "…"
}
```

→ history / UI only. Optional Quran meta (`surah`, `ayah`, `quran_aligned`, …) forwarded on `FinalTranscript` / `UtteranceComplete`.

---

## FE rules

1. Never color mushaf from `PartialTranscript` / `StableTranscript` / `FinalTranscript`.
2. Only `WordEvaluationResult` drives green/red/missing.
3. `isWordFinal` ≠ ayah finished; `utteranceComplete` / `UtteranceComplete` = segment done.
4. Locked caption is monotonic (never shrink mid-utterance).

---

## Acceptance

- [x] Config: `pcm_f32le` + `16000` + `gain` + `preset`
- [x] Stream mono 16 kHz float32
- [x] Forward `partial` / `stable` / `vad`
- [x] Score only `word_stable` one word
- [x] Never re-score full silence final
- [x] Never close socket on silence; send `start` for next segment
