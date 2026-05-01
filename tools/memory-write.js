import memory from "../memory/index.js";

export default {
  name: "remember",
  description:
    "Store a fact, preference, or entity detail in long-term memory for future recall.",
  inputSchema: {
    type: "object",
    properties: {
      key: {
        type: "string",
        description:
          'Short label for the memory (e.g. "preferred wakeup time").',
      },
      value: {
        type: "string",
        description: "The fact or value to store.",
      },
      entity: {
        type: "string",
        description:
          'Optional person or thing this fact belongs to (e.g. "Mom", "Project Phoenix").',
      },
    },
    required: ["key", "value"],
  },
  execute: async ({ key, value, entity }) => {
    if (entity) {
      await memory.upsertEntity(entity, [`${key}: ${value}`]);
      return { saved: true, type: "entity", entity };
    }
    await memory.remember(key, value);
    return { saved: true, type: "memory", key };
  },
};
