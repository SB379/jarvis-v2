import memory from '../memory/index.js'
import toolRegistry from '../tools/index.js'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { join, dirname } from 'path'
import { dispatch } from './dispatch.js'
import { getClient, getModel } from './backend.js'

const systemPrompt = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../behaviors/default.md'), 'utf8')

const extractMentionedEntities = async (text) => {
  const names    = memory.getAllEntityNames()
  const mentioned = names.filter(n => text.toLowerCase().includes(n.toLowerCase()))
  if (mentioned.length === 0) return ''
  const profiles = (await Promise.all(mentioned.map(async name => {
    const e = memory.getEntity(name)
    return (e?.facts.length) ? `${e.name}:\n${e.facts.map(f => `  - ${f}`).join('\n')}` : null
  }))).filter(Boolean)
  return profiles.length ? `People mentioned:\n${profiles.join('\n\n')}` : ''
}

export async function respond(userText) {
  const history       = memory.getHistory()
  const context       = await memory.recall(userText)
  const entityContext = await extractMentionedEntities(userText)
  const tools         = toolRegistry.getAll()
  const system = [
    `It is ${new Date().toLocaleString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/New_York' })}.`,
    context       ? `Relevant context:\n${context}` : '',
    entityContext || '',
    systemPrompt,
  ].filter(Boolean).join('\n\n')
  const client   = getClient()
  const messages = [...history, { role: 'user', content: userText }]
  const response = await client.messages.create({
    model: getModel(), max_tokens: 1024, system,
    tools: tools.length ? tools : undefined, messages,
  })
  const result = await dispatch(client, response, messages, system)
  memory.appendTurn('user', userText)
  memory.appendTurn('assistant', result)
  return result
}
