import { exec } from 'child_process'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { speak } from '../core/voice.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const NOTIFY    = join(__dirname, '../scripts/notify.sh')

// in-memory registry — does not survive restarts
const activeReminders = new Map()
let reminderCounter   = 0

const scheduleReminder = (message, delayMs) => {
  const id        = ++reminderCounter
  const fireAt    = new Date(Date.now() + delayMs)
  const timeoutId = setTimeout(async () => {
    activeReminders.delete(id)
    exec(`"${NOTIFY}" "JARVIS Reminder" "${message.replace(/"/g, '\\"')}"`)
    await speak(`Reminder: ${message}`)
  }, delayMs)

  activeReminders.set(id, { id, message, fireAt, timeoutId })
  return { id, fireAt: fireAt.toLocaleTimeString() }
}

const parseDelay = (amount, unit) => {
  const n = parseInt(amount)
  if (isNaN(n) || n <= 0) throw new Error(`Invalid amount: ${amount}`)
  const units = {
    second:  1000,
    seconds: 1000,
    minute:  60000,
    minutes: 60000,
    hour:    3600000,
    hours:   3600000,
  }
  const multiplier = units[unit.toLowerCase()]
  if (!multiplier) throw new Error(`Unknown unit: ${unit}. Use seconds, minutes, or hours.`)
  return n * multiplier
}

const listReminders = () =>
  Array.from(activeReminders.values()).map(r => ({
    id:      r.id,
    message: r.message,
    fireAt:  r.fireAt.toLocaleTimeString(),
  }))

const cancelReminder = (id) => {
  const reminder = activeReminders.get(id)
  if (!reminder) return false
  clearTimeout(reminder.timeoutId)
  activeReminders.delete(id)
  return true
}

export default {
  name: 'set_reminder',
  description: 'Set a reminder or timer that fires after a specified delay. Speaks the reminder aloud and shows a macOS notification. Use when the user says "remind me in X minutes to Y", "set a timer for X", "alert me in X hours about Y".',
  inputSchema: {
    type: 'object',
    properties: {
      message: {
        type: 'string',
        description: 'What to say when the reminder fires. Should be a complete sentence.',
      },
      amount: {
        type: 'number',
        description: 'The numeric duration. Example: 20 for 20 minutes.',
      },
      unit: {
        type: 'string',
        enum: ['seconds', 'minutes', 'hours'],
        description: 'The time unit.',
      },
      action: {
        type: 'string',
        enum: ['set', 'list', 'cancel'],
        description: 'set = create new reminder, list = show active reminders, cancel = cancel by id.',
      },
      reminderId: {
        type: 'number',
        description: 'Required when action is cancel. The id returned when the reminder was set.',
      },
    },
    required: ['action'],
  },
  execute: async ({ action, message, amount, unit, reminderId } = {}) => {
    switch (action) {
      case 'set': {
        if (!message) throw new Error('message is required when setting a reminder')
        if (!amount)  throw new Error('amount is required when setting a reminder')
        if (!unit)    throw new Error('unit is required when setting a reminder')
        const delayMs = parseDelay(amount, unit)
        const result  = scheduleReminder(message, delayMs)
        return { scheduled: true, id: result.id, message, fires_at: result.fireAt, delay: `${amount} ${unit}` }
      }
      case 'list': {
        const reminders = listReminders()
        return { active: reminders.length, reminders }
      }
      case 'cancel': {
        if (!reminderId) throw new Error('reminderId is required to cancel')
        const cancelled = cancelReminder(reminderId)
        return { cancelled, id: reminderId }
      }
      default:
        throw new Error(`Unknown action: ${action}`)
    }
  },
}
