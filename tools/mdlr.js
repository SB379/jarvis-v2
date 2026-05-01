import { readFileSync, existsSync } from 'fs'
import { join } from 'path'
import config from '../config.js'

const PRIMARY_SOURCES = [
  'MDLR_Demo_Spec.md',
  'CLAUDE.md',
]

const readProjectFile = (filename) => {
  const filePath = join(config.mdlrPath, filename)
  if (!existsSync(filePath)) return null
  return { filename, content: readFileSync(filePath, 'utf8') }
}

const truncate = (content, maxChars = 12000) => {
  if (content.length <= maxChars) return content
  return content.slice(0, maxChars) + '\n\n[truncated — ask for a specific section for more detail]'
}

export default {
  name: 'read_mdlr_context',
  description: 'Read context about the MDLR project — architecture, spec, current status, technical decisions, and implementation details. Use when Sid asks about MDLR, his data platform, his startup, what he is building, or any technical question about the project.',
  inputSchema: {
    type: 'object',
    properties: {
      section: {
        type: 'string',
        description: 'Optional. A specific topic or section to focus on, e.g. "architecture", "authentication", "data pipeline". If omitted, returns the full spec summary.',
      },
    },
    required: [],
  },
  execute: async ({ section } = {}) => {
    if (!config.mdlrPath) {
      return {
        error: 'MDLR_PATH not configured.',
        fix: 'Add MDLR_PATH to your .env file',
      }
    }

    for (const filename of PRIMARY_SOURCES) {
      const file = readProjectFile(filename)
      if (!file) continue

      let content = file.content

      if (section) {
        const sectionLower = section.toLowerCase()
        const lines        = content.split('\n')
        const startIdx     = lines.findIndex(l =>
          l.toLowerCase().includes(sectionLower) && l.startsWith('#')
        )
        if (startIdx !== -1) {
          const headingLevel = lines[startIdx].match(/^#+/)[0].length
          const endIdx       = lines.findIndex((l, i) =>
            i > startIdx &&
            l.startsWith('#'.repeat(headingLevel)) &&
            !l.startsWith('#'.repeat(headingLevel + 1))
          )
          content = endIdx !== -1
            ? lines.slice(startIdx, endIdx).join('\n')
            : lines.slice(startIdx).join('\n')
        }
      }

      return {
        source:  filename,
        section: section || 'full',
        content: truncate(content),
        chars:   content.length,
      }
    }

    return {
      error:      'No MDLR context files found',
      looked_for: PRIMARY_SOURCES,
      mdlr_path:  config.mdlrPath,
    }
  },
}
