import { spawn, execSync } from 'child_process'
import { writeFileSync, readFileSync, unlinkSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import http from 'http'
import { ElevenLabsClient } from 'elevenlabs'
import { GlobalKeyboardListener } from 'node-global-key-listener'
import config from '../config.js'

// --- Tunable constants ---
const SAMPLE_RATE        = 16000
const CHANNELS           = 1
const BIT_DEPTH          = 16
const SILENCE_DURATION   = 1.5    // seconds of silence before stopping capture
const SILENCE_THRESHOLD  = '1%'   // amplitude threshold for silence detection

// --- Validate env at module load, not at call time ---
if (!config.elevenLabsApiKey)  throw new Error('ELEVENLABS_API_KEY is not set')
if (!config.elevenLabsVoiceId) throw new Error('ELEVENLABS_VOICE_ID is not set')

// --- Check binaries and model at module load ---
try {
  execSync('which sox', { stdio: 'ignore' })
} catch {
  throw new Error('sox not found. Install with: brew install sox')
}

try {
  execSync(`command -v "${config.whisperBin}"`, { stdio: 'ignore', shell: true })
} catch {
  throw new Error(`${config.whisperBin} not found. Install with: brew install whisper-cpp`)
}

if (!existsSync(config.whisperModel)) {
  throw new Error(`Whisper model not found: ${config.whisperModel}`)
}

// --- Clients ---
const elevenlabs = new ElevenLabsClient({ apiKey: config.elevenLabsApiKey })

// --- WAV header builder ---
function buildWavBuffer(pcmBuffer, sampleRate = SAMPLE_RATE, channels = CHANNELS, bitDepth = BIT_DEPTH) {
  const byteRate   = sampleRate * channels * (bitDepth / 8)
  const blockAlign = channels * (bitDepth / 8)
  const dataSize   = pcmBuffer.length
  const header     = Buffer.alloc(44)

  header.write('RIFF', 0)
  header.writeUInt32LE(36 + dataSize, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)          // fmt chunk size
  header.writeUInt16LE(1, 20)           // PCM audio format
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(bitDepth, 34)
  header.write('data', 36)
  header.writeUInt32LE(dataSize, 40)

  return Buffer.concat([header, pcmBuffer])
}

// --- Local transcription: WAV buffer → whisper-cli → transcript string or null ---
function transcribe(wavBuffer) {
  const id     = Date.now()
  const tmpWav = join(tmpdir(), `jarvis-${id}.wav`)
  const tmpOut = join(tmpdir(), `jarvis-${id}`)  // -of path (no extension)
  const tmpTxt = `${tmpOut}.txt`                 // whisper-cli writes <of>.txt

  try {
    writeFileSync(tmpWav, wavBuffer)
    execSync(
      `"${config.whisperBin}" -m "${config.whisperModel}" -f "${tmpWav}" -l en -np -otxt -of "${tmpOut}"`,
      { stdio: 'pipe' }
    )
    const transcript = readFileSync(tmpTxt, 'utf8').trim()
    return transcript.length > 0 ? transcript : null
  } catch (err) {
    throw new Error(`whisper-cli transcription failed: ${err.message}`)
  } finally {
    try { unlinkSync(tmpWav) } catch {}
    try { unlinkSync(tmpTxt) } catch {}
  }
}

// --- Listen: mic → whisper-cli → transcript string (or null on silence) ---
export const startListening = async () => {
  const chunks = []

  return new Promise((resolve, reject) => {
    const sox = spawn('sox', [
      '-d',
      '-r', String(SAMPLE_RATE),
      '-c', String(CHANNELS),
      '-b', String(BIT_DEPTH),
      '-e', 'signed-integer',
      '-t', 'raw', '-',
      'silence',
      '1', '0.1', SILENCE_THRESHOLD,
      '1', String(SILENCE_DURATION), SILENCE_THRESHOLD,
    ])

    sox.stdout.on('data', chunk => chunks.push(chunk))
    sox.stderr.on('data', () => {})  // sox prints progress info to stderr

    sox.on('error', err => {
      if (err.code === 'ENOENT') {
        reject(new Error('sox not found. Install with: brew install sox'))
      } else {
        reject(new Error(`sox capture error: ${err.message}`))
      }
    })

    sox.on('close', () => {
      try {
        const pcm = Buffer.concat(chunks)
        if (pcm.length === 0) { resolve(null); return }

        const wav        = buildWavBuffer(pcm)
        const transcript = transcribe(wav)
        resolve(transcript)
      } catch (err) {
        reject(err)
      }
    })
  })
}

// --- Speak: text → ElevenLabs stream → sox playback ---
const speakElevenLabs = async (text) => {
  let audioStream
  try {
    audioStream = await elevenlabs.textToSpeech.convertAsStream(
      config.elevenLabsVoiceId,
      {
        text,
        model_id: 'eleven_turbo_v2_5',
        optimize_streaming_latency: 3,
      }
    )
  } catch (err) {
    throw new Error(`ElevenLabs TTS request failed: ${err.message}`)
  }

  await new Promise((resolve, reject) => {
    const sox = spawn('sox', ['-t', 'mp3', '-', '-d'])

    sox.stderr.on('data', () => {})  // suppress sox info output
    sox.stdin.on('error', () => {})  // suppress EPIPE if sox exits early

    sox.on('error', err => reject(new Error(`sox playback error: ${err.message}`)))
    sox.on('close', code => {
      if (code === 0 || code === null) resolve()
      else reject(new Error(`sox exited with code ${code}`))
    })

    ;(async () => {
      try {
        for await (const chunk of audioStream) {
          if (!sox.stdin.writable) break
          sox.stdin.write(chunk)
        }
        sox.stdin.end()
      } catch (err) {
        sox.stdin.destroy()
        reject(new Error(`ElevenLabs streaming error: ${err.message}`))
      }
    })()
  })
}

// --- Kokoro TTS server lifecycle ---
let ttsProcess = null

export const startTTSServer = async () => {
  if (config.ttsBackend !== 'kokoro') return

  const env = {
    ...process.env,
    TTS_PORT:      config.ttsPort,
    TTS_VOICE:     config.ttsVoice,
    KOKORO_MODEL:  config.kokoroModel,
    KOKORO_VOICES: config.kokoroVoices,
  }

  ttsProcess = spawn('python3', ['scripts/tts_server.py'], {
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  })

  ttsProcess.on('error', (e) => {
    throw new Error(`TTS server failed to start: ${e.message}`)
  })

  const url     = `http://127.0.0.1:${config.ttsPort}/health`
  const start   = Date.now()
  const timeout = 15000

  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(url)
      if (res.ok) {
        console.log('[tts] Kokoro server ready')
        return
      }
    } catch {}
    await new Promise(r => setTimeout(r, 300))
  }
  throw new Error('TTS server did not start within 15 seconds')
}

