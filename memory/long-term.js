import Database from 'better-sqlite3'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const db = new Database(join(__dirname, '../jarvis.db'))

export const remember = (key, value) => {
  db.prepare(
    'INSERT INTO memories (key, value) VALUES (?, ?)'
  ).run(key, String(value))
}

export const recall = async (query) => {
  if (!query || query.trim().length === 0) return ''

  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter(w => w.length > 3)

  if (words.length === 0) return ''

  const clauses = words.map(() => 'LOWER(value) LIKE ?').join(' OR ')
  const params  = words.map(w => `%${w}%`)

  const rows = db.prepare(
    `SELECT key, value FROM memories WHERE ${clauses} ORDER BY created_at DESC LIMIT 5`
  ).all(...params)

  if (rows.length === 0) return ''
  return rows.map(r => r.key ? `${r.key}: ${r.value}` : r.value).join('\n')
}

export const getEntity = (name) => {
  const entity = db.prepare(
    'SELECT * FROM entities WHERE LOWER(name) = LOWER(?)'
  ).get(name)
  if (!entity) return null

  const facts = db.prepare(
    'SELECT fact FROM entity_facts WHERE entity_id = ? ORDER BY created_at DESC'
  ).all(entity.id)

  return { name: entity.name, facts: facts.map(f => f.fact) }
}

export const getAllEntityNames = () =>
  db.prepare('SELECT name FROM entities').all().map(r => r.name)

export const upsertEntity = (name, facts = []) => {
  let entity = db.prepare(
    'SELECT * FROM entities WHERE LOWER(name) = LOWER(?)'
  ).get(name)

  if (!entity) {
    const result = db.prepare(
      'INSERT INTO entities (name) VALUES (?)'
    ).run(name)
    entity = { id: result.lastInsertRowid, name }
  }

  for (const fact of facts) {
    db.prepare(
      'INSERT INTO entity_facts (entity_id, fact) VALUES (?, ?)'
    ).run(entity.id, fact)
  }
}

export const summarizeAndCompressSession = async (claudeClient, model) => {
  const turns = db.prepare('SELECT role, content FROM turns ORDER BY created_at ASC').all()
  if (turns.length < 4) return

  const transcript = turns
    .map(t => `${t.role === 'user' ? 'Sid' : 'JARVIS'}: ${t.content}`)
    .join('\n')

  const response = await claudeClient.messages.create({
    model,
    max_tokens: 500,
    messages: [{
      role:    'user',
      content: `Summarize this conversation in 3-5 bullet points. Focus on facts learned, decisions made, and things to remember. Be concise.\n\n${transcript}`,
    }],
  })

  const summary = response.content.find(b => b.type === 'text')?.text
  if (!summary) return

  db.prepare('INSERT INTO memories (key, value) VALUES (?, ?)').run(
    `session_summary_${new Date().toISOString().split('T')[0]}`,
    summary
  )

  const keepIds = db.prepare('SELECT id FROM turns ORDER BY created_at DESC LIMIT 5')
    .all().map(r => r.id)

  if (keepIds.length > 0) {
    db.prepare(`DELETE FROM turns WHERE id NOT IN (${keepIds.map(() => '?').join(',')})`)
      .run(...keepIds)
  }

  console.log(`[memory] session summarized and compressed (${turns.length} turns → 1 summary)`)
}
