# JARVIS

A voice-first personal AI assistant running as a persistent macOS daemon. Claude is the brain, Whisper handles speech-to-text locally, and ElevenLabs (or Kokoro) handles text-to-speech. Memory lives in SQLite. Everything runs on-device except the LLM call.

**Status:** Work in progress — functional but evolving.

## Why

I wanted an always-on AI assistant that:
- Runs locally on my Mac, not in a browser tab
- Activates with a hotkey (Cmd+Option+J) or wake word
- Remembers things across sessions
- Can read my calendar, set reminders, and access local files
- Speaks naturally and listens naturally — no typing

This is that.

## Architecture

```
┌──────────────────────────────────────────────────┐
│                   index.js                        │
│              (daemon lifecycle)                   │
├──────────┬────────────┬──────────┬────────────────┤
│  voice   │   agent    │ dispatch │   scheduler    │
│  STT/TTS │  Claude    │  tools   │   cron jobs    │
│  hotkey  │  context   │  router  │   briefings    │
├──────────┴────────────┴──────────┴────────────────┤
│                   memory                          │
│          short-term (rolling cache)               │
│          long-term (SQLite + entities)            │
├───────────────────────────────────────────────────┤
│                   tools/                          │
│   calendar | reminders | files | memory | mdlr    │
│          (auto-discovered, self-registering)      │
└───────────────────────────────────────────────────┘
```

### Key design decisions

- **Agent loop stays under 40 lines.** All complexity lives in modules. `core/agent.js` is the thinnest possible orchestrator.
- **Tools are self-registering.** Drop a `.js` file in `tools/` with the right export shape and it's live. No hardcoding in the agent.
- **Two-tier memory.** Short-term is a rolling in-memory cache of recent turns. Long-term is SQLite with structured entity profiles and free-form facts. Session summaries are auto-generated on shutdown.
- **Entity auto-injection.** Mention a known person's name and their profile facts appear in Claude's context automatically — no tool call needed.
- **Backend agnostic.** An adapter layer (`core/backend.js`) lets you swap Claude for local models (Ollama/Qwen) without touching the agent.
- **Confirm-before-write.** Calendar event creation uses a preview → confirm flow. Claude shows you what it'll create before committing.

## Stack

| Layer | Tech |
|-------|------|
| Runtime | Node.js (ESM) |
| Brain | Anthropic SDK / Claude Sonnet 4.6 |
| STT | whisper.cpp (local, ggml-base.en model) |
| TTS | ElevenLabs (cloud) or Kokoro (local, free) |
| Wake word | OpenWakeWord (Python sidecar, pre-trained "hey_jarvis") |
| Hotkey | Cmd+Option+J via node-global-key-listener |
| Memory | better-sqlite3 |
| Scheduler | node-cron |
| Calendar | Apple EventKit via Swift/AppleScript bridge |
| Notifications | macOS native (osascript) |

## Setup

### Prerequisites

