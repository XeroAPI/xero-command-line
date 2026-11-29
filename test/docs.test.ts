import {readFileSync, readdirSync, statSync} from 'node:fs'
import {dirname, join, relative} from 'node:path'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'

// Guards against the docs falling behind the CLI: every command, and every flag
// it takes, must be shown in the README and in the agent skill file.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const commandsRoot = join(repoRoot, 'src/commands')
const GLOBAL_FLAGS = new Set(['profile', 'client-id', 'json', 'csv', 'toon'])

function commandFiles(directory: string): string[] {
  return readdirSync(directory).flatMap(entry => {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) return commandFiles(path)
    return path.endsWith('.ts') ? [path] : []
  })
}

const commands = await Promise.all(
  commandFiles(commandsRoot)
    .sort()
    .map(async file => {
      const module = (await import(file)) as {default: {flags?: Record<string, unknown>}}
      return {
        name: relative(commandsRoot, file).replace(/\.ts$/, '').split('/').join(' '),
        flags: Object.keys(module.default.flags ?? {}).filter(flag => !GLOBAL_FLAGS.has(flag)),
      }
    }),
)

/** Sections (split at ## and ### headings) with shell line continuations joined. */
function sections(doc: string): string[] {
  return readFileSync(join(repoRoot, doc), 'utf-8')
    .replace(/\\\n\s*/g, ' ')
    .split(/^(?=#{2,3} )/m)
}

function mentionsCommand(section: string, name: string): boolean {
  return new RegExp(`xero ${name}(?![a-z-])(?! (attachments|categories|options|types)\\b)`).test(section)
}

describe.each(['README.md', 'SKILL.md'])('%s', doc => {
  const docSections = sections(doc)

  it.each(commands)('documents `xero $name` and all of its flags', ({name, flags}) => {
    const relevant = docSections.filter(section => mentionsCommand(section, name))
    expect(relevant.length, `no example of "xero ${name}"`).toBeGreaterThan(0)

    const text = relevant.join('\n')
    const undocumented = flags.filter(flag => !new RegExp(`--${flag}(?![a-z0-9-])`).test(text))
    expect(undocumented, `flags of "xero ${name}" missing from its section`).toEqual([])
  })
})

describe('skills/xero-command-line/SKILL.md', () => {
  it('is an exact copy of the root SKILL.md', () => {
    const packaged = readFileSync(join(repoRoot, 'skills/xero-command-line/SKILL.md'), 'utf-8')
    expect(packaged).toBe(readFileSync(join(repoRoot, 'SKILL.md'), 'utf-8'))
  })
})
