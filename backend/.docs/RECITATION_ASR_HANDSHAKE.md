# Recitation ASR Handshake — Line-by-line guide

This document explains every new/changed piece of the Python ASR handshake, and how to verify it works.

## What we built

When a logged-in user starts a recitation session:

1. ASP.NET creates a session in memory (expected Quran words).
2. ASP.NET opens **one** WebSocket to the Python ASR service.
3. ASP.NET sends the handshake (`config` → `start`).
4. ASP.NET waits for `session_ready`.
5. The live `ClientWebSocket` is stored on that session.
6. When the user ends the session, ASP.NET closes and disposes that socket.

> **Status (2026-08):** Live audio streaming + word-by-word comparison **are implemented**.  
> Canonical contract: [INCREMENTAL_ASR_PROTOCOL.md](./INCREMENTAL_ASR_PROTOCOL.md) (Python ASR **v0.2.54**).  
> This file remains a handshake deep-dive; ignore outdated “not implemented” notes below if any remain.

```text
Client → POST /api/recitation/session/start
       → MediatR StartSessionHandler
       → PythonAsrClient.ConnectAndHandshakeAsync
       → wss://.../v1/ws/transcribe
       ← session_ready
       → store SessionState + AsrClient
       ← 200 { SessionId, StartedAt }

Client → DELETE /api/recitation/session/end/{sessionId}
       → MediatR EndSessionHandler
       → AsrClient.DisposeAsync (CloseAsync + dispose)
       → remove session
       ← 200
```

---

## Files created / changed

| File | Role |
|------|------|
| `Common/Options/RecitationAsrOptions.cs` | Config model for the Python WS URL and audio defaults |
| `Features/Recitation/Asr/IPythonAsrClient.cs` | Contract for one live ASR socket |
| `Features/Recitation/Asr/IPythonAsrClientFactory.cs` | Creates a **new** client per session |
| `Features/Recitation/Asr/PythonAsrClient.cs` | Real WebSocket client + handshake |
| `Features/Recitation/Asr/PythonAsrClientFactory.cs` | Factory implementation |
| `Features/Recitation/Models/SessionState.cs` | Holds `AsrClient` + `AsrSessionId` |
| `Features/Recitation/StartSession/*` | MediatR command/handler/endpoint |
| `Features/Recitation/EndSession/*` | MediatR command/handler/endpoint |
| `appsettings.json` | `RecitationAsr` section |
| `Program.cs` | Options + factory registration; removed direct handler DI |

---

## 1. `RecitationAsrOptions.cs`

```csharp
namespace Hafizun.Common.Options
{
	public class RecitationAsrOptions
	{
		public const string SectionName = "RecitationAsr";
		// ↑ Key used in appsettings.json and Configure<> in Program.cs

		public string BaseUrl { get; set; } =
			"ws://localhost:8000";
		// ↑ Python host (WebSocket Secure). Change if the Lightning Space URL changes.

		public string Path { get; set; } = "/v1/ws/transcribe";
		// ↑ Exact WS path from the Python API guide.

		public string Model { get; set; } = "turbo";
		// ↑ Query param ?model=turbo

		public string Preset { get; set; } = "low_latency";
		// ↑ Query param &preset=low_latency

		public string Encoding { get; set; } = "pcm_f32le";
		// ↑ Sent in the config handshake message.

		public int SampleRate { get; set; } = 16000;
		// ↑ Sent in the config handshake message (Hz).

		public int HandshakeTimeoutSeconds { get; set; } = 15;
		// ↑ Max wait for Connect + session_ready before failing.
	}
}
```

### Matching `appsettings.json`

```json
"RecitationAsr": {
  "BaseUrl": "ws://localhost:8000",
  "Path": "/v1/ws/transcribe",
  "Model": "turbo",
  "Preset": "low_latency",
  "Encoding": "pcm_f32le",
  "SampleRate": 16000,
  "HandshakeTimeoutSeconds": 15
}
```

These values override the C# defaults when the app starts.

---

## 2. `IPythonAsrClient.cs`

