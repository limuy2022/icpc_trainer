import assert from "node:assert/strict"
import { test } from "node:test"
import { build } from "esbuild"

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { aggregateBottlenecks } from "./lib/bottlenecks"
      export { mergeTraining } from "./lib/training-merge"
      export { extractTakeaway, takeawayTemplate } from "./lib/takeaway-extract"
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
})
const {
  aggregateBottlenecks,
  mergeTraining,
  extractTakeaway,
  takeawayTemplate,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
)

test("aggregation counts each valid tag once per training session", () => {
  assert.deepEqual(
    aggregateBottlenecks([
      { bottlenecks: ["proof", "modeling", "proof", "unknown"] },
      { bottlenecks: ["proof", "reading"] },
      { kind: "assistant", bottlenecks: ["proof"] },
      { lesson: {}, bottlenecks: ["modeling"] },
      { bottlenecks: "algorithm" },
      {},
    ]),
    [
      { tag: "proof", count: 2 },
      { tag: "modeling", count: 1 },
      { tag: "reading", count: 1 },
      { tag: "algorithm", count: 0 },
      { tag: "implementation", count: 0 },
    ],
  )
})

test("merge preserves legacy records, concurrent additions, and explicit removals", () => {
  const legacy = { id: "training", elapsed: 0, hints: 0, messages: [] }
  const baseline = { ...legacy, bottlenecks: ["proof"] }
  const local = { ...legacy, bottlenecks: ["reading"] }
  const remote = { ...legacy, bottlenecks: ["proof", "modeling", "modeling"] }
  assert.deepEqual(mergeTraining([legacy], [legacy], [remote])[0].bottlenecks, [
    "modeling",
    "proof",
  ])
  assert.deepEqual(
    mergeTraining([baseline], [local], [remote])[0].bottlenecks,
    ["modeling", "reading"],
  )
  assert.deepEqual(
    mergeTraining([baseline], [{ ...legacy, bottlenecks: [] }], [baseline])[0]
      .bottlenecks,
    [],
  )
  assert.equal(
    Object.hasOwn(
      mergeTraining([legacy], [legacy], [legacy])[0],
      "bottlenecks",
    ),
    false,
  )
})

test("takeaway finds a marked assistant insight and strips markdown and code", () => {
  const messages = [
    { role: "user", content: "这题怎么做？" },
    {
      role: "assistant",
      content: [
        "可以从例子入手。",
        "```text",
        "关键观察：不要使用代码块里的内容。",
        "```",
        "### **关键观察**",
        "> - 当正向状态难维护时，尝试**倒序处理**。用[小例子](https://example.com)检查边界。然后再写代码。",
      ].join("\n"),
    },
  ]
  assert.equal(
    extractTakeaway({ messages, notes: "" }),
    "当正向状态难维护时，尝试倒序处理。用小例子检查边界。",
  )
})

test("takeaway prefers a learner realization, supports notes, and falls back to a template", () => {
  const notes = "- 先给变量画一条数轴再处理交集。"
  const messages = [
    {
      role: "user",
      content: "I realized that checking the endpoints exposes the invariant.",
    },
    {
      role: "assistant",
      content: "**Takeaway:** Try tracking the smallest feasible range.",
    },
  ]
  assert.equal(
    extractTakeaway({ messages, notes }),
    "Checking the endpoints exposes the invariant.",
  )
  assert.equal(
    extractTakeaway({ messages: [], notes }),
    "先给变量画一条数轴再处理交集。",
  )
  assert.equal(extractTakeaway({ messages: [], notes: "" }), takeawayTemplate)
  assert.equal(
    extractTakeaway(
      { messages: [{ role: "user", content: "Can you help?" }], notes: "" },
      "English template",
    ),
    "English template",
  )
})
