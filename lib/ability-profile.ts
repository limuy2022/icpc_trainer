import { assistantTopics } from "./assistant"
import {
  isLessonDeferred,
  isLessonMastered,
  lessonCatalog,
} from "./lessons"
import type { LearnerMemory, Mastery } from "./learner-memory"
import { tagLabels, type Problem, type Session } from "./types"
import type { XcpcCategory, XcpcProfile } from "./xcpc-profile"

export type AbilityTopicStatus =
  "unexplored" | "weak" | "developing" | "proficient" | "stale"
export type SelfAssessmentMismatch =
  "overestimated" | "underestimated" | "aligned"
type RatingRange = [number, number]
export type TopicAbility = {
  tag: string
  label: string
  status: AbilityTopicStatus
  confidence: "low" | "medium" | "high"
  score: number
  attempts: number
  solved: number
  independent: number
  assisted: number
  review: number
  avgHints: number
  avgSolvedRating: number | null
  lastPracticedAt: string | null
  daysSinceLastPractice: number | null
  decayRisk: number
  selfAssessment: { level: Mastery; mismatch: SelfAssessmentMismatch } | null
}

type Advice = { reason: string }
export type LearningSuggestion = Advice & {
  topicId: string
  name: string
  chapter: string
  tag: string
  priority: number
  ratingBand: RatingRange
  prerequisitesMet: boolean
  missingPrerequisites: string[]
  goal: string
}
export type ConsolidationTrigger = "review-pending" | "hint-dependent" | "stale"
export type ConsolidationSuggestion = Advice & {
  tag: string
  label: string
  trigger: ConsolidationTrigger
  urgency: number
  topicId?: string
  daysSinceLastPractice: number | null
  actionHint: string
  suggestedRatingRange: RatingRange
}
export type RecommendationIntent =
  "weakness" | "consolidation" | "stretch" | "lesson-transfer"
export type ProblemRecommendation = Advice & {
  problem: Problem
  intent: RecommendationIntent
  tag: string
}
export type AbilityProfile = {
  targetRating: number
  estimatedLevel: number
  topics: TopicAbility[]
  learningSuggestions: LearningSuggestion[]
  consolidationSuggestions: ConsolidationSuggestion[]
  sources: ("training" | "cf-rating" | "learner-memory" | "lessons" | "xcpc")[]
}
export type AbilityRecommendationsPayload = {
  profile: AbilityProfile
  recommendations: ProblemRecommendation[]
  bankSource: string
  generatedAt: string
}

