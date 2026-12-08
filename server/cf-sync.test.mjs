import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import http from "node:http"
import { syncBuiltinESMExports } from "node:module"
import { Readable } from "node:stream"
import { mkdtemp, rm } from "node:fs/promises"
import { DatabaseSync } from "node:sqlite"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { after, test } from "node:test"
import { build } from "esbuild"

const dir = await mkdtemp(join(tmpdir(), "icpc-cf-sync-"))
after(() => rm(dir, { recursive: true, force: true }))
await build({
  entryPoints: {
    "cf-sync": "lib/cf-sync.ts",
    "skill-tree": "lib/skill-tree.ts",
    "daily-plan": "lib/daily-plan.ts",
    "sync-handler": "server/cf-sync.ts",
  },
  bundle: true,
  platform: "node",
  format: "esm",
  outExtension: { ".js": ".mjs" },
  outdir: dir,
})

const {
  isCfSyncDue,
  isValidCfHandle,
  parseCfUserRating,
  summarizeCfSubmissions,
} = await import(join(dir, "cf-sync.mjs"))
const { buildSkillTree } = await import(join(dir, "skill-tree.mjs"))
const { buildDailyPlan, pickBlindBoxProblem } = await import(
  join(dir, "daily-plan.mjs")
)
const accepted = (contestId, index, rating, tags) => ({
  verdict: "OK",
  problem: { contestId, index, rating, tags },
})

test("validates the handle character set and length", () => {
  for (const handle of ["a", "User_123.-", "a".repeat(32)]) {
    assert.equal(isValidCfHandle(handle), true, handle)
  }
  for (const handle of [
    "",
    "a".repeat(33),
    "a b",
    "a\n",
    "a/b",
    "é",
    "@user",
    "x&count=1",
  ]) {
    assert.equal(isValidCfHandle(handle), false, handle)
  }
})

test("counts distinct accepted problems and averages rated problems only", () => {
  const a = accepted(42, "A", 900, ["implementation", "implementation"])
  const data = summarizeCfSubmissions(
    "User",
    [
      a,
      a,
      accepted(42, "B1", 1200, ["implementation", "greedy"]),
      accepted(43, "A", undefined, ["implementation", "math"]),
      {
        ...accepted(42, "C", 2000, ["implementation"]),
        verdict: "WRONG_ANSWER",
      },
      accepted(undefined, "A", 1000, ["math"]),
      { verdict: "OK" },
      null,
    ],
    "2026-01-01T00:00:00.000Z",
  )
  assert.deepEqual(data, {
    handle: "User",
    syncedAt: "2026-01-01T00:00:00.000Z",
    solvedIds: ["42A", "42B1", "43A"],
    totalSolved: 3,
    tagStats: {
      implementation: { solved: 3, avgRating: 1050, maxRating: 1200 },
      greedy: { solved: 1, avgRating: 1200, maxRating: 1200 },
      math: { solved: 1, avgRating: null, maxRating: null },
    },
  })
})

test("caps stored IDs while retaining totals and tag stats", () => {
  const data = summarizeCfSubmissions(
    "User",
    Array.from({ length: 5001 }, (_, i) =>
      accepted(i + 1, "A", 1200, ["greedy"]),
    ),
  )
  assert.equal(data.solvedIds.length, 5000)
  assert.equal(data.totalSolved, 5001)
  assert.equal(data.tagStats.greedy.solved, 5001)
})

test("skill tree uses qualifying CF evidence and keeps local independence metrics", () => {
  const cfSync = summarizeCfSubmissions("User", [
    accepted(42, "A", 500, ["implementation", "binary search"]),
    accepted(42, "B", 700, ["implementation"]),
    accepted(42, "C", 600, ["greedy"]),
    accepted(42, "D", 600, ["greedy"]),
    accepted(42, "E", 600, ["greedy"]),
  ])
  const profile = {
    topics: [
      {
        tag: "implementation",
        solved: 1,
        independent: 1,
        attempts: 1,
        avgSolvedRating: 1300,
        status: "developing",
      },
    ],
  }
  const nodes = new Map(
    buildSkillTree([], profile, cfSync).nodes.map((node) => [
      node.topicId,
      node,
    ]),
  )
  assert.equal(nodes.get("prefix").status, "mastered")
  assert.equal(nodes.get("prefix").solved, 3)
  assert.equal(nodes.get("prefix").avgSolvedRating, 833)
  assert.equal(nodes.get("prefix").independentRate, 100)
  assert.equal(nodes.get("binary-search").status, "frontier")
  assert.equal(nodes.get("greedy").status, "frontier")
})

