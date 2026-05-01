import { readFileSync, readdirSync, statSync, existsSync } from 'fs'
import { join, resolve, extname } from 'path'
import { homedir } from 'os'

const ALLOWED_ROOTS = [
  join(homedir(), 'Documents'),
  join(homedir(), 'Desktop'),
  join(homedir(), 'projects'),
  join(homedir(), 'Projects'),
  '/Users/siddharthbalaji/Desktop/mdlr-demo',
]

const TEXT_EXTENSIONS = [
  '.md', '.txt', '.js', '.ts', '.jsx', '.tsx',
  '.json', '.yaml', '.yml', '.sh', '.py', '.env.example',
]

const isSafePath = (filePath) => {
  const resolved = resolve(filePath)
  return ALLOWED_ROOTS.some(root => resolved.startsWith(root))
}

export default {
  name: 'read_file',
  description: 'Read the contents of a local file or list a directory. Use when the user references a document, note, config file, or project file by name or path.',
  inputSchema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'Absolute or home-relative (~) path to a file or directory.',
      },
    },
    required: ['path'],
  },
  execute: async ({ path: filePath }) => {
    const expanded = filePath.replace(/^~/, homedir())
    const resolved = resolve(expanded)

    if (!isSafePath(resolved)) {
      throw new Error(`Access denied: ${filePath} is outside allowed directories (Documents, Desktop, projects)`)
    }
    if (!existsSync(resolved)) {
      throw new Error(`Not found: ${filePath}`)
    }

    const stat = statSync(resolved)

    if (stat.isDirectory()) {
      const entries = readdirSync(resolved)
        .filter(name => !name.startsWith('.') && name !== 'node_modules')
        .map(name => {
          const full = join(resolved, name)
          const s    = statSync(full)
          return `${s.isDirectory() ? '[dir] ' : '[file]'} ${name}`
        })
      return { type: 'directory', path: resolved, entries, count: entries.length }
    }

    if (!TEXT_EXTENSIONS.includes(extname(resolved).toLowerCase())) {
      throw new Error(`Unsupported file type: ${extname(resolved)}. Supported: ${TEXT_EXTENSIONS.join(', ')}`)
    }

    const content = readFileSync(resolved, 'utf8')
    return { type: 'file', path: resolved, content, chars: content.length }
  },
}
