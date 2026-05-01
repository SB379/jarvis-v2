import toolRegistry from '../tools/index.js'
import { getModel } from './backend.js'

// Handles a Claude response: if tool_use, dispatches tools and gets final reply.
export async function dispatch(client, response, messages, system) {
  if (response.stop_reason !== 'tool_use') {
    return response.content.find(b => b.type === 'text')?.text ?? ''
  }

  const toolResults = []
  for (const block of response.content.filter(b => b.type === 'tool_use')) {
    const execute = toolRegistry.getExecutor(block.name)
    const result  = execute
      ? await execute(block.input)
      : { error: `unknown tool: ${block.name}` }
    toolResults.push({
      type:        'tool_result',
      tool_use_id: block.id,
      content:     JSON.stringify(result),
    })
  }

  const followUp = await client.messages.create({
    model:      getModel(),
    max_tokens: 1024,
    system,
    messages: [
      ...messages,
      { role: 'assistant', content: response.content },
      { role: 'user',      content: toolResults },
    ],
  })

  return followUp.content.find(b => b.type === 'text')?.text ?? ''
}