test("daily plan and blind box skip synced solves", () => {
  const cfSync = summarizeCfSubmissions("User", [
    accepted(42, "A", 1400, ["implementation"]),
    accepted(42, "B", 1400, ["implementation"]),
  ])
  const solved = {
    id: "42A",
    rating: 1400,
    tags: ["implementation"],
    solvedCount: 999,
  }
  const unsolved = {
    id: "42C",
    rating: 1500,
    tags: ["implementation"],
    solvedCount: 100,
  }
  const input = {
    sessions: [{ problem: solved, outcome: "review" }],
    profile: null,
    problems: [solved, unsolved],
    cfSync,
  }
  const plan = buildDailyPlan(input)
  assert.equal(plan.review, null)
  assert.equal(plan.newProblem, unsolved)
  assert.equal(pickBlindBoxProblem(input), unsolved)
})

test("parses only positive integer ratings from successful user.info payloads", () => {
  assert.equal(
    parseCfUserRating({ status: "OK", result: [{ rating: 1732 }] }),
    1732,
  )
  for (const rating of [undefined, null, 0, -1, 1500.5, "1500", Infinity]) {
    assert.equal(
      parseCfUserRating({ status: "OK", result: [{ rating }] }),
      null,
    )
  }
  assert.equal(
    parseCfUserRating({ status: "FAILED", result: [{ rating: 1500 }] }),
    null,
  )
  for (const payload of [null, {}, { status: "OK", result: [] }]) {
    assert.equal(parseCfUserRating(payload), null)
  }
})

test("uses the last attempt to schedule retries, with defaults for legacy snapshots", () => {
  const syncedAt = "2026-01-01T00:00:00.000Z"
  const start = Date.parse(syncedAt)
  const hour = 60 * 60 * 1000
  const snapshot = summarizeCfSubmissions("User", [], syncedAt)
  assert.equal(isCfSyncDue(null, start + hour), false)
  assert.equal(isCfSyncDue({ ...snapshot, handle: "" }, start + hour), false)
  assert.equal(
    isCfSyncDue({ ...snapshot, autoSync: false }, start + hour),
    false,
  )
  assert.equal(isCfSyncDue(snapshot, start + hour - 1), false)
  assert.equal(isCfSyncDue(snapshot, start + hour), true)
  assert.equal(isCfSyncDue(snapshot, start + 10, 10), true)
  assert.equal(
    isCfSyncDue(
      { ...snapshot, lastAttemptedAt: new Date(start + 1).toISOString() },
      start + hour,
    ),
    false,
  )
})

