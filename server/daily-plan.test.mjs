import assert from "node:assert/strict"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { build } from "esbuild"

const dir = await mkdtemp(join(tmpdir(), "icpc-daily-plan-"))
after(() => rm(dir, { recursive: true, force: true }))
const outfile = join(dir, "daily-plan.mjs")
await build({
  entryPoints: ["lib/daily-plan.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile,
})
const { buildDailyPlan, blindBoxCriteria, pickBlindBoxProblem } = await import(
  outfile
)

const problem = (id, tags, rating = 1400) => ({
  id,
  tags,
  rating,
  solvedCount: 100,
})
const profile = {
  topics: [],
  targetRating: 1500,
  estimatedLevel: 1400,
  learningSuggestions: [],
  consolidationSuggestions: [
    {
      tag: "dp",
      label: "动态规划",
      suggestedRatingRange: [1300, 1600],
    },
  ],
}

test("daily plan prioritizes pending review, fresh targeted practice, and an available frontier", () => {
  const review = {
    id: "review",
    outcome: "review",
    problem: problem("old", ["dp"]),
  }
  const solved = { outcome: "independent", problem: problem("solved", ["dp"]) }
  const recommended = problem("stretch", ["greedy"], 1600)
  const plan = buildDailyPlan({
    sessions: [review, solved],
    profile,
    problems: [problem("bank", ["dp"], 1500)],
    recommendations: [
      { problem: solved.problem, intent: "weakness" },
      { problem: review.problem, intent: "weakness" },
      { problem: recommended, intent: "stretch" },
    ],
  })
  assert.deepEqual(plan.review, { kind: "session", session: review })
  assert.equal(plan.newProblem, recommended)
  assert.equal(plan.frontierLesson.status, "frontier")
  assert.deepEqual(plan.frontierLesson.missingPrerequisites, [])
  assert.ok(plan.frontierLesson.unlockedCount > 0)
})

test("daily plan falls back to a consolidation filter and the closest fresh bank problem", () => {
  const best = problem("best", ["dp"], 1500)
  const plan = buildDailyPlan({
    sessions: [],
    profile,
    problems: [problem("hard", ["dp"], 1900), best],
  })
  assert.deepEqual(plan.review, {
    kind: "filter",
    tag: "dp",
    label: "动态规划",
    range: [1300, 1600],
  })
  assert.equal(plan.newProblem, best)
  const empty = buildDailyPlan({ sessions: [], profile: null, problems: [] })
  assert.equal(empty.review, null)
  assert.equal(empty.newProblem, null)
})

test("blind box draws deterministically from unsolved, near-level problems sharing a lit tag", () => {
  const sessions = [
    {
      kind: "assistant",
      lesson: {
        topicId: "dp",
        mastered: true,
        completed: [],
        mastery: "implement",
      },
    },
    {
      outcome: "assisted",
      problem: problem("session-solved", ["dp"]),
    },
  ]
  const first = problem("first", ["dp", "math"])
  const second = problem("second", ["dp"], 1500)
  const args = {
    sessions,
    profile,
    problems: [
      problem("session-solved", ["dp"]),
      problem("external-solved", ["dp"]),
      problem("wrong-tag", ["greedy"]),
      problem("far", ["dp"], 2100),
      first,
      second,
    ],
    solvedIds: new Set(["external-solved"]),
  }
  assert.deepEqual([...blindBoxCriteria(sessions, profile).tags], ["dp"])
  assert.equal(pickBlindBoxProblem({ ...args, rng: () => 0 }), first)
  assert.equal(pickBlindBoxProblem({ ...args, rng: () => 0.99 }), second)
})

test("blind box falls back to starter tags and the closest rating outside the band", () => {
  const closest = problem("closest", ["greedy"], 1700)
  const args = { sessions: [], profile, rng: () => 0 }
  assert.equal(
    pickBlindBoxProblem({
      ...args,
      problems: [
        problem("wrong-tag", ["interactive"]),
        problem("far", ["greedy"], 2600),
        closest,
      ],
    }),
    closest,
  )
  assert.equal(pickBlindBoxProblem({ ...args, problems: [] }), null)
})