export const stopTTSServer = () => {
  if (ttsProcess) {
    ttsProcess.kill()
    ttsProcess = null
  }
}

// --- Speak: text → Kokoro server → sox playback ---
const speakKokoro = async (text) => {
  const res = await fetch(`http://127.0.0.1:${config.ttsPort}/speak`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ text, voice: config.ttsVoice }),
  })

  if (!res.ok) throw new Error(`TTS server error: ${res.status}`)

  const buf = Buffer.from(await res.arrayBuffer())

  await new Promise((resolve, reject) => {
    const sox = spawn('sox', ['-t', 'wav', '-', '-d'])
    sox.on('close', resolve)
    sox.on('error', reject)
    sox.stdin.on('error', () => {})
    sox.stdin.end(buf)
  })
}

// --- Speak router ---
export const speak = async (text) => {
  if (!text || text.trim().length === 0) return
  if (config.ttsBackend === 'kokoro') {
    return speakKokoro(text)
  }
  return speakElevenLabs(text)
}

// --- Wake word server ---
const WAKEWORD_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../scripts/wakeword_server.py')
let wakeWordProcess  = null
let wakeWordServer   = null
let wakeWordResolver = null

export const startWakeWordServer = async () => {
  // HTTP server that receives POST /wake from the Python sidecar
  wakeWordServer = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/wake') {
      res.writeHead(200)
      res.end()
      if (wakeWordResolver) {
        const resolve = wakeWordResolver
        wakeWordResolver = null
        resolve('wakeword')
      }
    } else {
      res.writeHead(404)
      res.end()
    }
  })

  await new Promise(r => wakeWordServer.listen(5003, '127.0.0.1', r))
  console.log('[wakeword] webhook server listening on :5003')

  const env = {
    ...process.env,
    WAKE_WORD:      config.wakeWord,
    WAKE_WEBHOOK:   config.wakeWebhook,
    WAKE_THRESHOLD: config.wakeThreshold,
  }

  wakeWordProcess = spawn('python3', [WAKEWORD_SCRIPT], {
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  })

  wakeWordProcess.on('error', e => console.error('[wakeword] process error:', e.message))

  // Wait for model to load (~3s)
  await new Promise(r => setTimeout(r, 3000))
}