test("POST, PATCH and DELETE /api/cf-sync manage a binding and respect manual ratings", async (t) => {
  const databasePath = join(dir, "sync.sqlite")
  const previousEnv = {
    DATABASE_PATH: process.env.DATABASE_PATH,
    NODE_ENV: process.env.NODE_ENV,
  }
  process.env.DATABASE_PATH = databasePath
  process.env.NODE_ENV = "test"
  let handleRequest
  const serverMock = t.mock.method(http, "createServer", (listener) => {
    handleRequest = listener
    return { listen() {} }
  })
  syncBuiltinESMExports()
  const signalListeners = new Set(process.listeners("SIGTERM"))
  let handler
  try {
    handler = await import(join(dir, "sync-handler.mjs"))
    await import(resolve("release/server.mjs"))
  } finally {
    serverMock.mock.restore()
    syncBuiltinESMExports()
    for (const listener of process.listeners("SIGTERM")) {
      if (!signalListeners.has(listener)) process.off("SIGTERM", listener)
    }
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }

  const { readCfSync, runDueCfSyncPass } = handler
  const fixture = new DatabaseSync(databasePath)
  t.after(() => fixture.close())
  fixture.exec(`
    INSERT INTO users (id, username, password_hash, role, created_at, cf_rating, must_change_password)
    VALUES ('a', 'alice', 'fixture', 'member', '2026-01-01', 1450, 0),
           ('b', 'bob', 'fixture', 'member', '2026-01-01', 1700, 0);
  `)
  const tokens = { a: "a".repeat(43), b: "b".repeat(43) }
  for (const [user, token] of Object.entries(tokens)) {
    fixture
      .prepare(
        "INSERT INTO login_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
      )
      .run(
        createHash("sha256").update(token).digest("hex"),
        user,
        Date.now() + 60_000,
      )
  }
  // Dispatch through the standalone server without opening a listening socket.
  const call = async (method, body, user = "a", url = "/api/cf-sync") => {
    const request = Object.assign(
      Readable.from(
        body === undefined ? [] : [Buffer.from(JSON.stringify(body))],
      ),
      {
        url,
        method,
        headers: { host: "localhost", cookie: `icpc_session=${tokens[user]}` },
      },
    )
    let json
    const response = {
      setHeader() {},
      writeHead(status) {
        this.statusCode = status
      },
      once() {},
      end(body) {
        json = JSON.parse(body.toString())
      },
    }
    await handleRequest(request, response)
    if (response.statusCode >= 400)
      throw Object.assign(new Error(json.error), {
        status: response.statusCode,
      })
    return json
  }
  const fixtureRating = (user) =>
    fixture.prepare("SELECT cf_rating FROM users WHERE id=?").get(user)
      .cf_rating

  const requests = []
  let failRating = false
  const upstream = t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(url.pathname)
    assert.ok(options.signal instanceof AbortSignal)
    if (url.pathname === "/api/user.status") {
      assert.equal(url.origin, "https://codeforces.com")
      assert.equal(url.search, "?handle=User_123&from=1&count=1500")
      return Response.json({
        status: "OK",
        result: failRating
          ? [accepted(43, "B", 1500, ["math"])]
          : [accepted(42, "A", 1200, ["greedy"])],
      })
    }
    assert.equal(
      url.href,
      "https://codeforces.com/api/user.info?handles=User_123",
    )
    if (failRating) return Response.json({ status: "FAILED" }, { status: 503 })
    return Response.json({ status: "OK", result: [{ rating: 1930 }] })
  })

  await assert.rejects(call("POST", { handle: "bad/handle" }), { status: 400 })
  await assert.rejects(call("PATCH", { autoSync: true }), { status: 409 })
  assert.equal(upstream.mock.callCount(), 0)
  const { cfSync, cfRating } = await call("POST", { handle: "User_123" })
  assert.deepEqual(requests.splice(0), ["/api/user.status", "/api/user.info"])
  assert.deepEqual(cfSync.solvedIds, ["42A"])
  assert.equal(cfSync.syncedRating, 1930)
  assert.equal(cfRating, 1930)
  assert.equal(fixtureRating("a"), 1930)
  assert.deepEqual(readCfSync("a"), cfSync)
  assert.equal(readCfSync("b"), null)

  await assert.rejects(call("PATCH", { cfRating: 1800 }, "a", "/api/profile"), {
    status: 409,
  })
  assert.equal(
    (await call("GET", undefined, "a", "/api/profile")).cfRating,
    1930,
  )

  const manual = await call(
    "POST",
    { handle: "User_123", autoSync: false, syncRating: false },
    "b",
  )
  assert.deepEqual(requests.splice(0), ["/api/user.status"])
  assert.equal(manual.cfRating, 1700)
  assert.equal(fixtureRating("b"), 1700)
  assert.equal(manual.cfSync.syncRating, false)

  const hour = 60 * 60 * 1000
  const nowMs = Date.parse(cfSync.lastAttemptedAt) + hour + 1000
  failRating = true
  await runDueCfSyncPass({ nowMs, delayMs: 0, fetcher: upstream })
  assert.deepEqual(requests.splice(0), ["/api/user.status", "/api/user.info"])
  const failed = readCfSync("a")
  assert.deepEqual(failed, {
    ...cfSync,
    lastAttemptedAt: new Date(nowMs).toISOString(),
    lastError: "Codeforces 未返回用户信息，请稍后重试。",
  })
  assert.deepEqual(readCfSync("b"), manual.cfSync)
  assert.equal(fixtureRating("a"), 1930)
  await runDueCfSyncPass({
    nowMs: nowMs + hour - 1,
    delayMs: 0,
    fetcher: upstream,
  })
  assert.deepEqual(requests, [])

  const prefs = await call("PATCH", { autoSync: true }, "b")
  assert.deepEqual(prefs.cfSync, { ...manual.cfSync, autoSync: true })
  await assert.rejects(call("PATCH", { syncRating: "false" }), { status: 400 })
  assert.deepEqual(requests, [])
  failRating = false
  await runDueCfSyncPass({ nowMs: nowMs + hour, delayMs: 0, fetcher: upstream })
  assert.deepEqual(requests.splice(0), [
    "/api/user.status",
    "/api/user.info",
    "/api/user.status",
  ])
  assert.equal(readCfSync("a").lastError, null)
  assert.equal(fixtureRating("b"), 1700)

  const override = await call("PATCH", { syncRating: false })
  assert.equal(override.cfSync.syncedRating, 1930)
  assert.equal(
    (await call("PATCH", { cfRating: 1800 }, "a", "/api/profile")).cfRating,
    1800,
  )
  assert.equal(fixtureRating("a"), 1800)
  assert.equal((await call("PATCH", { syncRating: true })).cfRating, 1930)

  const enabled = await call("PATCH", { syncRating: true }, "b")
  assert.equal(enabled.cfSync.syncRating, true)
  assert.equal(enabled.cfRating, 1700)
  assert.deepEqual(requests, [])

  assert.deepEqual(await call("DELETE", undefined, "b"), {
    cfSync: null,
    cfRating: 1700,
  })
  assert.equal(readCfSync("b"), null)
  assert.deepEqual(readCfSync("a").solvedIds, ["42A"])
  assert.equal(fixtureRating("b"), 1700)
})
