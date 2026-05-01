import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import config from '../config.js'

// Wraps the OpenAI client (Ollama) to expose the same interface as the Anthropic SDK
// so agent.js and dispatch.js don't need to know which backend is active.
class OllamaAdapter {
  constructor(client) {
    this._client = client
    this.messages = { create: this._create.bind(this) }
  }

  async _create({ model, max_tokens, system, tools, messages }) {
    // Convert Anthropic tool schema → OpenAI function schema
    const openaiTools = tools?.map(t => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.input_schema },
    }))

    // Convert Anthropic messages → OpenAI messages
    const openaiMessages = [
      { role: 'system', content: system },
      ...messages.flatMap(m => {
        if (!Array.isArray(m.content)) return [{ role: m.role, content: m.content }]

        // { role: 'user', content: [{ type: 'tool_result', ... }] }
        const toolResults = m.content.filter(c => c.type === 'tool_result')
        if (toolResults.length) {
          return toolResults.map(r => ({ role: 'tool', tool_call_id: r.tool_use_id, content: r.content }))
        }

        // { role: 'assistant', content: [text + tool_use blocks] }
        const text      = m.content.filter(c => c.type === 'text').map(b => b.text).join('')
        const toolCalls = m.content.filter(c => c.type === 'tool_use').map(b => ({
          id: b.id, type: 'function',
          function: { name: b.name, arguments: JSON.stringify(b.input) },
        }))
        return [{ role: m.role, content: text || null, tool_calls: toolCalls.length ? toolCalls : undefined }]
      }),
    ]

    const res    = await this._client.chat.completions.create({ model, max_tokens, messages: openaiMessages, tools: openaiTools?.length ? openaiTools : undefined })
    const choice = res.choices[0]
    const msg    = choice.message

    // Convert OpenAI response → Anthropic response shape
    const content = []
    if (msg.content) content.push({ type: 'text', text: msg.content })
    for (const tc of msg.tool_calls ?? []) {
      content.push({ type: 'tool_use', id: tc.id, name: tc.function.name, input: JSON.parse(tc.function.arguments) })
    }

    return { stop_reason: choice.finish_reason === 'tool_calls' ? 'tool_use' : 'end_turn', content }
  }
}

export const getClient = () => {
  if (config.useLocalModel) {
    return new OllamaAdapter(new OpenAI({ apiKey: 'ollama', baseURL: config.localModelUrl }))
  }
  return new Anthropic({ apiKey: config.anthropicApiKey })
}

export const getModel = () => config.useLocalModel ? config.localModel : config.model
