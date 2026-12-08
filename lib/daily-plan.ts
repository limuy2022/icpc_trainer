import type { AbilityProfile, ProblemRecommendation } from "./ability-profile"
import type { CfSyncData } from "./cf-sync"
import { buildSkillTree, type SkillTreeNode } from "./skill-tree"
import type { Problem, Session } from "./types"

type PlanInput = {
  sessions: Session[]
  profile: AbilityProfile | null
  problems: Problem[]
  cfSync?: CfSyncData | null
}

export type DailyPlan = {
  review:
    | { kind: "session"; session: Session }
    | { kind: "filter"; tag: string; label: string; range: [number, number] }
    | null
  newProblem: Problem | null
  frontierLesson: SkillTreeNode | null
}

function solvedProblemIds(sessions: Session[]) {
  return new Set(
    sessions
      .filter(
        (s) =>
          !s.kind &&
          !s.lesson &&
          (s.outcome === "independent" || s.outcome === "assisted"),
      )
      .map((s) => s.problem.id),
  )
}

export function buildDailyPlan({
  sessions,
  profile,
  problems,
  recommendations = [],
  cfSync,
}: PlanInput & { recommendations?: ProblemRecommendation[] }): DailyPlan {
  const solved = solvedProblemIds(sessions)
  for (const id of cfSync?.solvedIds ?? []) solved.add(id)
  const pending = sessions.find(
    (s) =>
      !s.kind &&
      !s.lesson &&
      s.outcome === "review" &&
      !solved.has(s.problem.id),
  )
  const consolidation = profile?.consolidationSuggestions[0]
  const review: DailyPlan["review"] = pending
    ? { kind: "session", session: pending }
    : consolidation
      ? {
          kind: "filter",
          tag: consolidation.tag,
          label: consolidation.label,
          range: consolidation.suggestedRatingRange,
        }
      : null

  const attempted = new Set(
    sessions.filter((s) => !s.kind && !s.lesson).map((s) => s.problem.id),
  )
  const target = profile?.targetRating ?? 1400
  const candidates = new Map<string, { problem: Problem; preferred: boolean }>()
  for (const problem of problems)
    candidates.set(problem.id, { problem, preferred: false })
  for (const { problem, intent } of recommendations) {
    if (intent === "weakness" || intent === "stretch") {
      candidates.set(problem.id, { problem, preferred: true })
    }
  }
  const distance = (problem: Problem) => Math.abs(problem.rating - target)
  const preferred = (candidate: { problem: Problem; preferred: boolean }) =>
    candidate.preferred && distance(candidate.problem) <= 300
  const newProblem =
    [...candidates.values()]
      .filter(
        ({ problem }) =>
          !attempted.has(problem.id) &&
          !solved.has(problem.id) &&
          problem.rating > 0,
      )
      .sort(
        (a, b) =>
          Number(preferred(b)) - Number(preferred(a)) ||
          distance(a.problem) - distance(b.problem) ||
          b.problem.solvedCount - a.problem.solvedCount,
      )[0]?.problem ?? null

  const priority = new Map(
    profile?.learningSuggestions.map((item) => [item.topicId, item.priority]),
  )
  const frontierLesson =
    buildSkillTree(sessions, profile, cfSync)
      .nodes.filter((node) => node.status === "frontier")
      .sort(
        (a, b) =>
          Number(a.missingPrerequisites.length > 0) -
            Number(b.missingPrerequisites.length > 0) ||
          b.unlockedCount - a.unlockedCount ||
          (priority.get(b.topicId) ?? 0) - (priority.get(a.topicId) ?? 0),
      )[0] ?? null

  return { review, newProblem, frontierLesson }
}

export function blindBoxCriteria(
  sessions: Session[],
  profile: AbilityProfile | null,
  cfSync?: CfSyncData | null,
) {
  const { nodes } = buildSkillTree(sessions, profile, cfSync)
  const lit = nodes.filter((node) => node.lit)
  const eligible = lit.length
    ? lit
    : nodes.filter((node) => !node.prerequisites.length)
  const tags = new Set(eligible.map((node) => node.tag))
  const level = profile?.estimatedLevel ?? profile?.targetRating ?? 1400
  return { tags, min: level - 200, max: level + 200 }
}

export function pickBlindBoxProblem({
  sessions,
  profile,
  problems,
  solvedIds = new Set<string>(),
  cfSync,
  rng = Math.random,
}: PlanInput & {
  solvedIds?: ReadonlySet<string>
  rng?: () => number
}): Problem | null {
  const solved = solvedProblemIds(sessions)
  for (const id of cfSync?.solvedIds ?? []) solved.add(id)
  const { tags, min, max } = blindBoxCriteria(sessions, profile, cfSync)
  const matching = problems.filter(
    (problem) =>
      !solved.has(problem.id) &&
      !solvedIds.has(problem.id) &&
      problem.rating > 0 &&
      problem.tags.some((tag) => tags.has(tag)),
  )
  const distance = (p: Problem) => Math.max(min - p.rating, p.rating - max, 0)
  const nearest = matching.reduce(
    (best, p) => Math.min(best, distance(p)),
    Infinity,
  )
  const pool = matching.filter((p) => distance(p) === nearest)
  return pool.length ? pool[Math.floor(rng() * pool.length)] : null
}