type LessonMetadata = {
  prerequisites: string[]
  ratingBand: RatingRange
  importance: number
}
const lessonMetadata: Record<string, LessonMetadata> = {
  prefix: { prerequisites: [], ratingBand: [800, 1600], importance: 10 },
  "binary-search": {
    prerequisites: [],
    ratingBand: [900, 1800],
    importance: 10,
  },
  greedy: { prerequisites: [], ratingBand: [800, 1900], importance: 10 },
  dsu: { prerequisites: [], ratingBand: [1200, 2000], importance: 9 },
  dp: { prerequisites: [], ratingBand: [1200, 2100], importance: 10 },
  shortest: {
    prerequisites: ["wiki-graph_bfs"],
    ratingBand: [1400, 2200],
    importance: 9,
  },
  seg: { prerequisites: ["prefix"], ratingBand: [1600, 2500], importance: 9 },
  fenwick: {
    prerequisites: ["prefix", "bitmasks"],
    ratingBand: [1400, 2200],
    importance: 9,
  },
  kmp: { prerequisites: [], ratingBand: [1500, 2300], importance: 8 },
  hld: {
    prerequisites: ["trees", "seg"],
    ratingBand: [2000, 3000],
    importance: 8,
  },
  "max-flow": {
    prerequisites: ["wiki-graph_bfs", "dfs and similar"],
    ratingBand: [1900, 2900],
    importance: 8,
  },
  "persistent-seg": {
    prerequisites: ["seg", "prefix"],
    ratingBand: [2200, 3300],
    importance: 7,
  },
  "wiki-graph_bfs": {
    prerequisites: [],
    ratingBand: [900, 1700],
    importance: 9,
  },
  "wiki-graph_topo": {
    prerequisites: ["wiki-graph_bfs"],
    ratingBand: [1300, 2100],
    importance: 8,
  },
}
const catalogById = new Map(lessonCatalog.map((topic) => [topic.id, topic]))
const coreTags = [
  "greedy",
  "implementation",
  "math",
  "binary search",
  "dp",
  "data structures",
  "sortings",
  "graphs",
  "strings",
  "two pointers",
  "brute force",
]
const categoryTags: Record<XcpcCategory, string[]> = {
  adhoc: ["implementation", "constructive algorithms", "greedy"],
  technique: ["binary search", "two pointers", "sortings"],
  search: ["dfs and similar", "brute force", "meet-in-the-middle", "bitmasks"],
  offline: ["divide and conquer"],
  random: ["probabilities", "hashing"],
  dataStructure: ["data structures", "dsu"],
  graph: ["graphs", "shortest paths", "trees", "2-sat"],
  flow: ["flows", "graph matchings"],
  dp: ["dp"],
  string: [
    "strings",
    "hashing",
    "string suffix structures",
    "expression parsing",
  ],
  math: [
    "math",
    "combinatorics",
    "number theory",
    "matrices",
    "fft",
    "chinese remainder theorem",
  ],
  probability: ["probabilities", "games"],
  geometry: ["geometry"],
}
const day = 86_400_000
const clamp = (value: number, min = 0, max = 100) =>
  Math.max(min, Math.min(max, value))
const isSolved = (session: Session) =>
  session.outcome === "independent" || session.outcome === "assisted"
const ratingOf = (session: Session) =>
  Number.isFinite(session.problem.rating) && session.problem.rating > 0
    ? session.problem.rating
    : null
const hintsOf = (session: Session) =>
  Number.isFinite(session.hints) ? Math.max(0, session.hints) : 0
const timestamp = (session: Session) =>
  [
    Date.parse(session.lesson?.lastPracticedAt ?? ""),
    Date.parse(session.completedAt ?? ""),
    session.startedAt,
    Date.parse(session.createdAt),
  ].find((value) => value !== null && Number.isFinite(value)) ?? null
const age = (date: number | null, now: number) =>
  date === null ? null : Math.max(0, Math.floor((now - date) / day))
const recentWeight = (days: number | null) => 2 ** (-(days ?? 30) / 45)
const ratingWindow = (
  rating: number,
  lower: number,
  upper: number,
): RatingRange => [
  clamp(rating + lower, 800, 3500),
  clamp(rating + upper, 800, 3500),
]
const distance = (rating: number, [min, max]: RatingRange) =>
  Math.max(min - rating, rating - max, 0)
const latest = (dates: (number | null)[]) =>
  dates.reduce<number | null>(
    (last, date) => (date === null ? last : Math.max(last ?? date, date)),
    null,
  )
const masteryOrder: Record<Mastery, number> = {
  learning: 0,
  explain: 1,
  implement: 2,
}

