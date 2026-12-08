import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import { transform } from "esbuild"

const source = await readFile(
  new URL("../lib/workspace-filters.ts", import.meta.url),
  "utf8",
)
const { code } = await transform(source, { loader: "ts" })
const { filterHistorySessions, sortAbilityTopics } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
)

test("history search matches each field and combines with the outcome filter", () => {
  const session = {
    problem: { id: "123A", name: "Binary Search" },
    takeaway: "Check boundaries",
    notes: "Use an invariant",
    outcome: "review",
  }
  const sessions = [
    session,
    { problem: { id: "456C" }, outcome: "assisted", notes: 42 },
  ]
  for (const term of [" 123a ", "BINARY", "boundaries", "invariant"]) {
    assert.deepEqual(filterHistorySessions(sessions, term, "all"), [session])
  }
  assert.deepEqual(filterHistorySessions(sessions, "binary", "assisted"), [])
  assert.deepEqual(filterHistorySessions(sessions, "", "review"), [session])
})

test("takeaway wall includes only nonblank takeaways", () => {
  const session = { takeaway: "Check boundaries", outcome: "independent" }
  const sessions = [session, { takeaway: "  " }, { takeaway: 42 }, {}]
  assert.deepEqual(filterHistorySessions(sessions, "", "all", true), [session])
  assert.deepEqual(filterHistorySessions(sessions, "", "review", true), [])
})

test("topic sorting honors mastery and practice recency without mutating the profile", () => {
  const unexplored = {
    status: "unexplored",
    score: 0,
    daysSinceLastPractice: null,
  }
  const newest = { status: "weak", score: 25, daysSinceLastPractice: 0 }
  const strongest = {
    status: "proficient",
    score: 90,
    daysSinceLastPractice: 9,
  }
  const topics = [unexplored, newest, strongest]
  assert.deepEqual(sortAbilityTopics(topics, false, "mastery"), [
    strongest,
    newest,
    unexplored,
  ])
  assert.deepEqual(sortAbilityTopics(topics, false, "recent"), [
    newest,
    strongest,
    unexplored,
  ])
  assert.deepEqual(sortAbilityTopics(topics, true, "recent"), [
    newest,
    strongest,
  ])
  assert.deepEqual(topics, [unexplored, newest, strongest])
})
