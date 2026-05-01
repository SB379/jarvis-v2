// Run with: node --env-file .env scripts/test-voice.js
// Requires: sox (brew install sox), whisper-cpp (brew install whisper-cpp),
//           model at ~/.whisper/models/ggml-base.en.bin, and ElevenLabs API keys in .env

import { speak, startListening } from '../core/voice.js'

console.log('--- JARVIS Voice Pipeline Test ---\n')

// 1. TTS test
console.log('[1/2] Testing speak()...')
await speak('Whisper now running locally.')
console.log('      speak() OK — audio played\n')

// 2. STT test
console.log('[2/2] Testing startListening()...')
console.log('      Speak now. Recording will stop after silence...')
const transcript = await startListening()

if (transcript === null) {
  console.log('      Result: (silence detected — no transcript)')
} else {
  console.log(`      Transcript: "${transcript}"`)
}

console.log('\n--- Test complete ---')