export function buildAbilityProfile({
  sessions,
  cfRating,
  learnerMemory,
  xcpcProfile,
  now = Date.now(),
}: {
  sessions: Session[]
  cfRating: number | null
  learnerMemory: LearnerMemory
  xcpcProfile: XcpcProfile | null
  now?: number
}): AbilityProfile {
  const attempts = sessions.filter(
    (session) => session.kind !== "assistant" && !session.lesson,
  )
  const solved = attempts.filter(isSolved)
  const lastSolveByProblem = new Map<string, number>()
  for (const session of solved) {
    const date = timestamp(session)
    if (date !== null)
      lastSolveByProblem.set(
        session.problem.id,
        Math.max(date, lastSolveByProblem.get(session.problem.id) ?? -Infinity),
      )
  }
  const ratings = solved
    .flatMap((session) => ratingOf(session) ?? [])
    .sort((a, b) => a - b)
  const middle = Math.floor(ratings.length / 2)
  const median = ratings.length
    ? (ratings[middle] + ratings[Math.floor((ratings.length - 1) / 2)]) / 2
    : 1400
  const targetRating = cfRating ?? median
  const estimate = solved.reduce(
    (total, session) => {
      const rating = ratingOf(session)
      if (rating === null) return total
      const weight =
        recentWeight(age(timestamp(session), now)) *
        (session.outcome === "independent" ? 1 : 0.5)
      const adjustedRating =
        rating -
        (session.outcome === "assisted"
          ? 75 + Math.min(hintsOf(session), 8) * 25
          : 0)
      return {
        sum: total.sum + weight * adjustedRating,
        weight: total.weight + weight,
      }
    },
    {
      sum: cfRating === null ? 0 : cfRating * 3,
      weight: cfRating === null ? 0 : 3,
    },
  )

  const lessons = sessions.flatMap((session) => {
    const topic = session.lesson && catalogById.get(session.lesson.topicId)
    return topic && session.lesson && !isLessonDeferred(session.lesson)
      ? [
          {
            topic,
            session,
            level: isLessonMastered(session.lesson)
              ? ("implement" as const)
              : session.lesson.mastery,
          },
        ]
      : []
  })
  const mastered = new Set(
    lessons
      .filter(({ session }) => isLessonMastered(session.lesson))
      .map(({ topic }) => topic.id),
  )
  const assessments = new Map<string, Mastery>()
  function assess(tag: string | undefined, level: Mastery) {
    if (!tag) return
    const previous = assessments.get(tag)
    if (!previous || masteryOrder[level] > masteryOrder[previous])
      assessments.set(tag, level)
  }
  for (const { topic, level } of lessons) assess(topic.tag, level)
  for (const { name, level } of learnerMemory.enabled
    ? learnerMemory.algorithms
    : []) {
    const normalized = name.trim().toLowerCase()
    const direct = Object.keys(tagLabels).find(
      (tag) =>
        tag === normalized || tagLabels[tag].toLowerCase() === normalized,
    )
    const topic = lessonCatalog.find((topic) =>
      [topic.id, topic.name, topic.memoryName].some(
        (value) => value.toLowerCase() === normalized,
      ),
    )
    assess(
      direct ??
        topic?.tag ??
        assistantTopics.find((topic) => topic.match.test(name))?.tag,
      level,
    )
  }
  const axes =
    xcpcProfile?.axes.filter(
      (axis) => axis.problems > 0 && Number.isFinite(axis.score),
    ) ?? []
  const topics = Object.entries(tagLabels).map(([tag, label]): TopicAbility => {
    const tagged = attempts.filter(
      (session) =>
        Array.isArray(session.problem.tags) &&
        session.problem.tags.includes(tag),
    )
    const taggedSolved = tagged.filter(isSolved)
    const independent = taggedSolved.filter(
      (session) => session.outcome === "independent",
    ).length
    const assisted = taggedSolved.length - independent
    const review = tagged.filter(
      (session) => session.outcome === "review",
    ).length
    const avgHints =
      taggedSolved.reduce((sum, session) => sum + hintsOf(session), 0) /
      (taggedSolved.length || 1)
    const solvedRatings = taggedSolved.flatMap(
      (session) => ratingOf(session) ?? [],
    )
    const latestPractice = latest([
      ...tagged.map(timestamp),
      ...lessons
        .filter(({ topic }) => topic.tag === tag)
        .map(({ session }) => timestamp(session)),
    ])
    const daysSinceLastPractice = age(latestPractice, now)
    const level = assessments.get(tag)
    const retained = taggedSolved.length > 0 || level === "implement"
    const decayRisk =
      retained && daysSinceLastPractice !== null && daysSinceLastPractice >= 14
        ? clamp(35 + (daysSinceLastPractice - 14) * 2)
        : 0

    const evidence = tagged.reduce(
      (total, session) => {
        const gap = (ratingOf(session) ?? targetRating) - targetRating
        const difficulty = clamp(gap / 25, -18, 18)
        const values = {
          independent: 86 + difficulty,
          assisted: 64 + difficulty - Math.min(hintsOf(session), 8) * 5,
          review: 25 + difficulty / 2,
          training: 45,
        }
        const weight =
          recentWeight(age(timestamp(session), now)) *
          (session.outcome === "training" ? 0.2 : 1)
        return {
          sum: total.sum + clamp(values[session.outcome] ?? 45) * weight,
          weight: total.weight + weight,
        }
      },
      { sum: 0, weight: 0 },
    )
    const priors = axes.filter((axis) =>
      categoryTags[axis.category]?.includes(tag),
    )
    const priorWeight = priors.length
      ? Math.max(...priors.map((axis) => (axis.established ? 1 : 0.4))) /
        (1 + tagged.length / 2)
      : 0
    const priorScore = priors.length
      ? priors.reduce((sum, axis) => sum + clamp(axis.score), 0) / priors.length
      : 0
    const lessonWeight = level ? 0.35 / (1 + tagged.length) : 0
    const lessonScore = level ? [38, 58, 76][masteryOrder[level]] : 0
    const weight = evidence.weight + priorWeight + lessonWeight
    const score = weight
      ? Math.round(
          clamp(
            (evidence.sum +
              priorScore * priorWeight +
              lessonScore * lessonWeight) /
              weight -
              decayRisk * 0.18,
          ),
        )
      : 0

    const recent = tagged.filter(
      (session) =>
        (age(timestamp(session), now) ?? Infinity) <= 45 &&
        session.outcome !== "training",
    )
    const needsHelp = recent.filter(
      (session) =>
        session.outcome === "review" ||
        (session.outcome === "assisted" && hintsOf(session) >= 2),
    )
    const mismatch =
      level === "implement" &&
      needsHelp.length > 0 &&
      needsHelp.length * 2 >= recent.length
        ? "overestimated"
        : level === "learning" &&
            recent.some(
              (session) =>
                session.outcome === "independent" &&
                (ratingOf(session) ?? -Infinity) >= targetRating,
            )
          ? "underestimated"
          : "aligned"
    return {
      tag,
      label,
      score,
      decayRisk,
      daysSinceLastPractice,
      status: decayRisk
        ? "stale"
        : !weight
          ? "unexplored"
          : score < 48
            ? "weak"
            : score < 73
              ? "developing"
              : "proficient",
      confidence:
        evidence.weight >= 5 ? "high" : evidence.weight >= 2 ? "medium" : "low",
      attempts: tagged.length,
      solved: taggedSolved.length,
      independent,
      assisted,
      review,
      avgHints: Math.round(avgHints * 10) / 10,
      avgSolvedRating: solvedRatings.length
        ? Math.round(
            solvedRatings.reduce((sum, rating) => sum + rating, 0) /
              solvedRatings.length,
          )
        : null,
      lastPracticedAt:
        latestPractice === null ? null : new Date(latestPractice).toISOString(),
      selfAssessment: level ? { level, mismatch } : null,
    }
  })

  const byTag = new Map(topics.map((topic) => [topic.tag, topic]))
  const learningSuggestions = Object.entries(lessonMetadata)
    .flatMap(([topicId, metadata]): LearningSuggestion[] => {
      const lesson = catalogById.get(topicId)
      if (!lesson?.tag || mastered.has(topicId)) return []
      const ability = byTag.get(lesson.tag)
      if (
        !ability ||
        ability.status === "proficient" ||
        ability.status === "stale"
      )
        return []
      const ratingGap = distance(targetRating, metadata.ratingBand)
      if (ratingGap > 300) return []
      const missing = metadata.prerequisites.filter(
        (prerequisite) =>
          !mastered.has(prerequisite) &&
          byTag.get(prerequisite)?.status !== "proficient",
      )
      if (missing.length > 1) return []
      return [
        {
          topicId,
          name: lesson.name,
          chapter: lesson.chapter,
          tag: lesson.tag,
          goal: lesson.goal,
          priority: Math.round(
            metadata.importance * 8 +
              (100 - ability.score) / 10 -
              ratingGap / 15 -
              missing.length * 24,
          ),
          ratingBand: metadata.ratingBand,
          prerequisitesMet: !missing.length,
          missingPrerequisites: missing.map(
            (id) => catalogById.get(id)?.name ?? tagLabels[id] ?? id,
          ),
          reason: missing.length
            ? "先补齐缺少的前置知识，再进入本专题。"
            : "本专题适合当前训练难度，可以补强相关能力。",
        },
      ]
    })
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 5)

  const consolidationSuggestions = topics
    .flatMap((topic): ConsolidationSuggestion[] => {
      const { tag, label, daysSinceLastPractice } = topic
      // Treat a newer solve of the same problem as resolving an older review.
      const pendingReview =
        topic.review > 0 &&
        attempts.some(
          (session) =>
            session.outcome === "review" &&
            Array.isArray(session.problem.tags) &&
            session.problem.tags.includes(tag) &&
            (lastSolveByProblem.get(session.problem.id) ?? -Infinity) <=
              (timestamp(session) ?? -Infinity),
        )
      const mismatch = topic.selfAssessment?.mismatch === "overestimated"
      const common = {
        tag,
        label,
        daysSinceLastPractice,
        topicId:
          lessons.find(
            (item) =>
              item.topic.tag === tag && isLessonMastered(item.session.lesson),
          )?.topic.id ??
          Object.keys(lessonMetadata).find(
            (id) => catalogById.get(id)?.tag === tag,
          ),
        suggestedRatingRange: ratingWindow(targetRating, -150, 50),
      }
      if (pendingReview || mismatch)
        return [
          {
            ...common,
            trigger: "review-pending",
            urgency: 90,
            reason: pendingReview
              ? "这个标签下还有待复盘的题目。"
              : "近期练习表现低于自我评估。",
            actionHint: "回顾卡住的步骤，再独立完成一道同类题。",
          },
        ]
      if (
        topic.solved &&
        (topic.assisted > topic.solved / 2 || topic.avgHints >= 2)
      )
        return [
          {
            ...common,
            trigger: "hint-dependent",
            urgency: 75,
            reason: "这个标签下的解题记录显示你经常使用提示。",
            actionHint: "先独立写出关键观察，再决定是否查看提示。",
          },
        ]
      if (topic.decayRisk)
        return [
          {
            ...common,
            trigger: "stale",
            urgency: 45 + Math.round(topic.decayRisk / 4),
            reason: "这个标签下已有解题或掌握记录，近期练习较少。",
            actionHint: "先回忆算法的适用条件，再限时完成一道同类题。",
          },
        ]
      return []
    })
    .sort((a, b) => b.urgency - a.urgency)
    .slice(0, 5)

  const sources: AbilityProfile["sources"] = []
  if (attempts.length) sources.push("training")
  if (cfRating !== null) sources.push("cf-rating")
  if (learnerMemory.enabled && learnerMemory.algorithms.length)
    sources.push("learner-memory")
  if (lessons.length) sources.push("lessons")
  if (axes.length) sources.push("xcpc")
  const priority: Record<AbilityTopicStatus, number> = {
    weak: 0,
    stale: 1,
    developing: 2,
    proficient: 3,
    unexplored: 4,
  }
  return {
    targetRating,
    estimatedLevel: Math.round(
      estimate.weight ? estimate.sum / estimate.weight : targetRating,
    ),
    topics: topics.sort(
      (a, b) =>
        priority[a.status] - priority[b.status] ||
        b.attempts - a.attempts ||
        b.score - a.score,
    ),
    learningSuggestions,
    consolidationSuggestions,
    sources,
  }
}

