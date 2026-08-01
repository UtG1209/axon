import { describe, it, expect } from 'vitest'
import { computeToolAccess } from '../src/main/toolPolicy'

describe('computeToolAccess', () => {
  it('all flags off allows nothing — matches Phase 1\'s chat-only lockdown', () => {
    const { tools, disallowedTools } = computeToolAccess({ readFiles: false, writeFiles: false, runCode: false, web: false })
    expect(tools).toEqual([])
    expect(disallowedTools.sort()).toEqual(['Bash', 'Edit', 'Glob', 'Grep', 'Read', 'WebFetch', 'WebSearch', 'Write'].sort())
  })

  it('writeFiles implies the read tools too', () => {
    const { tools } = computeToolAccess({ readFiles: false, writeFiles: true, runCode: false, web: false })
    expect(tools.sort()).toEqual(['Edit', 'Glob', 'Grep', 'Read', 'Write'].sort())
  })

  it('flags are independent and additive, and tools/disallowedTools partition the full set', () => {
    const { tools, disallowedTools } = computeToolAccess({ readFiles: false, writeFiles: false, runCode: true, web: true })
    expect(tools.sort()).toEqual(['Bash', 'WebFetch', 'WebSearch'].sort())
    expect(disallowedTools).not.toContain('Bash')
    expect(disallowedTools).toContain('Read')
    expect([...tools, ...disallowedTools].sort()).toEqual(['Bash', 'Edit', 'Glob', 'Grep', 'Read', 'WebFetch', 'WebSearch', 'Write'].sort())
  })
})
