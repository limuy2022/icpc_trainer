import { z } from "zod"

const value = z.union([z.string().max(32), z.number().finite()])
const index = z.number().int().nonnegative()
const values = z.array(value).min(1).max(100)
const traceSchema = z.object({
  title: z.string().trim().min(1).max(120),
  values,
  columns: index.min(1).optional(),
  base: z.union([z.literal(0), z.literal(1)]).default(0),
  edges: z
    .array(z.tuple([index, index]))
    .max(40)
    .optional(),
  directed: z.boolean().default(false),
  steps: z
    .array(
      z.object({
        note: z.string().trim().min(1).max(500),
        values: values.optional(),
        active: z.array(index).default([]),
        marked: z.array(index).default([]),
        links: z.array(index).default([]),
        labels: z.record(z.string().max(20)).default({}),
        vars: z.record(value).default({}),
      }),
    )
    .min(1)
    .max(100),
})

export type VisualTrace = z.infer<typeof traceSchema>
export function parseTrace(source: string): VisualTrace | null {
  try {
    const trace = traceSchema.parse(JSON.parse(source))
    const n = trace.values.length
    if (
      trace.edges &&
      (trace.columns ||
        n > 12 ||
        new Set(
          trace.edges.map(([a, b]) => Math.min(a, b) * n + Math.max(a, b)),
        ).size !== trace.edges.length ||
        trace.edges.some(([a, b]) => a >= n || b >= n || a === b))
    )
      return null
    if (trace.columns && trace.columns > n) return null
    for (const step of trace.steps) {
      if (step.values && step.values.length !== n) return null
      if (
        step.active.some((i) => i >= n) ||
        step.marked.some((i) => i >= n) ||
        step.links.some((i) => i >= (trace.edges?.length ?? 0)) ||
        Object.keys(step.labels).some(
          (k) => !/^([0-9]|[1-9][0-9])$/.test(k) || Number(k) >= n,
        )
      )
        return null
    }
    return trace
  } catch {
    return null
  }
}
