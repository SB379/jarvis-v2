import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const registry  = []

const files = fs.readdirSync(__dirname)
  .filter(f => f.endsWith('.js') && f !== 'index.js')

for (const file of files) {
  const mod  = await import(path.join(__dirname, file))
  const tool = mod.default
  if (tool?.name && tool?.description && tool?.inputSchema && tool?.execute) {
    registry.push(tool)
  }
}

export default {
  getAll: () => registry.map(t => ({
    name:         t.name,
    description:  t.description,
    input_schema: t.inputSchema,
  })),
  getExecutor: (name) => registry.find(t => t.name === name)?.execute ?? null,
}
