export interface ToolPolicy { readFiles: boolean; writeFiles: boolean; runCode: boolean; web: boolean }
export interface ComputedToolAccess { tools: string[]; disallowedTools: string[] }

// Kept in sync with the built-in tool names agent.ts's Phase 1 lockdown already
// enumerated (see DISALLOWED_TOOLS history in git blame). A tool the SDK adds
// later is denied by default until a policy flag explicitly names it.
const ALL_TOOLS = ['Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash', 'WebFetch', 'WebSearch'] as const

const POLICY_TOOLS: Record<keyof ToolPolicy, string[]> = {
  readFiles: ['Read', 'Glob', 'Grep'],
  writeFiles: ['Write', 'Edit', 'Read', 'Glob', 'Grep'],
  runCode: ['Bash'],
  web: ['WebFetch', 'WebSearch']
}

export function computeToolAccess(policy: ToolPolicy): ComputedToolAccess {
  const allowed = new Set<string>()
  for (const flag of Object.keys(POLICY_TOOLS) as (keyof ToolPolicy)[]) {
    if (policy[flag]) for (const t of POLICY_TOOLS[flag]) allowed.add(t)
  }
  return {
    tools: ALL_TOOLS.filter((t) => allowed.has(t)),
    disallowedTools: ALL_TOOLS.filter((t) => !allowed.has(t))
  }
}
