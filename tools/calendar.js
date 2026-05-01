import { execSync } from 'child_process'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../scripts/calendar.swift')

const fetchEvents = (daysAhead = 1) => {
  try {
    const raw = execSync(`swift "${SCRIPT}" ${daysAhead}`, {
      encoding: 'utf8',
      timeout: 20000,
    }).trim()
    const data = JSON.parse(raw)
    if (data.error) throw new Error(data.error)
    return data.map(e => ({
      title:    e.title,
      calendar: e.calendar,
      start:    new Date(e.start).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
      end:      new Date(e.end).toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }),
    }))
  } catch (e) {
    throw new Error(`Calendar read failed: ${e.message}`)
  }
}

export default {
  name: 'read_calendar',
  description: 'Read upcoming events from Apple Calendar. Use when the user asks about their schedule, meetings, what is happening today or this week, or anything time or calendar related.',
  inputSchema: {
    type: 'object',
    properties: {
      daysAhead: {
        type: 'number',
        description: 'How many days ahead to look. Use 1 for today, 7 for this week, 14 for two weeks.',
      },
    },
    required: [],
  },
  execute: async ({ daysAhead = 1 } = {}) => {
    const events = fetchEvents(daysAhead)
    return {
      events,
      count:   events.length,
      message: events.length === 0 ? 'No events found' : `${events.length} event(s) found`,
    }
  },
}