export const stopWakeWordServer = () => {
  if (wakeWordProcess) { wakeWordProcess.kill(); wakeWordProcess = null }
  if (wakeWordServer)  { wakeWordServer.close(); wakeWordServer  = null }
}

export const waitForWakeWord = () => new Promise(resolve => {
  wakeWordResolver = resolve
})

// --- Global hotkey (Cmd+Option+J) ---
let hotkeyListener = null
let hotkeyResolver = null

export const startHotkeyListener = () => {
  hotkeyListener = new GlobalKeyboardListener()
  hotkeyListener.addListener((e, down) => {
    if (
      e.state === 'DOWN' &&
      e.name  === 'J' &&
      down['LEFT META']  &&
      down['LEFT ALT']
    ) {
      if (hotkeyResolver) {
        const resolve = hotkeyResolver
        hotkeyResolver = null
        resolve('hotkey')
      }
    }
  })
  console.log('[hotkey] Cmd+Option+J registered')
}

export const stopHotkeyListener = () => {
  if (hotkeyListener) {
    try { hotkeyListener.kill() } catch {}
    hotkeyListener = null
  }
}

export const waitForHotkey = () => new Promise(resolve => {
  hotkeyResolver = resolve
})

// --- Unified activation ---
export const waitForActivation = () => {
  if (!config.wakeWordEnabled) return waitForHotkey()
  return Promise.race([waitForWakeWord(), waitForHotkey()])
}

// --- Conversation session ---
const END_PHRASES = [
  'goodbye', 'bye', 'thanks', 'thank you', "that's all",
  'that is all', 'done', 'stop', 'go to sleep', 'standby',
  "that's it", 'see you', 'later',
]

const isEndPhrase = (text) => {
  const lower = text.toLowerCase().trim()
  return END_PHRASES.some(phrase => lower.includes(phrase))
}

const listenWithTimeout = (timeoutMs) => {
  return new Promise(async (resolve) => {
    let resolved = false

    const timer = setTimeout(() => {
      if (!resolved) { resolved = true; resolve(null) }
    }, timeoutMs)

    try {
      const transcript = await startListening()
      if (!resolved) {
        resolved = true
        clearTimeout(timer)
        resolve(transcript)
      }
    } catch {
      if (!resolved) {
        resolved = true
        clearTimeout(timer)
        resolve(null)
      }
    }
  })
}

export const runConversationSession = async (onTurn) => {
  console.log('[jarvis] conversation session started')
  await speak('Yeah?')

  while (true) {
    const transcript = await listenWithTimeout(config.conversationTimeout)

    if (!transcript) {
      console.log('[jarvis] session ended — silence timeout')
      break
    }

    if (isEndPhrase(transcript)) {
      console.log('[jarvis] session ended — explicit close')
      await onTurn(transcript)
      break
    }

    await onTurn(transcript)
  }

  console.log('[jarvis] returning to standby')
}