- macOS (uses AppleScript, EventKit, launchd)
- Node.js 20+
- [whisper.cpp](https://github.com/ggerganov/whisper.cpp) installed (`brew install whisper-cpp` or build from source)
- Whisper model at `~/.whisper/models/ggml-base.en.bin`
- `sox` for audio capture (`brew install sox`)
- Python 3.10+ (for wake word and Kokoro TTS sidecar)

### Install

```bash
git clone https://github.com/SB379/jarvis-v2.git
cd jarvis-v2
npm install
cp .env.example .env
# Fill in your API keys in .env
```

### Kokoro TTS (optional, free local TTS)

If using Kokoro instead of ElevenLabs, download the model files:
```bash
# Download kokoro-v1.0.int8.onnx (~88MB) and voices-v1.0.bin (~27MB)
# Place in project root
# Set TTS_BACKEND=kokoro in .env
python3 scripts/tts_server.py  # Start the TTS server
```

### Wake word (optional)

```bash
pip install openwakeword pyaudio requests
python3 scripts/wakeword_server.py
# Set WAKE_WORD_ENABLED=true in .env
```

### Run

```bash
npm start        # Launch daemon
npm run dev      # Watch mode (nodemon)
```

Press **Cmd+Option+J** to start a conversation. JARVIS responds "Yeah?" and listens. Session ends after 4 seconds of silence or an end phrase (bye, thanks, done, etc.).

## Tools

| Tool | What it does |
|------|-------------|
| `read_calendar` | Reads Apple Calendar events via EventKit (no OAuth, macOS-native) |
| `create_calendar_event` | Creates calendar events with preview → confirm flow |
| `set_reminder` | Timed reminders with spoken + notification delivery |
| `remember` | Writes facts to long-term memory (free-form or entity-linked) |
| `read_file` | Reads local files (sandboxed to allowed directories) |
| `read_mdlr_context` | Reads project documentation from a linked project |
| `get_person_context` | Looks up stored person profiles by name |

### Adding a tool

Create a file in `tools/` that exports:

```javascript
export const name = 'my_tool';
export const description = 'What it does';
export const inputSchema = {
  type: 'object',
  properties: { /* JSON Schema */ },
  required: []
};
export async function execute(input) {
  return { result: 'done' };
}
```

It's automatically discovered and registered on next startup.

## Proactive behaviors

- **Morning briefing** (8:30am ET, weekdays): Reads today's calendar, recalls relevant memories, and speaks a context-aware briefing.
- **Session summarization**: On shutdown, compresses the conversation into a memory entry and keeps the last 5 turns for continuity.

## Project structure

```
jarvis-v2/
├── index.js                  # Daemon entry point
├── config.js                 # Runtime config (env vars + defaults)
├── core/
│   ├── agent.js              # Claude conversation loop (~40 lines)
│   ├── dispatch.js           # Tool invocation handler
│   ├── backend.js            # LLM backend adapter (Claude / Ollama)
│   ├── voice.js              # STT, TTS, activation, session management
│   └── scheduler.js          # Cron jobs (morning briefing)
├── memory/
│   ├── index.js              # Memory API (all reads/writes go here)
│   ├── short-term.js         # Rolling message cache
│   ├── long-term.js          # SQLite persistence + entity management
│   └── schema.sql            # DB schema (append-only)
├── tools/                    # Auto-discovered tool modules
├── behaviors/
│   └── default.md            # System prompt
└── scripts/
    ├── calendar.swift        # Apple EventKit bridge
    ├── wakeword_server.py    # OpenWakeWord listener
    ├── tts_server.py         # Kokoro TTS HTTP server
    └── notify.sh             # macOS notification helper
```

## What's working

- Voice conversations (hotkey activation, STT, TTS, multi-turn sessions)
- Claude tool calling (calendar read/write, reminders, memory, files)
- Persistent memory across sessions (facts, entities, session summaries)
- Morning briefings
- Session summarization on shutdown
- Entity auto-injection
- Dual TTS backends (ElevenLabs cloud / Kokoro local)
- Local model fallback via Ollama adapter

## What's next

- Vector embeddings for semantic memory recall (schema columns reserved)
- Persistent reminders (currently in-memory only)
- Custom behaviors system (DB table exists, not yet wired)
- Dedicated microphone for always-on wake word
- More tools (web search, smart home, etc.)

## Learnings

Things I figured out building this:

### What worked

1. **whisper.cpp is fast enough for real-time.** The base.en model transcribes a typical voice turn in under a second on an M-series Mac. No cloud API needed. Local STT was a strict requirement — I didn't want voice data leaving my machine.

2. **Sox silence detection is surprisingly good** for end-of-utterance detection. 1.5s of silence at 1% amplitude threshold works well for natural conversation. I expected to need VAD (voice activity detection) but sox's built-in silence detection handles it.

3. **Session summarization is essential** for a persistent assistant. Without it, context either bloats until you hit token limits or gets lost between restarts. The pattern: compress full conversation to a summary, store it, keep the last 5 turns for continuity. This gives JARVIS a sense of "yesterday we were talking about X."

4. **Entity auto-injection > explicit tool calls** for personal context. When I say "what's Mom's birthday," JARVIS shouldn't need to call a tool — her profile should already be in the system prompt. Pattern matching on known entity names and injecting their facts into context is seamless.

5. **The confirm-before-write pattern catches real mistakes.** Claude occasionally gets dates wrong from voice transcription (e.g., "next Thursday" → wrong date). The preview step ("I'll schedule X for Y — does that look right?") prevents bad calendar entries.

6. **Keeping the agent loop tiny forces good architecture.** The 40-line constraint on `agent.js` means complexity has to go somewhere well-structured. It's a forcing function for modularity.

7. **AppleScript/Swift bridges are underrated.** No OAuth tokens, no third-party calendar APIs, no API keys — just native macOS system access with a one-time permission prompt. The Swift EventKit bridge is ~40 lines and covers everything I need.

8. **Self-registering tools are worth the upfront investment.** Drop a file in `tools/` and it's live. No wiring, no imports, no registration calls. Makes adding capabilities trivial.

### What didn't work (yet)

1. **Wake word detection needs a dedicated mic.** OpenWakeWord works, but sharing the laptop mic with everything else (calls, music, other apps) creates conflicts. The wake word is disabled by default until I get a dedicated USB mic for always-on listening.

2. **In-memory reminders don't survive restarts.** Reminders use `setTimeout` — they vanish if the daemon restarts. This needs to move to SQLite with a scheduler that rehydrates pending reminders on startup. Haven't gotten to it yet.

3. **Memory recall is keyword-based, not semantic.** The schema has `embedding` columns reserved for vector search, but right now memory recall is just substring matching. This means "what did I say about the project?" works if the memory contains "project," but misses semantically similar entries stored with different words.

4. **Voice latency is noticeable.** The full loop — listen → transcribe → Claude API → TTS → playback — takes 3-5 seconds in practice. Most of that is the Claude API call. Local models (Ollama) are faster but significantly dumber. There's no good middle ground yet.

5. **No streaming TTS.** The current flow waits for Claude's full response, then sends the entire text to TTS, then plays it. Streaming TTS (start speaking while Claude is still generating) would cut perceived latency significantly but adds complexity around partial utterances and interruption handling.

6. **No interruption handling.** If JARVIS is mid-sentence and I want to cut in, there's no mechanism for that. It plays the full audio and then listens. Real assistants handle barge-in — this one doesn't yet.

7. **Conversation timeout is a blunt instrument.** 4 seconds of silence ends the session. But sometimes I'm just thinking, or looking something up. A smarter approach would combine silence detection with conversational signals (was the last exchange a question? was it a terminal statement?).

8. **The Ollama adapter is brittle.** It translates between Anthropic and OpenAI message formats, which mostly works but breaks on edge cases (tool results with complex schemas, multi-turn tool calling). It's a shim, not a real abstraction.

### What I'd do differently

- **Start with streaming TTS from day one.** The perceived latency difference is massive and retrofitting it is painful.
- **Use a proper task queue for reminders** instead of in-memory timers. Should have been SQLite-backed from the start.
- **Build the vector embedding pipeline early.** Keyword memory recall works for ~50 memories but won't scale. The longer I wait, the more memories I have to backfill embeddings for.

## License

Personal project. Not currently licensed for redistribution.