```csharp
public interface IPythonAsrClient : IAsyncDisposable
{
	string? SessionId { get; }
	// ↑ Python's session_id from session_ready (not our Hafizun GUID).

	Task ConnectAndHandshakeAsync(CancellationToken cancellationToken = default);
	// ↑ Connect WS + send config/start + wait for session_ready.

	Task SendPcmAsync(ReadOnlyMemory<byte> pcmFloat32Le, CancellationToken cancellationToken = default);
	// ↑ Stub for later: send binary PCM audio frames.

	Task StopAsync(CancellationToken cancellationToken = default);
	// ↑ Stub for later: logical stop without closing the socket.

	Task CloseAsync();
	// ↑ Close the WebSocket when the user session ends.
}
```

`IAsyncDisposable` means callers use `await DisposeAsync()` to close + free the socket safely.

---

## 3. `IPythonAsrClientFactory.cs` + `PythonAsrClientFactory.cs`

```csharp
public interface IPythonAsrClientFactory
{
	IPythonAsrClient Create();
	// ↑ Always returns a brand-new client (new ClientWebSocket).
}

public sealed class PythonAsrClientFactory : IPythonAsrClientFactory
{
	private readonly IOptions<RecitationAsrOptions> _options;
	// ↑ Shared options instance from DI.

	public PythonAsrClientFactory(IOptions<RecitationAsrOptions> options)
	{
		_options = options;
	}

	public IPythonAsrClient Create() => new PythonAsrClient(_options);
	// ↑ One connection per session. Never reuse the same ClientWebSocket across sessions.
}
```

Factory is registered as **singleton**. The factory itself is shared; each `Create()` still builds a new client.

---

## 4. `PythonAsrClient.cs` (the important file)

### Fields and constructor

```csharp
private readonly ClientWebSocket _ws = new();
// ↑ The single live socket for this session.

private readonly RecitationAsrOptions _options;
// ↑ Snapshot of config (URL, encoding, timeout...).

private readonly Uri _url;
// ↑ Full WS URI built once in the constructor.

public PythonAsrClient(IOptions<RecitationAsrOptions> options)
{
	_options = options.Value;
	_url = new Uri(
		$"{_options.BaseUrl.TrimEnd('/')}{_options.Path}" +
		$"?model={Uri.EscapeDataString(_options.Model)}" +
		$"&preset={Uri.EscapeDataString(_options.Preset)}");
}
// Example result:
// wss://...litng.ai/v1/ws/transcribe?model=turbo&preset=low_latency
```

`TrimEnd('/')` avoids double slashes if `BaseUrl` ends with `/`.
`Uri.EscapeDataString` safely encodes query values.

```csharp
public string? SessionId { get; private set; }
// ↑ Filled only after session_ready arrives.
```

### `ConnectAndHandshakeAsync` — step by step

```csharp
using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
timeoutCts.CancelAfter(TimeSpan.FromSeconds(_options.HandshakeTimeoutSeconds));
var ct = timeoutCts.Token;
```

- Links the caller's cancellation (e.g. HTTP request aborted) with a timeout.
- If Python is down or slow, we cancel after `HandshakeTimeoutSeconds`.

```csharp
await _ws.ConnectAsync(_url, ct);
```

Opens the TCP/TLS WebSocket to Python.

```csharp
await SendJsonAsync(new
{
	type = "config",
	encoding = _options.Encoding,
	sample_rate = _options.SampleRate
}, ct);
```

Sends:

```json
{"type":"config","encoding":"pcm_f32le","sample_rate":16000}
```

```csharp
await SendJsonAsync(new { type = "start" }, ct);
```

Sends:

```json
{"type":"start"}
```

```csharp
while (_ws.State == WebSocketState.Open)
{
	var message = await ReceiveJsonAsync(ct);
	if (message.GetProperty("type").GetString() == "session_ready")
	{
		SessionId = message.GetProperty("session_id").GetString();
		return;
	}
}
```

- Keeps reading text JSON frames.
- Ignores intermediate events (e.g. `config_applied`) until `session_ready`.
- Stores Python's `session_id`.
- Returns successfully — socket stays **open** for later audio.

```csharp
throw new InvalidOperationException("WebSocket closed before session_ready.");
```

If the loop ends without `session_ready`, handshake failed.

```csharp
catch
{
	await DisposeAsync();
	throw;
}
```

