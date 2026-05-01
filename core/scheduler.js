import cron       from 'node-cron'
import { speak }  from './voice.js'
import memory     from '../memory/index.js'
import Anthropic  from '@anthropic-ai/sdk'
import config     from '../config.js'
import { join, dirname } from 'path'
import { fileURLToPath }  from 'url'
import { execSync } from 'child_process'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../scripts/calendar.swift')

const getTodayEvents = () => {
  try {
    const raw = execSync(`swift "${SCRIPT}" 1`, { encoding: 'utf8', timeout: 20000 }).trim()
    const events = JSON.parse(raw)
    if (!events.length) return 'Nothing on the calendar today'
    return events.map(e => `${e.title} at ${new Date(e.start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })}`).join('\n')
  } catch {
    return 'Could not read calendar'
  }
}

const generateBriefing = async () => {
  const client   = new Anthropic({ apiKey: config.anthropicApiKey })
  const events   = getTodayEvents()
  const memories = await memory.recall('today meeting schedule priority')
  const day      = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

  const response = await client.messages.create({
    model:      config.model,
    max_tokens: 400,
    messages:   [{
      role:    'user',
      content: `You are JARVIS giving Sid his morning briefing. Today is ${day}.\n\nCalendar events today:\n${events}\n\nRelevant context from memory:\n${memories || 'Nothing flagged'}\n\nGenerate a concise spoken morning briefing. Keep it under 90 seconds when spoken aloud. Cover: greeting, today's date, calendar events, anything time-sensitive from memory. Be direct and conversational — this is spoken, not written. No bullet points or markdown.`,
    }],
  })

  return response.content.find(b => b.type === 'text')?.text ?? ''
}

let briefingJob = null

export const startScheduler = () => {
  briefingJob = cron.schedule('30 8 * * 1-5', async () => {
    console.log('[scheduler] generating morning briefing...')
    try {
      const briefing = await generateBriefing()
      if (briefing) {
        console.log('[scheduler] briefing ready, speaking...')
        await speak(briefing)
      }
    } catch (e) {
      console.error('[scheduler] briefing failed:', e.message)
    }
  }, { timezone: 'America/New_York' })

  console.log('[scheduler] morning briefing scheduled for 8:30am ET weekdays')
}

export const stopScheduler = () => {
  if (briefingJob) { briefingJob.stop(); briefingJob = null }
}

export const testBriefing = generateBriefing
