import memory from '../memory/index.js'

export default {
  name: 'get_person_context',
  description: 'Look up everything JARVIS knows about a specific person. Use when the user explicitly asks "what do I know about X", "tell me about X", "who is X", or "what has X been up to".',
  inputSchema: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
        description: 'The full or partial name of the person to look up.',
      },
    },
    required: ['name'],
  },
  execute: async ({ name }) => {
    let entity = memory.getEntity(name)

    if (!entity) {
      const allNames = memory.getAllEntityNames()
      const match    = allNames.find(n =>
        n.toLowerCase().includes(name.toLowerCase()) ||
        name.toLowerCase().includes(n.toLowerCase())
      )
      if (match) entity = memory.getEntity(match)
    }

    if (!entity) {
      return {
        found:   false,
        name,
        message: `No profile found for ${name}. If you tell me things about them, I'll remember for next time.`,
      }
    }

    return {
      found: true,
      name:  entity.name,
      facts: entity.facts,
      count: entity.facts.length,
    }
  },
}