On any failure: dispose the socket so we never leak a half-open connection, then rethrow so the handler can return `503`.

### Helpers

```csharp
SendPcmAsync(...)
// Later: send binary float32 PCM chunks. Not used in handshake.

StopAsync(...)
// Later: send {"type":"stop"} without closing the socket.

CloseAsync()
// If Open or CloseReceived → send a normal WebSocket close frame.
```

```csharp
private async Task SendJsonAsync(object payload, CancellationToken ct)
{
	var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload));
	await _ws.SendAsync(bytes, WebSocketMessageType.Text, endOfMessage: true, ct);
}
```

- Serializes anonymous objects to JSON.
- Sends as a **Text** WebSocket frame (handshake control messages are text; audio will be binary).

```csharp
private async Task<JsonElement> ReceiveJsonAsync(CancellationToken ct)
{
	var buffer = new byte[8 * 1024];
	using var ms = new MemoryStream();
	WebSocketReceiveResult result;
	do
	{
		result = await _ws.ReceiveAsync(buffer, ct);
		if (result.MessageType == WebSocketMessageType.Close)
			throw new InvalidOperationException("Python closed the WebSocket.");
		ms.Write(buffer, 0, result.Count);
	} while (!result.EndOfMessage);

	return JsonDocument.Parse(ms.ToArray()).RootElement.Clone();
}
```

- Receives possibly fragmented frames into a MemoryStream.
- If Python sends a close frame → throw.
- Parses JSON and `.Clone()` so the `JsonElement` stays valid after `JsonDocument` is disposed.

```csharp
public async ValueTask DisposeAsync()
{
	try { await CloseAsync(); }
	catch { /* ignore close errors */ }
	finally { _ws.Dispose(); }
}
```

Always frees the socket, even if close fails.

---

## 5. `SessionState.cs` additions

```csharp
public string? AsrSessionId { get; set; }
// ↑ Python session_id (for logs / future correlation).

public IPythonAsrClient? AsrClient { get; set; }
// ↑ Live ClientWebSocket wrapper kept for the whole user session.
```

Our Hafizun `SessionId` (GUID) is still the key in `MemoryRecitationSessionStore`.
Python's id is stored separately as `AsrSessionId`.

---

## 6. MediatR StartSession

### Command

```csharp
public class StartSessionCommand : IRequest<RequestResult<StartSessionResponse>>
{
	public int SurahNumber { get; set; }
	public int StartAyah { get; set; }
	public int EndAyah { get; set; }
}
```

`IRequest<...>` makes this a MediatR message. The endpoint does **not** call the handler directly.

### Endpoint

```csharp
IMediator mediator
// ↑ Injected by DI.

RequestResult<StartSessionResponse> res = await mediator.Send(command);
// ↑ MediatR finds StartSessionHandler and runs Handle(...).
```

Also maps `ErrorCode.ServiceUnavailable` → HTTP **503** when Python handshake fails.

### Handler flow

1. Check JWT user (`ICurrentUser` + `UserManager`).
2. Load Quran words for the ayah range from `QuranDbContext`.
3. Build `SessionState` with all words `Hidden`.
4. `asrClientFactory.Create()` → new socket client.
5. `ConnectAndHandshakeAsync` → connect + config + start + wait ready.
6. Attach client to session, store in memory, return success.
7. On any ASR exception → dispose client, return Arabic failure + `ServiceUnavailable`.  
   Session is **not** stored if handshake fails.

---

## 7. MediatR EndSession

### Command

```csharp
public class EndSessionCommand : IRequest<RequestResult<string>>
{
	public string SessionId { get; set; }
}
```

Bound from the route `{sessionId}` via `[AsParameters]`.

### Handler

```csharp
if (session.AsrClient is not null)
{
	await session.AsrClient.DisposeAsync();
	session.AsrClient = null;
}
await sessionStore.RemoveAsync(command.SessionId);
```

Closes the Python WebSocket, then removes the in-memory session.

---

## 8. `Program.cs` wiring

