# Recitation audio pipeline hardening — change log

This document lists every fix applied after the hard review of  
**Frontend → SignalR → ASP.NET → Python ASR**.

## Summary

The streaming path was made production-safer: one ASR lifecycle, concurrent-send protection, a Python receive loop with FE push, reconnect on dead sockets, auth/ownership checks, chunk validation, larger SignalR messages, and keepalive pings.

---

## 1. `PythonAsrClient` (`Features/Recitation/Asr/`)

### What changed
- Added `IsConnected`.
- Added `MessageReceived` event (`AsrServerEvent`).
- Added `PingAsync`.
- **Send lock (`SemaphoreSlim`)** so PCM/JSON sends never overlap on one `ClientWebSocket`.
- After `session_ready`, starts:
  - **Receive loop** — drains Python events (`partial`, `final`, `error`, …).
  - **Ping loop** — sends `{"type":"ping"}` every `PingIntervalSeconds`.
- `SendPcmAsync` rejects chunks whose length is not divisible by 4 (`pcm_f32le`).
- Safer dispose: cancel loops → wait briefly → close → dispose.
- New type: `AsrServerEvent.cs`.

### Why
Fixes connection stalls from unread Python messages, concurrent `SendAsync` crashes, and idle proxy/Space drops.

---

## 2. ASR lifecycle ownership

### What changed
- **`StartSessionHandler` no longer opens Python.**  
  It only creates `SessionState` (words + `UserId`) in memory.
- **Python connect/handshake happens in `StartStreaming`** via `RecitationStreamingService`.
- Stop/disconnect/`EndSession` all go through `StopStreamingAsync` (single cleanup path).

### Why
Avoids idle ASR sockets dying between REST start and first audio, and removes double-open / double-close races.

---

## 3. `SessionState`

### What changed
- Added `UserId` (owner).
- Added `AsrMessageHandler` (so event handlers can be unsubscribed cleanly).

### Why
Ownership checks + no duplicate transcript handlers.

---

## 4. `RecitationStreamingService`

### What changed
- Registered as **Singleton** (was Scoped) so ASR event handlers stay alive.
- If `AsrClient` is missing or `!IsConnected` → **dispose + reconnect + re-handshake**.
- One automatic retry on PCM send failure (reconnect then resend once).
- Validates PCM:
  - non-empty
  - length `% 4 == 0`
  - length ≤ `MaxPcmChunkBytes`
- Wires Python events to SignalR group:
  - `PartialTranscript` (string)
  - `FinalTranscript` (string)
  - `AsrError` (string)
  - `AsrSessionEnd`
- Cleanup is best-effort (stop/dispose errors logged, not thrown).

### Why
Fixes dead-socket lockout, format bombs, and “audio sent but FE hears nothing”.

---

## 5. `RecitationHub`

### What changed
- Added `[Authorize]` — JWT required (use `accessTokenFactory`).
- Injects session store; **verifies `session.UserId ==` current user**.
- `SendAudioChunk`:
  - rejects null/empty
  - requires prior `StartStreaming` (also after reconnect)
  - maps validation errors to `HubException` with clear text
- `OnDisconnectedAsync` stops ASR, clears mapping, leaves group.
- Removed noisy `Console.WriteLine` debug dumps (uses `ILogger`).

### Hub methods (client → server)

| Method | Purpose |
|--------|---------|
| `StartStreaming(sessionId)` | Own session check → open/reuse ASR → map connection → join group |
| `SendAudioChunk(byte[] audio)` | Forward PCM to Python |
| `StopStreaming()` | Close ASR + unmap + leave group |

### Hub events (server → client)

| Event | Payload |
|-------|---------|
| `PartialTranscript` | `string` |
| `FinalTranscript` | `string` |
| `AsrError` | `string` |
| `AsrSessionEnd` | (none) |

---

## 6. Connection store

### What changed
- Added `RemoveBySessionIdAsync`.
- `EndSession` clears all hub mappings for that session.

### Why
Prevents orphaned `connectionId → sessionId` after REST end.

---

## 7. `EndSessionHandler` / endpoint

### What changed
- Ownership check → `403 Forbidden` if another user.
- Calls `streamingService.StopStreamingAsync` then `connectionStore.RemoveBySessionIdAsync` then removes session.
- Endpoint maps `Forbidden` to HTTP 403.

---

## 8. `Program.cs` / config

### What changed
- `AddSignalR`:
  - `MaximumReceiveMessageSize = 256 KB` (JSON/base64 audio headroom)
  - `EnableDetailedErrors` in Development
- Streaming service DI: **Singleton**
- `RecitationAsr` options extended:
  - `PingIntervalSeconds` (default 20)
  - `MaxPcmChunkBytes` (default 131072)

---

## Frontend contract (must follow)

```text
1. Login → accessToken
2. POST /api/recitation/session/start → sessionId
3. Hub connect with accessTokenFactory (JWT required)
4. invoke StartStreaming(sessionId)
5. send pcm_f32le mono 16kHz chunks via SendAudioChunk(ArrayBuffer/byte[])
6. listen: PartialTranscript / FinalTranscript / AsrError
7. on SignalR reconnect → StartStreaming(sessionId) again
8. StopStreaming → DELETE /api/recitation/session/end/{sessionId} → connection.stop()
```

### Audio format (strict)
- Encoding: **pcm_f32le** (float32 little-endian, samples in [-1, 1])
- Sample rate: **16000**
- Channels: **1 (mono)**
- Chunk size: prefer ~20–40 ms; must be `length % 4 == 0`; max **128 KB** by default

Example listen:

```ts
connection.on('PartialTranscript', (text: string) => { /* ... */ });
connection.on('FinalTranscript', (text: string) => { /* ... */ });
connection.on('AsrError', (message: string) => { /* ... */ });
```

---

## Files touched

| File | Change |
|------|--------|
| `Asr/IPythonAsrClient.cs` | New API surface |
| `Asr/AsrServerEvent.cs` | **New** |
| `Asr/PythonAsrClient.cs` | Lock, loops, ping, validation |
| `Models/SessionState.cs` | UserId + handler |
| `StartSession/StartSessionHandler.cs` | No ASR open |
| `Services/RecitationStreamingService.cs` | Reconnect, push, validate |
| `Hubs/RecitationHub.cs` | Authorize, ownership, safer audio |
| `Stores/IStreamingConnectionStore.cs` | RemoveBySessionId |
| `Stores/MemoryStreamingConnectionStore.cs` | Implementation |
| `Stores/MemoryRecitationSessionStore.cs` | Cleanup unused using |
| `EndSession/EndSessionHandler.cs` | Ownership + full cleanup |
| `EndSession/EndSessionEndpoint.cs` | 403 mapping |
| `Program.cs` | SignalR size + singleton streaming |
| `appsettings.json` | Ping + max chunk |
| `Common/Options/RecitationAsrOptions.cs` | New settings |

---

## What was intentionally not done (later)

- Word-level matching (`WordStatuses` / cursor) against transcripts
- MessagePack protocol (size limit raise is enough for now)
- Cookie/ticket auth instead of query-string JWT
- Multi-instance shared session store (still in-memory / single node)
