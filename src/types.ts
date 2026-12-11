// Shapes of bench/engine.mjs output (run.json + status.json + results.json).
export type Condition = 'with' | 'without'
export const DIMENSIONS = ['correctness', 'completeness', 'instruction_following', 'quality', 'safety'] as const
export type Dimension = (typeof DIMENSIONS)[number]

export interface Assert { type: string; value: string; file?: string; not?: boolean; pass: boolean; detail: string }
export interface Trial {
  target: string; caseId: string; trial: number; condition: Condition; pass: boolean | null; error: string | null
  output: string; skillTriggered: boolean | null; asserts: Assert[]; workdir?: string
  metrics: { costUsd: number | null; inputTokens: number | null; outputTokens: number | null; turns: number | null; durationMs: number | null; toolCalls: number | null }
  judge?: { scores?: Record<Dimension, number>; meetsRubric?: boolean; rationale?: string; outcome?: 'win' | 'loss' | 'tie'; error?: string }
}
export interface Side {
  trials: number; errors: number; pass1: number | null; passAtK: number | null; passHatK: number | null; assertRate: number | null
  judge: Record<Dimension, number> | null; triggerRate: number | null
  costUsd: number | null; inputTokens: number | null; outputTokens: number | null; turns: number | null; durationMs: number | null; toolCalls: number | null
  perCase: { id: string; n: number; c: number }[]
}
export interface ModelSummary {
  with: Side; without: Side
  delta: { pass1: number | null; ci95: [number, number] | null; cases: number }
  pairwise: { win: number; tie: number; loss: number; winRate: number | null }
}
export interface Catalog {
  agents: { id: string; label: string; bin: string; available: boolean; nativeSkills: boolean }[]
  skills: { name: string; path: string }[]
  suites: { name: string; path: string; cases: number }[]
}
export interface Run {
  id: string; created: string
  skill: { name: string; description: string; source: string }
  suite: { name: string; description?: string; cases: { id: string; prompt: string; rubric?: string }[] }
  opts: { targets: string[]; customCommand?: string | null; trials: number; budgetUsd: number; judge: boolean; lang?: string }
  status: { phase: string; done: boolean; progress?: { done: number; total: number }; error?: string; warnings?: string[]; dashboard?: string }
  summary?: Record<string, ModelSummary>
  trials?: Trial[]
}