export function recommendProblems(
  bank: Problem[],
  profile: AbilityProfile,
  excludedIds: Set<string>,
  options?: {
    limit?: number
    activeLessonTags?: string[]
  },
): ProblemRecommendation[] {
  const { targetRating: target, topics } = profile
  const coldStart = !profile.sources.includes("training")
  const seen = new Set(excludedIds)
  const usedTags = new Set<string>()
  const items: ProblemRecommendation[] = []
  const limit = options?.limit ?? 5
  const weaknesses = topics
    .filter((topic) => topic.status === "weak" || topic.status === "developing")
    .sort(
      (a, b) =>
        Number(coreTags.includes(b.tag)) - Number(coreTags.includes(a.tag)) ||
        a.score - b.score,
    )
    .map((topic) => topic.tag)
  const proficient = topics
    .filter((topic) => topic.status === "proficient")
    .map((topic) => topic.tag)
  const reasons: Record<RecommendationIntent, string> = {
    weakness: "在当前难度附近练习这个相对薄弱的标签。",
    consolidation: "用一道同类题检验复盘效果或减少提示依赖。",
    stretch: "在核心或熟悉的标签上挑战更高的难度。",
    "lesson-transfer": "把正在学习的专题用到一道新题中。",
  }

  function pick(
    intent: RecommendationIntent,
    tags: string[],
    range: RatingRange,
    reason = reasons[intent],
  ) {
    if (items.length >= limit || !tags.length) return
    const tagPriority = new Map(
      [...new Set(tags)].map((tag, index) => [tag, index]),
    )
    const midpoint = (range[0] + range[1]) / 2
    let best: { problem: Problem; tag: string; rank: number } | undefined
    for (const problem of bank) {
      if (seen.has(problem.id) || distance(problem.rating, range)) continue
      for (const tag of problem.tags) {
        const priority = tagPriority.get(tag)
        if (priority === undefined) continue
        const rank =
          (problem.solvedCount > 0 ? 25 : 0) +
          Math.log1p(problem.solvedCount) * 4 -
          Math.abs(problem.rating - midpoint) / 35 -
          priority * 1.2 -
          (usedTags.has(tag) ? 9 : 0)
        if (
          !best ||
          rank > best.rank ||
          (rank === best.rank && problem.id < best.problem.id)
        )
          best = { problem, tag, rank }
      }
    }
    if (!best) return
    items.push({ problem: best.problem, tag: best.tag, intent, reason })
    seen.add(best.problem.id)
    usedTags.add(best.tag)
  }

  const foundation = "从当前目标难度附近的常见基础题开始。"
  const normal = ratingWindow(target, -100, 100)
  const consolidation = profile.consolidationSuggestions[0]
  if (consolidation) {
    pick(
      "consolidation",
      profile.consolidationSuggestions.map((item) => item.tag),
      consolidation.suggestedRatingRange,
      reasons.consolidation,
    )
  }
  pick("lesson-transfer", options?.activeLessonTags ?? [], normal)
  pick(
    "weakness",
    weaknesses,
    normal,
    coldStart ? foundation : reasons.weakness,
  )
  if (!coldStart && target < 3500)
    pick(
      "stretch",
      [...proficient, ...coreTags],
      ratingWindow(target, 100, 250),
    )
  while (items.length < limit) {
    const before = items.length
    pick("weakness", [...weaknesses, ...coreTags], normal, foundation)
    if (before === items.length)
      pick(
        "weakness",
        [...coreTags, ...Object.keys(tagLabels)],
        ratingWindow(target, -300, 300),
        foundation,
      )
    if (before === items.length) break
  }
  return items
}
