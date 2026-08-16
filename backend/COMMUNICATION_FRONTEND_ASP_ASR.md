# 📖 Comprehensive Guide: Frontend ↔ ASP.NET Core ↔ Python ASR Communication Architecture

> **Project:** Hafizun (Real-Time Quran Recitation & Speech Evaluation System)  
> **Target Audience:** Software Engineers (Frontend, Backend, AI/ML), System Architects, Product Managers, and Non-Technical Stakeholders.

---

## 📑 Table of Contents
1. [Executive Non-Technical Overview](#1-executive-non-technical-overview)
   - [The Big Picture](#the-big-picture)
   - [The Three Key Actors](#the-three-key-actors)
   - [The Real-World Analogy](#the-real-world-analogy)
   - [A Step-by-Step Story of Recitation](#a-step-by-step-story-of-recitation)
2. [High-Level Architecture & Communication Protocols](#2-high-level-architecture--communication-protocols)
   - [End-to-End System Diagram](#end-to-end-system-diagram)
   - [Communication Protocols Matrix](#communication-protocols-matrix)
   - [Why the Three-Tier Architecture?](#why-the-three-tier-architecture)
3. [Deep Technical Breakdown: The 7-Phase Lifecycle](#3-deep-technical-breakdown-the-7-phase-lifecycle)
   - [Phase 1: Session Initialization (REST & State Setup)](#phase-1-session-initialization-rest--state-setup)
   - [Phase 2: SignalR Connection & ASR Handshake](#phase-2-signalr-connection--asr-handshake)
   - [Phase 3: Real-Time Audio Capture & Streaming Pipeline](#phase-3-real-time-audio-capture--streaming-pipeline)
   - [Phase 4: Incremental ASR Recognition & Event Dispatch](#phase-4-incremental-asr-recognition--event-dispatch)
   - [Phase 5: ASP.NET Intelligent Processing (Alignment & Scoring)](#phase-5-aspnet-intelligent-processing-alignment--scoring)
   - [Phase 6: Dual-Channel Real-Time SignalR Broadcasting](#phase-6-dual-channel-real-time-signalr-broadcasting)
   - [Phase 7: Segment Completion & Continuous Takes](#phase-7-segment-completion--continuous-takes)
4. [Data Contracts, Event Payloads & Schemas](#4-data-contracts-event-payloads--schemas)
   - [Frontend ↔ ASP.NET Core SignalR Events](#frontend--aspnet-core-signalr-events)
   - [ASP.NET Core ↔ Python ASR WebSocket Events](#aspnet-core--python-asr-websocket-events)
5. [Arabic Normalization & Word Evaluation Logic](#5-arabic-normalization--word-evaluation-logic)
   - [Normalization Rules](#normalization-rules)
   - [Soft Matching & Look-Ahead Engine](#soft-matching--look-ahead-engine)
   - [Status Codes vs. Tashkeel Warnings](#status-codes-vs-tashkeel-warnings)
6. [Engineering Resilience, Concurrency & Edge Cases](#6-engineering-resilience-concurrency--edge-cases)
7. [Technical vs. Non-Technical Summary Table](#7-technical-vs-non-technical-summary-table)

---

# 1. Executive Non-Technical Overview

## The Big Picture
**Hafizun** is an intelligent assistant designed to help Muslims recite and memorize the Holy Quran accurately. When a user recites Quranic verses into their phone or computer microphone, Hafizun listens in real-time, displays what they are saying as live subtitles, and colors each Quranic word on screen:
- 🟢 **Green:** Recited correctly.
- 🔴 **Red:** Pronounced incorrectly or recited a wrong word.
- ⚪ **Muted / Gray:** Skipped or missed word.
- ⚠️ **Warning Icon:** Correct word, but with minor pronunciation or diacritic (*Tashkeel / Harakah*) differences.

To achieve this in milliseconds without noticeable lag, three separate subsystems collaborate continuously.

---

## The Three Key Actors

```
┌─────────────────┐         ┌──────────────────────┐         ┌──────────────────┐
│ 1. The Frontend │ <=====> │ 2. ASP.NET Core      │ <=====> │ 3. Python ASR    │
│ (The Face & UI) │         │ (The Brain & Teacher)│         │ (The AI Ears)    │
└─────────────────┘         └──────────────────────┘         └──────────────────┘
```

### 1. The Frontend (The Face / Interface)
* **What it is:** The web application running inside the user's browser (built with Angular).
* **Its Job:**
  - Listens to the user's microphone using browser audio APIs.
  - Slices the user's voice into tiny audio chunks (e.g., 10 to 20 times per second) and streams them instantly to the backend.
  - Displays two visual surfaces:
    1. **Live Subtitles:** Shows what the AI is hearing as words are being spoken.
    2. **Interactive Quran Page (Mushaf):** Highlights and colors each Quranic word as right, wrong, or skipped.

### 2. The ASP.NET Core Backend (The Brain & Teacher)
* **What it is:** The central server orchestrating the entire experience (built with C# / .NET).
* **Its Job:**
  - Authenticates users and manages recitation sessions.
  - Acts as a secure, high-speed bridge between the browser and the AI engine.
  - Compares the words heard by the AI against the authentic Quranic text (*Word Comparison Engine*).
  - Understands Arabic phonetics and Quranic rules (distinguishing between a real mistake and minor dialect variations).
  - Keeps track of the reading position (*Cursor*) and sends instant color updates to the user.

### 3. The Python ASR Service (The AI Ears)
* **What it is:** A specialized artificial intelligence speech recognition microservice (built with Python & PyTorch).
* **Its Job:**
  - Listens to the raw stream of audio bytes sent from ASP.NET Core.
  - Uses Voice Activity Detection (VAD) to detect when speech starts and stops.
  - Converts acoustic sound waves into Arabic letters and words.
  - Locks in words as soon as it is confident (*word-by-word streaming recognition*), without waiting for the user to finish the entire verse.

---

## The Real-World Analogy

Imagine a classroom with three people:
1. **The Student (Frontend):** Reads Quran out loud into a microphone while looking at a Quran book.
2. **The Stenographer / Transcriber (Python ASR):** Has super-hearing; writes down every spoken word phonetically on a piece of paper as fast as possible.
3. **The Quran Teacher / Sheikh (ASP.NET Core):** Stands in the middle with the Master Quran Copy. The teacher looks at what the transcriber writes, checks the Master Quran, and tells the student: *"Word 1 is perfect (Green), Word 2 had a missing vowel (Green + Warning), Word 3 was incorrect (Red)."*

---

## A Step-by-Step Story of Recitation

```
[ User says: "بِسْمِ" ]
       │
       ▼
1. Microphone captures sound waves and packages them as tiny digital audio packets.
       │
       ▼
2. Frontend shoots audio packets to ASP.NET Core via a persistent live pipe (SignalR).
       │
       ▼
3. ASP.NET Core immediately relays raw audio to the Python ASR AI over a high-speed WebSocket.
       │
       ▼
4. Python ASR figures out the sound is "بِسْمِ" and returns a locked word event.
       │
       ▼
5. ASP.NET Core receives "بِسْمِ", strips diacritics, verifies it matches the first Quranic word,
   advances the cursor to word #2, and issues an evaluation score.
       │
       ▼
6. Frontend paints the word "بِسْمِ" on the Mushaf in bright GREEN and updates the live subtitle!
```

---

# 2. High-Level Architecture & Communication Protocols

## End-to-End System Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as 👤 Reciter (Browser)
    participant FE as 💻 Frontend (Angular)
    participant ASP as ⚙️ ASP.NET Core Backend
    participant ASR as 🧠 Python ASR Service
    participant DB as 🗄️ Quran Database & State

    Note over User, DB: PHASE 1: Session Setup (REST)
    User->>FE: Select Surah/Ayah & Click Start
    FE->>ASP: POST /api/recitation/sessions/start
    ASP->>DB: Load Canonical Quran Words
    DB-->>ASP: Return Word List [GlobalIndex 0..N]
    ASP-->>FE: Return Session ID + Expected Quran Words

    Note over FE, ASR: PHASE 2: Live Channels & Handshake
    FE->>ASP: Connect SignalR (/hubs/recitation) with JWT
    FE->>ASP: Invoke StartStreaming(sessionId)
    ASP->>ASR: Open WebSocket (wss://asr-host/v1/ws/transcribe)
    ASR-->>ASP: {"type": "session_ready", "session_id": "..."}
    ASP->>ASR: {"type": "config", "encoding": "pcm_f32le", "sample_rate": 16000}
    ASP->>ASR: {"type": "start"}

    Note over User, ASR: PHASE 3 & 4: Audio Streaming & ASR Transcription
    User->>FE: Recites into Microphone ("بِسْمِ اللَّهِ")
    loop Every 50ms - 100ms
        FE->>ASP: SignalR SendAudioChunk(float[] samples)
        ASP->>ASR: Binary WebSocket Frame (16kHz mono PCM Float32LE)
    end
    ASR-->>ASP: JSON {"type": "partial", "text": "بِسْمِ"}
    ASP-->>FE: SignalR "PartialTranscript" (Updates Live Subtitle)

    Note over ASR, FE: PHASE 5 & 6: Word Lock, Evaluation & Scoring
    ASR-->>ASP: JSON {"type": "final", "reason": "word_stable", "text": "بِسْمِ", "word_index": 0}
    ASP-->>FE: SignalR "FinalTranscript" (Caption Update)
    rect rgb(240, 248, 255)
        Note over ASP: Comparison Engine:<br/>1. Arabic Normalization<br/>2. Expected vs Spoken Match<br/>3. Cursor Advance (0 -> 1)
    end
    ASP-->>FE: SignalR "WordEvaluationResult" [{wordIndex: 0, status: 1, message: "Correct"}]
    FE->>User: Paint word #0 GREEN on Mushaf

    Note over User, ASR: PHASE 7: Pause & Stop Handling
    ASR-->>ASP: JSON {"type": "vad", "event": "speech_end"}
    ASP-->>FE: SignalR "VadEvent" (Mic Animation)
    User->>FE: Clicks "Stop Recitation"
    FE->>ASP: Invoke StopStreaming()
    ASP->>ASR: {"type": "flush"} then {"type": "stop"}
    ASR-->>ASP: {"type": "final", "utterance_complete": true}
    ASP-->>FE: SignalR "UtteranceComplete"
```

---

## Communication Protocols Matrix

| Communication Link | Transport Protocol | Serialization / Format | Payload Nature | Primary Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend $\to$ ASP.NET (Setup)** | **HTTP/2 (HTTPS)** | JSON / REST DTOs | Request / Response | Authenticate, select Surah/Ayah, fetch Quran words, initialize session. |
| **Frontend $\leftrightarrow$ ASP.NET (Live)** | **WebSockets (WSS)** via **ASP.NET SignalR** | JSON / Array buffers | Full-Duplex Streaming | Push PCM microphone chunks up; receive live transcripts and word scores down. |
| **ASP.NET $\leftrightarrow$ Python ASR (Live)** | **WebSockets (WSS)** via `ClientWebSocket` | Binary (Audio) + JSON (Events) | Full-Duplex Multiplexed | Stream raw PCM bytes directly; consume streaming transcription events. |

---

## Why the Three-Tier Architecture?

A common question is: *Why doesn't the Frontend connect directly to the Python ASR service?*

```
❌ BAD (Direct Connection):
Frontend  ────── WSS Audio ──────►  Python ASR (Exposed to Internet)
          ◄───── Transcripts ─────
          * Security risk: AI service exposed directly without auth.
          * Frontend has to run complex Quran comparison logic (easy to tamper, desynchronized).
          * Heavy computational load on mobile/browser devices.

✅ GOOD (Hafizun 3-Tier Architecture):
Frontend  <═══ SignalR (Auth + SSL) ═══>  ASP.NET Core  <═══ High-Speed Internal WS ═══>  Python ASR
(Thin UI Client)                         (Central Authority & Quran Engine)              (Raw AI Model)
```

1. **Security & Authorization:** ASP.NET Core validates JWT tokens and ensures users only access their own active recitation sessions.
2. **Single Source of Truth:** Quranic text verification, Tajweed/Tashkeel rules, and cursor advancement remain strictly on the backend, preventing client-side discrepancies.
3. **Decoupled AI Engine:** The AI model can be swapped (e.g., from Whisper to Conformer/FastConformer) or scaled independently on GPU servers without changing frontend client code.
4. **Resilience & Connection Pooling:** ASP.NET handles auto-reconnections, heartbeat pings, and audio buffer management transparently.

---

# 3. Deep Technical Breakdown: The 7-Phase Lifecycle

---

## Phase 1: Session Initialization (REST & State Setup)

Before the microphone is opened, the client sets up the recitation session via standard REST APIs.

1. **Frontend Request:**  
   `POST /api/recitation/sessions/start` with payload:
   ```json
   {
     "surahNumber": 1,
     "startAyah": 1,
     "endAyah": 7
   }
   ```
2. **Backend Processing:**  
   - Loads canonical Uthmani Quran words from database into memory.
   - Assigns a zero-based `GlobalIndex` to each expected word:
     - Word 0: `بِسْمِ`
     - Word 1: `اللَّهِ`
     - Word 2: `الرَّحْمَٰنِ`
     - Word 3: `الرَّحِيمِ`
   - Initializes `SessionState` in memory / distributed cache:
     - `Cursor = 0`
     - `WordStatuses = [Hidden, Hidden, ...]`
     - `EvaluationSequence = 0`
3. **Backend Response:** Returns `sessionId` and the full array of expected words for the frontend to render the initial unread (gray) Mushaf page.

---

## Phase 2: SignalR Connection & ASR Handshake

1. **Frontend connects to SignalR Hub:**  
   Frontend connects to `/hubs/recitation` with `Bearer <JWT_TOKEN>`.
2. **Frontend invokes `StartStreaming(sessionId)`:**  
   - Backend validates that the current user owns the `sessionId`.
   - Associates SignalR `ConnectionId` with `sessionId` in `IStreamingConnectionStore`.
   - Adds connection to SignalR group named `sessionId`.
3. **ASP.NET Handshake with Python ASR:**  
   ASP.NET Core's `PythonAsrClient` opens a WebSocket connection to:
   ```text
   wss://<asr-host>/v1/ws/transcribe?model=turbo&preset=low_latency
   ```
   **Strict Handshake Sequence:**
   1. **Server Welcome:** Python ASR sends:
      ```json
      { "type": "session_ready", "session_id": "asr-sess-98765" }
      ```
   2. **Client Config:** ASP.NET Core sends audio encoding specifications:
      ```json
      {
        "type": "config",
        "encoding": "pcm_f32le",
        "sample_rate": 16000,
        "gain": 1.0,
        "preset": "low_latency"
      }
      ```
   3. **Start Transmission:** ASP.NET Core sends:
      ```json
      { "type": "start" }
      ```
   4. **Background Loops:** ASP.NET spawns concurrent `ReceiveLoopAsync` (for incoming events) and `PingLoopAsync` (for periodic keepalives).

---

## Phase 3: Real-Time Audio Capture & Streaming Pipeline

```
[ Browser Microphone ]
         │ (Web Audio API / AudioWorklet)
         ▼ 16,000 Hz, 1 Channel (Mono), 32-bit Float
[ Float32Array Chunks ]
         │
         ▼ SignalR: SendAudioChunk(float[] samples)
[ ASP.NET Core Hub ]
         │ Float32ToPcmBytes (IEEE 754 Little-Endian)
         ▼ Binary WebSocket Frame (4 bytes per sample)
[ Python ASR Worker ]
```

### Technical Audio Specifications:
- **Sample Rate:** `16,000 Hz` (16 kHz is the standard for speech recognition).
- **Channels:** `1` (Mono).
- **Encoding:** `pcm_f32le` (32-bit Float Little-Endian, normalized samples $[-1.0, 1.0]$).
- **Alternative:** `pcm_s16le` (16-bit Signed Integer Little-Endian).
- **Chunk Duration:** $\sim 50\text{ms} - 100\text{ms}$ per packet (800 to 1600 float samples per chunk $\to 3.2\text{KB} - 6.4\text{KB}$).

---

## Phase 4: Incremental ASR Recognition & Event Dispatch

As audio frames enter Python ASR, its neural network and Voice Activity Detector emit streaming events over the WebSocket:

```mermaid
graph TD
    A[Incoming Audio Chunks] --> VAD{Voice Activity Detector}
    VAD -->|Voice Starts| V1["vad (speech_start)"]
    VAD -->|Active Voice| NN[Acoustic & Language Model]
    VAD -->|Silence Detected| V2["vad (speech_end)"]
    
    NN --> P["partial (Provisional Hypothesis)"]
    NN --> S["stable (Locked Prefix Growth)"]
    NN --> F1["final (reason: word_stable)<br/>★ Mid-Ayah Word Lock ★"]
    NN --> F2["final (utterance_complete: true)<br/>★ Ayah Segment Complete ★"]
```

### Event Descriptions:
1. **`vad` (`speech_start` / `speech_end`):** Indicates speech detection for UI animations (pulse effect).
2. **`partial`:** Unstable, fast transcript hypothesis that changes rapidly as the user speaks.
3. **`stable`:** Indicates that a prefix of the sentence is now linguistically stable.
4. **`final` (`reason: "word_stable"`):** **The most critical event.** Emitted when the AI is confident in **exactly one word**. This is the trigger for Quran evaluation.
5. **`final` (`utterance_complete: true`):** Emitted when the user pauses or stops speaking, finalizing the take.

---

## Phase 5: ASP.NET Intelligent Processing (Alignment & Scoring)

When ASP.NET receives a `final` event with `reason: "word_stable"`, it passes it through the **Recitation Pipeline**:

```
[ ASR word_stable Event ]
            │
            ▼
 1. LockedSpokenWordAdapter (Guards & Deduplication)
            │
            ▼
 2. ArabicNormalizer (Strips Tashkeel, Normalizes Alef, etc.)
            │
            ▼
 3. WordComparisonEngine (Exact / Soft Matching + Look-Ahead)
            │
            ▼
 4. SessionState Mutation (Updates Cursor & WordStatuses)
            │
            ▼
 5. SignalR Broadcast: WordEvaluationResult
```

### 1. Guarding & Deduplication (`LockedSpokenWordAdapter`)
Prevents race conditions, repeated bursts, or out-of-order ASR tokens:
- Verifies that `word_index > LastAsrWordIndexInUtterance` (strictly monotonic).
- Rejects practice repetitions (`repeat == true`).
- Synthesizes the locked line history to prevent stale decode regressions.

### 2. Arabic Normalization (`ArabicNormalizer`)
Prepares words for comparison by removing superficial variations:
- Strips diacritics / Tashkeel (`\u064B` to `\u065F`, `\u0670`).
- Removes Tatweel / Kashida (`ـ`).
- Unifies Alef variants (`آ, أ, إ, ٱ` $\to$ `ا`).
- Unifies `ة` $\to$ `ه` and `ى` $\to$ `ي`.

### 3. Comparison & Look-Ahead Engine (`WordComparisonEngine`)
- **Exact Match:** If `Normalize(Expected[Cursor]) == Normalize(Spoken)`, word is marked **`Correct`** and Cursor advances by 1.
- **Soft Match (ASR Tolerance):** If letters differ by allowable phonetic variations (e.g., prefix `و`, `ال`, or `ص` vs `س`), word is marked **`Correct`** with note: *"Minor form difference"*.
- **Look-Ahead (Skipped Word Detection):** If the spoken word does not match `Expected[Cursor]`, the engine checks `Expected[Cursor + 1]`. If it matches, the user skipped a word!
  - `Expected[Cursor]` $\to$ marked **`Missing`**.
  - `Expected[Cursor + 1]` $\to$ marked **`Correct`**.
  - Cursor advances past both!
- **Wrong Word:** If no match is found, `Expected[Cursor]` is marked **`Wrong`**, and the cursor advances so the user is never stuck.

---

## Phase 6: Dual-Channel Real-Time SignalR Broadcasting

ASP.NET Core communicates with the Frontend using two distinct, decoupled UI surfaces:

```
                  ┌───────────────────────────────────────────────┐
                  │          SignalR Event Streams                │
                  └───────┬───────────────────────────────┬───────┘
                          │                               │
                          ▼                               ▼
     ┌─────────────────────────────────────┐  ┌─────────────────────────────────────┐
     │      SURFACE 1: LIVE CAPTION        │  │      SURFACE 2: MUSHAF PAGE         │
     │ (Driven by Transcript Events)       │  │ (Driven by WordEvaluationResult)    │
     ├─────────────────────────────────────┤  ├─────────────────────────────────────┤
     │ • PartialTranscript                 │  │ • WordEvaluationResult (ARRAY)     │
     │ • StableTranscript                  │  │ • Updates Word Colors (Green/Red)   │
     │ • FinalTranscript                   │  │ • Adds Warning Icons (Tashkeel)     │
     │ • Shows live subtitles under mic    │  │ • Advances Mushaf Cursor            │
     └─────────────────────────────────────┘  └─────────────────────────────────────┘
```

> [!IMPORTANT]
> **Golden Rule for Frontend Development:**
> 1. Never color the Mushaf or move the reading cursor based on `PartialTranscript` or `FinalTranscript`.
> 2. The **ONLY** event authorized to modify Mushaf colors, notes, and cursor is `WordEvaluationResult`.

---

## Phase 7: Segment Completion & Continuous Takes

- **Continuous Recitation:** Pauses between verses or silence do **NOT** terminate the session or clear the live Mushaf page.
- **Stopping Recitation (`StopStreaming`):**
  - Triggered when the user presses the "Stop" button.
  - ASP.NET sends `{"type": "flush"}` and `{"type": "stop"}` to Python ASR.
  - Python ASR emits `final (utterance_complete: true)`.
  - ASP.NET sends `UtteranceComplete` to Frontend.
  - **The WebSocket remains open** for subsequent takes!
- **Leaving the Session (`EndStreaming` / Disconnect):**
  - Triggered when leaving the page or finishing the session.
  - ASP.NET gracefully closes and disposes the ASR WebSocket client.

---

# 4. Data Contracts, Event Payloads & Schemas

## Frontend ↔ ASP.NET Core SignalR Events

### 1. `SendAudioChunk` (Frontend $\to$ ASP.NET)
- **Method Name:** `SendAudioChunk`
- **Parameter:** `float[] samples` (Array of IEEE 754 Float32 numbers)

---

### 2. `PartialTranscript` (ASP.NET $\to$ Frontend)
Emitted while speech is ongoing (provisional live caption).
```json
{
  "text": "بِسْمِ اللَّهِ الرَّحْمَٰنِ",
  "stable": "بِسْمِ اللَّهِ",
  "hypothesis": "بِسْمِ اللَّهِ الرَّحْمَٰنِ",
  "words": [
    { "text": "بِسْمِ", "state": "stable" },
    { "text": "اللَّهِ", "state": "stable" },
    { "text": "الرَّحْمَٰنِ", "state": "partial" }
  ],
  "held": false,
  "streaming": true
}
```

---

### 3. `FinalTranscript` (ASP.NET $\to$ Frontend)
Emitted when a word is locked (caption sync).
```json
{
  "text": "الرَّحْمَٰنِ",
  "stableText": "بِسْمِ اللَّهِ الرَّحْمَٰنِ",
  "reason": "word_stable",
  "incremental": true,
  "utteranceComplete": false,
  "isWordFinal": true,
  "wordIndex": 2,
  "repeat": false,
  "chunk": true
}
```

---

### 4. `WordEvaluationResult` (ASP.NET $\to$ Frontend) ★
**The official source of truth for Mushaf word coloring.** Payload is an **Array** of evaluations.

```json
[
  {
    "wordIndex": 0,
    "expectedWord": "بِسْمِ",
    "spokenWord": "بسم",
    "status": 1,
    "notes": [
      {
        "type": "Tashkeel",
        "message": "Missing tashkeel information"
      }
    ],
    "message": "Missing tashkeel information",
    "sequence": 1
  }
]
```

#### Status Enum Definition:
| Status Value (int) | Name | Meaning | Mushaf UI Appearance |
| :---: | :--- | :--- | :--- |
| `0` | `Hidden` | Word not yet reached by reciter | Default / Gray text |
| `1` | `Correct` | Word matched Quran text | **Bright Green** |
| `2` | `Wrong` | Different word or incorrect letters | **Red** |
| `3` | `Missing` | Word was skipped by reciter | **Muted / Dashed outline** |
| `4` | `Extra` | Reciter said extra word not in text | Informational badge |

---

## ASP.NET Core ↔ Python ASR WebSocket Events

### Outgoing: Config Command (ASP.NET $\to$ Python ASR)
```json
{
  "type": "config",
  "encoding": "pcm_f32le",
  "sample_rate": 16000,
  "gain": 1.0,
  "preset": "low_latency"
}
```

### Incoming: `word_stable` Event (Python ASR $\to$ ASP.NET)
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

---

# 5. Arabic Normalization & Word Evaluation Logic

```mermaid
flowchart TD
    A[ASR Spoken Word] --> B[Arabic Normalizer]
    C[Expected Quran Word] --> D[Arabic Normalizer]
    
    B --> E{Exact Normalized Match?}
    D --> E
    
    E -->|Yes| F[Check Tashkeel / Harakat]
    F -->|Same Harakat| G[Status: CORRECT<br/>Notes: None]
    F -->|Different Harakat| H[Status: CORRECT<br/>Notes: Tashkeel Warning ⚠️]
    
    E -->|No| I{Soft Match Rules?}
    I -->|Yes: Clitics / ص vs س| J[Status: CORRECT<br/>Notes: Minor Form Diff ⚠️]
    
    I -->|No| K{Look-Ahead Next Word?}
    K -->|Matches Next Word| L[Word[Cursor] = MISSING<br/>Word[Cursor+1] = CORRECT]
    K -->|No Match| M[Status: WRONG<br/>Cursor Advances]
```

## Normalization Rules
1. **Diacritics Removal:** Eliminates Fatha, Damma, Kasra, Sukun, Tanween, Shadda (`\u064B-\u065F`).
2. **Alef Unification:** `آ, أ, إ, ٱ` become plain `ا`.
3. **Character Normalization:** `ة` becomes `ه`, `ى` becomes `ي`.
4. **Kashida Removal:** Strips `ـ`.

---

# 6. Engineering Resilience, Concurrency & Edge Cases

| Challenge | Potential Failure | Architecture Solution in Hafizun |
| :--- | :--- | :--- |
| **Concurrent Event Processing** | Multiple ASR events arriving while previous evaluation is writing to DB. | `ConcurrentDictionary<string, SemaphoreSlim>` locks processing per session, guaranteeing sequential execution. |
| **Network Jitter / Out-of-Order Packets** | Stale ASR hypotheses overwriting newer confirmed words. | Monotonic guard (`word_index > LastAsrWordIndexInUtterance`) in `LockedSpokenWordAdapter`. |
| **Temporary ASR Socket Disconnect** | User audio lost during recitation. | `SendAudioChunkAsync` catches socket errors and triggers instant `ReplaceAsrClientAsync` reconnection. |
| **Silent Pauses Between Verses** | Premature ayah termination or wiping UI. | VAD events (`speech_start`/`speech_end`) only drive UI pulse animations; they never clear the Mushaf cursor. |
| **Audio Format Mismatches** | Noise / static caused by endianness or float issues. | `Float32ToPcmBytes` performs explicit Little-Endian IEEE 754 byte conversions before transmission. |

---

# 7. Technical vs. Non-Technical Summary Table

| Perspective | Frontend (Angular) | ASP.NET Core Backend | Python ASR Service |
| :--- | :--- | :--- | :--- |
| **Non-Technical Role** | **The Student / Display**<br/>Listens to the user, shows subtitles, and colors the Quran book. | **The Quran Teacher**<br/>Checks student pronunciation against the holy Quran and grades each word. | **The Transcriber**<br/>Fast listener who writes down spoken words in Arabic text in real time. |
| **Technical Responsibility** | Web Audio API mic capture, SignalR client, double-buffered UI rendering. | Session lifecycle, SignalR Hub, ASR WebSocket client, Arabic Normalizer, Word Comparison Engine. | Deep Learning acoustic/language model, VAD, low-latency streaming word locking. |
| **Inputs** | User voice from microphone. | Float32 audio chunk arrays from Frontend; JSON events from Python ASR. | Binary Float32 Little-Endian PCM stream at 16,000 Hz mono. |
| **Outputs** | Real-time DOM updates (Green/Red Mushaf and Live Captions). | `PartialTranscript`, `FinalTranscript`, and `WordEvaluationResult` arrays to Frontend. | `partial`, `stable`, `final (word_stable)`, and `final (utterance_complete)` JSON events. |
| **Primary Protocols** | HTTP/2 REST, SignalR over WebSockets. | ASP.NET Core SignalR Server, `System.Net.WebSockets.ClientWebSocket`. | Native WebSocket Server (`websockets` / `FastAPI` / `uvicorn`). |
| **Performance Target** | 60 FPS UI rendering, zero audio dropouts. | $<10\text{ms}$ comparison & dispatch latency per word lock. | $<200\text{ms}$ time-to-first-word acoustic inference latency. |

---

*Document generated for the Hafizun Project Architecture Documentation Repository.*