```csharp
builder.Services.Configure<RecitationAsrOptions>(
	builder.Configuration.GetSection(RecitationAsrOptions.SectionName));
// ↑ Binds appsettings "RecitationAsr" → RecitationAsrOptions.

builder.Services.AddSingleton<IPythonAsrClientFactory, PythonAsrClientFactory>();
// ↑ Shared factory; Create() still makes a new client each time.
```

Removed:

```csharp
builder.Services.AddScoped<StartSessionHandler>();
builder.Services.AddScoped<EndSessionHandler>();
```

MediatR already registers handlers via:

```csharp
builder.Services.AddMediatR(typeof(Program).Assembly);
```

---

## How to test that it works

### Prerequisites

1. Python ASR Space is up. Quick checks in a browser or curl:

```text
GET  ws://localhost:8000/health
GET  ws://localhost:8000/ready
```

Expect healthy/ready responses. If `/ready` fails, handshake will time out.

2. Hafizun API running (`dotnet run` from the project folder).
3. A valid JWT access token (login first).

### Test A — Start session (happy path)

```http
POST https://localhost:5001/api/recitation/session/start
Authorization: Bearer <YOUR_ACCESS_TOKEN>
Content-Type: application/json

{
  "surahNumber": 1,
  "startAyah": 1,
  "endAyah": 3
}
```

**Expected:**

- HTTP **200**
- Body like:

```json
{
  "isSuccess": true,
  "message": "تم بدا الجلسة بنجاح.",
  "data": {
    "sessionId": "<guid>",
    "startedAt": "2026-..."
  }
}
```

**Meaning:** Quran words were loaded **and** Python returned `session_ready`. The WebSocket is open and stored.

Copy `sessionId` for the next call.

### Test B — End session

```http
DELETE https://localhost:5001/api/recitation/session/end/<sessionId>
Authorization: Bearer <YOUR_ACCESS_TOKEN>
```

**Expected:**

- HTTP **200**
- Message: `تم الانتهاء من الجلسة بنجاح.`

**Meaning:** Socket closed + session removed.

Call End again with the same id → **404** (`الجلسة غير موجودة.`) — good proof it was cleaned up.

### Test C — Python down / wrong URL (failure path)

Temporarily set a bad URL in `appsettings.json`, e.g.:

```json
"BaseUrl": "wss://127.0.0.1:1"
```

Restart the API, call Start again.

**Expected:**

- HTTP **503**
- Message: `تعذر الاتصال بخدمة التعرف على الصوت. حاول مرة أخرى.`

Revert the URL afterward.

### Test D — Validation / auth

| Case | Expected |
|------|----------|
| No `Authorization` header | **401** |
| `surahNumber: 0` | **400** validation Arabic message |
| `endAyah < startAyah` | **400** |
| End with random GUID | **404** |

### Optional: Swagger UI

1. Open the Swagger UI your app exposes in Development.
2. Authorize with Bearer token.
3. Try `POST /api/recitation/session/start` then `DELETE /api/recitation/session/end/{sessionId}`.

### What success proves

| Observation | Proof |
|-------------|-------|
| Start returns 200 quickly (under ~15s) | Connect + handshake completed |
| Start returns 503 when URL is wrong | Failure path + dispose works |
| End returns 200, second End returns 404 | Close + remove works |
| Two Starts in a row both return different SessionIds | Factory creates a **new** socket per session |

### What this does **not** prove yet

- Sending microphone PCM
- Receiving `partial` / `final` transcripts
- Marking words Correct / Wrong

Those come in the next step on top of the same open `AsrClient`.

---

## Common problems

| Symptom | Likely cause |
|---------|----------------|
| Start always 503 | Python Space sleeping / wrong `BaseUrl` / firewall |
| Start hangs then 503 | Handshake timeout; check `/ready` and increase `HandshakeTimeoutSeconds` |
| 401 on Start | Missing/expired JWT |
| Build warnings only, 0 errors | Normal for this repo; handshake code compiles |

---

## Next step (not done yet)

After handshake is confirmed:

1. Client sends audio over SignalR (or REST) to Hafizun.
2. Hafizun forwards binary PCM via `AsrClient.SendPcmAsync`.
3. Background receive loop reads `partial` / `final` from Python.
4. Compare transcript to `ExpectedWords` and update `WordStatuses`.
5. Push results to the frontend through `RecitationHub`.
