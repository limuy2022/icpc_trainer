import assert from "node:assert/strict"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { build } from "esbuild"

const dir = await mkdtemp(join(tmpdir(), "icpc-ability-"))
after(() => rm(dir, { recursive: true, force: true }))
const outfile = join(dir, "ability-profile.mjs")
await build({
  entryPoints: ["lib/ability-profile.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile,
})
const { buildAbilityProfile, recommendProblems } = await import(outfile)

const now = Date.parse("2026-11-20T00:00:00Z")
const day = 86_400_000
const memory = { enabled: true, background: "", goal: "", algorithms: [] }
const profile = (options = {}) =>
  buildAbilityProfile({
    sessions: [],
    cfRating: 1600,
    learnerMemory: memory,
    xcpcProfile: null,
    now,
    ...options,
  })
const topic = (portrait, tag) =>
  portrait.topics.find((item) => item.tag === tag)
const problem = (id, tag, rating = 1600, solvedCount = 1000) => ({
  id,
  name: id,
  tags: [tag],
  rating,
  solvedCount,
  contestId: 1,
  index: id,
})
const attempt = (
  id,
  tag,
  outcome,
  { rating = 1600, hints = 0, days = 0 } = {},
) => ({
  id,
  problem: problem(id, tag, rating),
  outcome,
  hints,
  createdAt: new Date(now - days * day).toISOString(),
})
const lesson = (topicId, mastered = true, days = 0) => ({
  ...attempt(topicId, "implementation", "training", { days }),
  kind: "assistant",
  lesson: {
    topicId,
    mastered,
    mastery: "learning",
    stage: "practice",
    completed: [],
  },
})

test("cold start uses CF rating or defaults to 1400 and recommends popular foundation problems", () => {
  const portrait = profile()
  assert.equal(portrait.targetRating, 1600)
  assert.equal(portrait.estimatedLevel, 1600)
  assert.equal(profile({ cfRating: null }).targetRating, 1400)
  assert.deepEqual(portrait.sources, ["cf-rating"])
  assert.ok(portrait.topics.every((item) => item.status === "unexplored"))
  const bank = ["greedy", "math", "dp", "implementation", "graphs"].map(
    (tag, i) => problem(String(i), tag),
  )
  bank.push(problem("obscure", "greedy", 1600, 0))
  const items = recommendProblems(bank, portrait, new Set())
  assert.equal(items.length, 5)
  assert.ok(
    items.every(
      (item) =>
        item.problem.solvedCount && item.problem.rating === 1600 && item.reason,
    ),
  )
  assert.ok(new Set(items.map((item) => item.tag)).size >= 4)
})

test("outcomes, hints, and rating determine topic scores and the estimated level", () => {
  const sessions = [
    attempt("a", "greedy", "independent", { rating: 1900 }),
    attempt("b", "dp", "assisted", { rating: 1700, hints: 3 }),
    attempt("c", "dp", "review"),
    attempt("d", "math", "training"),
    { ...attempt("e", "math", "independent"), kind: "assistant" },
    attempt("f", "strings", "review"),
  ]
  const portrait = profile({ sessions })
  const dp = topic(portrait, "dp")
  assert.deepEqual(
    [
      dp.attempts,
      dp.solved,
      dp.independent,
      dp.assisted,
      dp.review,
      dp.avgHints,
      dp.avgSolvedRating,
    ],
    [2, 1, 0, 1, 1, 3, 1700],
  )
  assert.ok(topic(portrait, "greedy").score > dp.score)
  assert.ok(dp.score > topic(portrait, "strings").score)
  assert.equal(topic(portrait, "math").attempts, 1)
  assert.equal(portrait.estimatedLevel, 1661)
  assert.equal(profile({ sessions, cfRating: null }).targetRating, 1800)
})

test("decay starts at day 14 for previously solved or mastered topics", () => {
  const sessions = [
    attempt("a", "greedy", "independent", { days: 13 }),
    attempt("b", "math", "review", { days: 30 }),
    lesson("dsu", true, 14),
  ]
  assert.equal(topic(profile({ sessions }), "greedy").decayRisk, 0)
  const later = profile({ sessions, now: now + day })
  assert.equal(topic(later, "greedy").status, "stale")
  assert.equal(topic(later, "greedy").daysSinceLastPractice, 14)
  assert.equal(topic(later, "dsu").status, "stale")
  const refreshed = lesson("dsu", true, 30)
  refreshed.lesson.lastPracticedAt = new Date(now).toISOString()
  assert.equal(topic(profile({ sessions: [refreshed] }), "dsu").decayRisk, 0)
  assert.equal(topic(later, "math").decayRisk, 0)
  assert.ok(
    topic(profile({ sessions, now: now + 30 * day }), "greedy").decayRisk >
      topic(later, "greedy").decayRisk,
  )
})

test("matches self-assessment names and lesson mastery against recent performance", () => {
  const portrait = profile({
    sessions: [
      attempt("a", "dp", "review"),
      attempt("b", "strings", "independent"),
      lesson("dp"),
    ],
    learnerMemory: {
      ...memory,
      algorithms: [
        { name: "KMP", level: "learning", note: "" },
        { name: "并查集", level: "explain", note: "" },
      ],
    },
  })
  assert.equal(topic(portrait, "dp").selfAssessment.mismatch, "overestimated")
  assert.equal(
    topic(portrait, "strings").selfAssessment.mismatch,
    "underestimated",
  )
  assert.equal(topic(portrait, "dsu").selfAssessment.mismatch, "aligned")
})

test("local evidence outweighs the XCPC prior as samples accumulate", () => {
  const xcpcProfile = {
    key: "test",
    rating: 1400,
    contests: 2,
    fetchedAt: new Date(now).toISOString(),
    axes: [{ category: "dp", problems: 5, score: 81, established: true }],
  }
  const cold = profile({ xcpcProfile })
  assert.equal(topic(cold, "dp").score, 81)
  assert.equal(topic(cold, "dp").confidence, "low")
  assert.equal(topic(cold, "math").status, "unexplored")
  const sessions = Array.from({ length: 6 }, (_, i) =>
    attempt(String(i), "dp", "review"),
  )
  const local = topic(profile({ sessions, xcpcProfile }), "dp")
  assert.ok(local.score < 35)
  assert.equal(local.confidence, "high")
})

test("learning suggestions favor rating fit, satisfied prerequisites, and unmastered lessons", () => {
  const cold = profile({ cfRating: 1400 })
  assert.equal(cold.learningSuggestions.length, 5)
  assert.ok(
    cold.learningSuggestions.every(
      (item) =>
        item.prerequisitesMet &&
        item.ratingBand[0] <= 1400 &&
        item.ratingBand[1] >= 1400,
    ),
  )
  assert.ok(
    !cold.learningSuggestions.some((item) => item.topicId === "fenwick"),
  )
  const ready = profile({
    cfRating: 2450,
    sessions: [
      lesson("prefix"),
      lesson("seg"),
      attempt("a", "trees", "independent", { rating: 2450 }),
    ],
  })
  assert.ok(
    ready.learningSuggestions.every(
      (item) => !["prefix", "seg", "greedy"].includes(item.topicId),
    ),
  )
  const missing = profile({ cfRating: 2800 }).learningSuggestions
  assert.ok(!missing.some((item) => item.topicId === "persistent-seg"))
  const prerequisitesMet = profile({
    cfRating: 2800,
    sessions: [
      lesson("prefix"),
      lesson("seg"),
      attempt("a", "data structures", "review", { rating: 2800 }),
    ],
  }).learningSuggestions
  assert.ok(
    prerequisitesMet.some(
      (item) => item.topicId === "persistent-seg" && item.prerequisitesMet,
    ),
  )
})

test("identifies review, hint dependence, and forgetting as distinct consolidation triggers", () => {
  const portrait = profile({
    sessions: [
      attempt("a", "dp", "review"),
      attempt("b", "strings", "assisted", { hints: 3 }),
      attempt("c", "greedy", "independent", { days: 20 }),
    ],
  })
  assert.deepEqual(
    portrait.consolidationSuggestions.map((item) => item.trigger),
    ["review-pending", "hint-dependent", "stale"],
  )
  assert.deepEqual(
    portrait.consolidationSuggestions[0].suggestedRatingRange,
    [1450, 1650],
  )
  const resolved = profile({
    sessions: [
      attempt("a", "dp", "review", { days: 1 }),
      attempt("a", "dp", "independent"),
    ],
  })
  assert.ok(
    !resolved.consolidationSuggestions.some(
      (item) => item.trigger === "review-pending",
    ),
  )
})

test("recommendations fill intent slots, exclude attempts, and deduplicate overlapping candidates", () => {
  const portrait = profile({
    sessions: [
      attempt("r", "dp", "review"),
      attempt("s", "greedy", "independent"),
      attempt("t", "strings", "assisted", { hints: 3 }),
    ],
  })
  const bank = [
    problem("w", "dp"),
    problem("c", "dp", 1500),
    problem("s", "greedy", 1800, 200000),
    problem("stretch", "greedy", 1800),
    problem("l", "dsu"),
    problem("extra", "graphs"),
  ]
  bank.push(bank[0])
  const items = recommendProblems(bank, portrait, new Set(["s"]), {
    activeLessonTags: ["dsu"],
  })
  assert.equal(items.length, 5)
  assert.deepEqual(
    new Set(items.map((item) => item.intent)),
    new Set(["weakness", "consolidation", "stretch", "lesson-transfer"]),
  )
  assert.equal(new Set(items.map((item) => item.problem.id)).size, items.length)
  assert.ok(
    items.every((item) => item.reason.trim() && item.problem.id !== "s"),
  )
  assert.deepEqual(
    recommendProblems(bank, portrait, new Set(["s"]), {
      activeLessonTags: ["dsu"],
    }),
    items,
  )
})

test("reserves an active lesson candidate when its tag also needs improvement", () => {
  const portrait = profile({
    sessions: [lesson("dsu", false), attempt("a", "greedy", "independent")],
  })
  const items = recommendProblems(
    [problem("transfer", "dsu"), problem("baseline", "math")],
    portrait,
    new Set(),
    { activeLessonTags: ["dsu"] },
  )
  assert.equal(
    items.find((item) => item.problem.id === "transfer").intent,
    "lesson-transfer",
  )
})
