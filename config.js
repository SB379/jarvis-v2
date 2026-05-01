import { homedir } from 'os'
import { join } from 'path'

export default {
  anthropicApiKey:  process.env.ANTHROPIC_API_KEY,
  elevenLabsApiKey: process.env.ELEVENLABS_API_KEY,
  elevenLabsVoiceId: process.env.ELEVENLABS_VOICE_ID,
  picovoiceApiKey:  process.env.PICOVOICE_API_KEY,
  model:            'claude-sonnet-4-6',
  maxHistoryTurns:  20,
  whisperBin:   process.env.WHISPER_BIN   || 'whisper-cli',
  whisperModel: process.env.WHISPER_MODEL || join(homedir(), '.whisper/models/ggml-base.en.bin'),
  useLocalModel:  process.env.USE_LOCAL_MODEL === 'true' || false,
  localModel:     process.env.LOCAL_MODEL || 'qwen2.5:32b',
  localModelUrl:  process.env.LOCAL_MODEL_URL || 'http://localhost:11434/v1',
  fastModel:      process.env.FAST_MODEL || 'llama3.2:3b',
  mdlrPath:       process.env.MDLR_PATH || '/Users/siddharthbalaji/Desktop/mdlr-demo',
  ttsBackend:     process.env.TTS_BACKEND     || 'kokoro',
  ttsPort:        process.env.TTS_PORT        || '5002',
  ttsVoice:       process.env.TTS_VOICE       || 'bm_george',
  kokoroModel:    process.env.KOKORO_MODEL    || 'kokoro-v1.0.int8.onnx',
  kokoroVoices:   process.env.KOKORO_VOICES   || 'voices-v1.0.bin',
  wakeWord:             process.env.WAKE_WORD          || 'hey_jarvis',
  wakeThreshold:        process.env.WAKE_THRESHOLD     || '0.5',
  wakeWebhook:          'http://127.0.0.1:5003/wake',
  wakeWordEnabled:      process.env.WAKE_WORD_ENABLED  === 'true' || false,
  conversationTimeout:  parseInt(process.env.CONVERSATION_TIMEOUT) || 4000,
}
