import { startTTSServer, stopTTSServer, speak, startWakeWordServer, stopWakeWordServer, startHotkeyListener, stopHotkeyListener, waitForActivation, runConversationSession } from './core/voice.js'
import { startScheduler, stopScheduler } from './core/scheduler.js'
import { respond } from './core/agent.js'
import memory from './memory/index.js'
import Anthropic from '@anthropic-ai/sdk'
import config from './config.js'

const claudeClient = new Anthropic({ apiKey: config.anthropicApiKey })

let shuttingDown = false
const shutdown = async () => {
  if (shuttingDown) return
  shuttingDown = true
  console.log('\n[jarvis] summarizing session...')
  try {
    await memory.summarizeAndCompressSession(claudeClient, config.model)
  } catch (e) {
    console.error('[jarvis] summarization failed:', e.message)
  }
  stopWakeWordServer()
  stopHotkeyListener()
  stopScheduler()
  stopTTSServer()
  console.log('[jarvis] goodbye.')
  process.exit(0)
}

process.on('SIGINT',  () => shutdown())
process.on('SIGTERM', () => shutdown())
// node-global-key-listener subprocesses get SIGINT before we can clean them up
process.on('uncaughtException', (err) => {
  if (err.message?.includes('applet') || err.message?.includes('MacKeyServer')) return
  console.error('[jarvis] uncaught:', err.message)
})

console.log('[jarvis] starting...')
// startTTSServer() is a no-op when TTS_BACKEND=elevenlabs
await startTTSServer()

if (config.wakeWordEnabled) {
  await startWakeWordServer()
} else {
  console.log('[wakeword] disabled — using hotkey only')
}

startHotkeyListener()
startScheduler()

await speak('JARVIS online.')
console.log('[jarvis] ready — press Cmd+Option+J to talk')

const loop = async () => {
  while (true) {
    try {
      await waitForActivation()

      await runConversationSession(async (transcript) => {
        console.log(`You: ${transcript}`)
        const response = await respond(transcript)
        console.log(`JARVIS: ${response}`)
        await speak(response)
      })
    } catch (err) {
      console.error('[jarvis] loop error:', err.message)
    }
  }
}

loop().catch(console.error)
