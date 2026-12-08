import type { BottleneckTag, Session } from "./types"
import { sessionView } from "./workspace-route"

export const bottleneckLabels = {
  modeling: "建模转化",
  algorithm: "算法知识缺口",
  proof: "结论证明",
  implementation: "边界与实现",
  reading: "读题理解",
} satisfies Record<BottleneckTag, string>

export const bottleneckTags = Object.keys(bottleneckLabels) as BottleneckTag[]

export function normalizeBottlenecks(
  value: unknown,
): BottleneckTag[] | undefined {
  return Array.isArray(value)
    ? bottleneckTags.filter((tag) => value.includes(tag))
    : undefined
}

export function aggregateBottlenecks(
  sessions: readonly Pick<Session, "kind" | "lesson" | "bottlenecks">[],
) {
  const counts = new Map(bottleneckTags.map((tag) => [tag, 0]))
  for (const session of sessions) {
    if (!session || sessionView(session) !== "training") continue
    for (const tag of normalizeBottlenecks(session.bottlenecks) ?? []) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return Array.from(counts, ([tag, count]) => ({ tag, count })).sort(
    (a, b) => b.count - a.count,
  )
}
