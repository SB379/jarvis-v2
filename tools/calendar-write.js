import { execSync } from 'child_process'

const CALENDARS = {
  default: 'Home',
  home:    'Home',
  work:    'Work',
  pwc:     'PwC',
  wellness:'Wellness',
  social:  'Social',
  mdlr:    'MDLR',
  family:  'Family',
}

const formatEventPreview = ({ title, startDate, endDate, location, calendar }) => [
  `Title:    ${title}`,
  `Start:    ${startDate.toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`,
  `End:      ${endDate.toLocaleString('en-US', { hour: 'numeric', minute: '2-digit' })}`,
  `Calendar: ${CALENDARS[calendar] || calendar || CALENDARS.default}`,
  location ? `Location: ${location}` : null,
].filter(Boolean).join('\n')

const parseEventDate = (dateStr) => {
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) throw new Error(`Could not parse date: "${dateStr}". Use a format like "2026-04-03T14:00:00".`)
  return d
}

const toAppleScriptDate = (date) =>
  date.toLocaleString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
  })

const createEvent = ({ title, startDate, endDate, location, notes, calendar }) => {
  const calName = CALENDARS[calendar?.toLowerCase()] || calendar || CALENDARS.default
  const props   = [
    `summary:"${title.replace(/"/g, '\\"')}"`,
    `start date:date "${toAppleScriptDate(startDate)}"`,
    `end date:date "${toAppleScriptDate(endDate)}"`,
    location ? `location:"${location.replace(/"/g, '\\"')}"` : null,
    notes    ? `description:"${notes.replace(/"/g, '\\"')}"` : null,
  ].filter(Boolean).join(', ')

  const script = `
    tell application "Calendar"
      tell calendar "${calName}"
        set newEvent to make new event with properties {${props}}
        return uid of newEvent
      end tell
    end tell
  `
  try {
    return execSync(
      `osascript -e '${script.replace(/'/g, "'\\''")}'`,
      { encoding: 'utf8', timeout: 8000 }
    ).trim()
  } catch (e) {
    throw new Error(`Calendar write failed: ${e.message}`)
  }
}

export default {
  name: 'create_calendar_event',
  description: 'Create a new event in Apple Calendar. Always call first with confirmed: false to show the user a preview and get verbal confirmation. Only call with confirmed: true after the user explicitly says yes, correct, confirm, or similar.',
  inputSchema: {
    type: 'object',
    properties: {
      title: {
        type: 'string',
        description: 'Event title.',
      },
      startTime: {
        type: 'string',
        description: 'Start date and time as ISO 8601. Example: "2026-04-03T14:00:00".',
      },
      durationMinutes: {
        type: 'number',
        description: 'Duration in minutes. Default 60 if not specified.',
      },
      location: {
        type: 'string',
        description: 'Optional event location.',
      },
      notes: {
        type: 'string',
        description: 'Optional event notes or description.',
      },
      calendar: {
        type: 'string',
        description: 'Which calendar to add to: default, home, work, pwc, wellness, social, mdlr, family. Use "default" if unsure.',
      },
      confirmed: {
        type: 'boolean',
        description: 'false = preview only, do not create. true = create the event. Always start with false.',
      },
    },
    required: ['title', 'startTime', 'confirmed'],
  },
  execute: async ({
    title,
    startTime,
    durationMinutes = 60,
    location,
    notes,
    calendar = 'default',
    confirmed = false,
  }) => {
    const startDate = parseEventDate(startTime)
    const endDate   = new Date(startDate.getTime() + durationMinutes * 60000)
    const eventData = { title, startDate, endDate, location, notes, calendar }

    if (!confirmed) {
      return {
        preview:   formatEventPreview(eventData),
        confirmed: false,
        message:   'Please confirm you want to create this event.',
      }
    }

    const uid = createEvent(eventData)
    return {
      created:  true,
      uid,
      title,
      start:    startDate.toLocaleString(),
      end:      endDate.toLocaleString(),
      calendar: CALENDARS[calendar?.toLowerCase()] || calendar,
    }
  },
}
