import Database from 'better-sqlite3'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import config from '../config.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const db = new Database(join(__dirname, '../jarvis.db'))

let cache = []

const load = () => {
  const rows = db.prepare(
    'SELECT role, content FROM turns ORDER BY created_at DESC LIMIT ?'
  ).all(config.maxHistoryTurns)
  cache = rows.reverse().map(r => ({ role: r.role, content: r.content }))
}

load()

export const getHistory = () => cache

export const appendTurn = (role, content) => {
  db.prepare('INSERT INTO turns (role, content) VALUES (?, ?)').run(role, content)
  cache.push({ role, content })
  if (cache.length > config.maxHistoryTurns) {
    cache = cache.slice(cache.length - config.maxHistoryTurns)
  }
}
