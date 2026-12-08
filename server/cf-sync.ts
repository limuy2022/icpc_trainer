import { setTimeout as sleep } from "node:timers/promises"
import {
  isCfSyncDue,
  isValidCfHandle,
  parseCfUserRating,
  summarizeCfSubmissions,
  type CfSyncData,
} from "../lib/cf-sync"
import { CODEFORCES_ORIGIN, FETCH_TIMEOUT_MS } from "../lib/constants"
import { db } from "./database"
import { fail, HttpError } from "./security"

type SyncRow = { cf_sync: string | null; cf_rating: number | null }
type Preferences = Pick<CfSyncData, "autoSync" | "syncRating">
type CfRequest = (
  endpoint: string,
  params: Record<string, string>,
) => ReturnType<typeof fetchCf>

function readRow(userId: string) {
  return db
    .prepare("SELECT cf_sync, cf_rating FROM users WHERE id=?")
    .get(userId) as SyncRow | undefined
}

function parseSync(raw: string | null | undefined): CfSyncData | null {
  return raw ? JSON.parse(raw) : null
}

export function readCfSync(userId: string): CfSyncData | null {
  return parseSync(readRow(userId)?.cf_sync)
}

function syncResponse(userId: string) {
  const row = readRow(userId)
  return Response.json({
    cfSync: parseSync(row?.cf_sync),
    cfRating: row?.cf_rating ?? null,
  })
}

async function fetchCf(
  endpoint: string,
  params: Record<string, string>,
  fetcher: typeof fetch,
  requestSignal?: AbortSignal,
): Promise<{ status: "OK"; result: unknown[] }> {
  const url = new URL("/api/" + endpoint, CODEFORCES_ORIGIN)
  url.search = new URLSearchParams(params).toString()
  const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS)
  const signal = requestSignal
    ? AbortSignal.any([timeout, requestSignal])
    : timeout
  let data: { status?: string; result?: unknown } | null
  try {
    const response = await fetcher(url, { signal })
    data = response.ok ? await response.json() : null
  } catch {
    if (timeout.aborted) fail(504, "Codeforces 响应超时，请稍后重试。")
    fail(502, "暂时无法连接 Codeforces，请稍后重试。")
  }
  if (
    data?.status !== "OK" ||
    !Array.isArray(data.result) ||
    (endpoint === "user.info" &&
      (!data.result[0] || typeof data.result[0] !== "object"))
  )
    fail(
      502,
      endpoint === "user.status"
        ? "Codeforces 未返回提交记录，请检查用户名后重试。"
        : "Codeforces 未返回用户信息，请稍后重试。",
    )
  return { status: "OK", result: data.result }
}

async function fetchSnapshot(
  handle: string,
  preferences: Preferences,
  lastAttemptedAt: string,
  request: CfRequest,
): Promise<CfSyncData> {
  const submissions = await request("user.status", {
    handle,
    from: "1",
    count: "1500",
  })
  const syncedRating =
    preferences.syncRating === false
      ? undefined
      : parseCfUserRating(await request("user.info", { handles: handle }))
  return {
    ...summarizeCfSubmissions(handle, submissions.result),
    ...preferences,
    syncedRating,
    lastAttemptedAt,
    lastError: null,
  }
}

function writeSnapshot(
  userId: string,
  expected: string | null,
  snapshot: CfSyncData,
  updateRating = snapshot.syncRating !== false,
) {
  return db
    .prepare(
      "UPDATE users SET cf_sync=?, cf_rating=CASE WHEN ? THEN ? ELSE cf_rating END WHERE id=? AND cf_sync IS ?",
    )
    .run(
      JSON.stringify(snapshot),
      Number(updateRating),
      snapshot.syncedRating ?? null,
      userId,
      expected,
    )
}

export async function syncCodeforces(request: Request, userId: string) {
  if (request.method === "DELETE") {
    db.prepare("UPDATE users SET cf_sync=NULL WHERE id=?").run(userId)
    return syncResponse(userId)
  }
  if (request.method !== "POST" && request.method !== "PATCH")
    fail(405, "不支持的操作")

  const body = (await request.json().catch(() => null)) as {
    handle?: unknown
    autoSync?: unknown
    syncRating?: unknown
  } | null
  if (!body || typeof body !== "object" || Array.isArray(body))
    fail(400, "无效的 Codeforces 同步设置。")
  const { handle, autoSync, syncRating } = body
  if (
    (autoSync !== undefined && typeof autoSync !== "boolean") ||
    (syncRating !== undefined && typeof syncRating !== "boolean")
  )
    fail(400, "无效的 Codeforces 同步设置。")

  const raw = readRow(userId)?.cf_sync ?? null
  const previous = parseSync(raw)
  const preferences = {
    autoSync: autoSync ?? previous?.autoSync ?? true,
    syncRating: syncRating ?? previous?.syncRating ?? true,
  }
  if (request.method === "PATCH") {
    if (!previous) fail(409, "请先绑定 Codeforces 账号。")
    writeSnapshot(
      userId,
      raw,
      { ...previous, ...preferences },
      previous.syncRating === false &&
        syncRating === true &&
        previous.syncedRating !== undefined,
    )
    return syncResponse(userId)
  }

  if (typeof handle !== "string" || !isValidCfHandle(handle))
    fail(
      400,
      "请输入有效的 Codeforces 用户名（1–32 个字母、数字、下划线、点或连字符）。",
    )
  const snapshot = await fetchSnapshot(
    handle,
    preferences,
    new Date().toISOString(),
    (endpoint, params) => fetchCf(endpoint, params, fetch, request.signal),
  )
  if (
    preferences.syncRating === false &&
    previous?.handle.toLowerCase() === handle.toLowerCase()
  )
    snapshot.syncedRating = previous.syncedRating
  if (!writeSnapshot(userId, raw, snapshot).changes)
    fail(409, "Codeforces 同步设置已变更，请重试。")
  return syncResponse(userId)
}

let passRunning = false

export async function runDueCfSyncPass({
  nowMs,
  delayMs = 2500,
  fetcher = fetch,
}: { nowMs?: number; delayMs?: number; fetcher?: typeof fetch } = {}) {
  if (passRunning) return
  passRunning = true
  try {
    const rows = db
      .prepare("SELECT id, cf_sync FROM users WHERE cf_sync IS NOT NULL")
      .all() as { id: string; cf_sync: string }[]
    const dueAt = nowMs ?? Date.now()
    let nextRequestAt = 0
    const pacedRequest: CfRequest = async (endpoint, params) => {
      const delay = nextRequestAt - Date.now()
      if (delay > 0) await sleep(delay)
      try {
        return await fetchCf(endpoint, params, fetcher)
      } finally {
        nextRequestAt = Date.now() + delayMs
      }
    }
    for (const { id, cf_sync: raw } of rows) {
      const previous = parseSync(raw)
      if (
        !previous ||
        !isCfSyncDue(previous, dueAt) ||
        readRow(id)?.cf_sync !== raw
      )
        continue
      const lastAttemptedAt = new Date(nowMs ?? Date.now()).toISOString()
      let snapshot: CfSyncData
      try {
        snapshot = await fetchSnapshot(
          previous.handle,
          {
            autoSync: previous.autoSync ?? true,
            syncRating: previous.syncRating ?? true,
          },
          lastAttemptedAt,
          pacedRequest,
        )
      } catch (error) {
        const lastError =
          error instanceof HttpError
            ? error.message
            : "暂时无法连接 Codeforces，请稍后重试。"
        db.prepare(
          "UPDATE users SET cf_sync=? WHERE id=? AND cf_sync IS ?",
        ).run(
          JSON.stringify({ ...previous, lastAttemptedAt, lastError }),
          id,
          raw,
        )
        continue
      }
      if (snapshot.syncRating === false)
        snapshot.syncedRating = previous.syncedRating
      writeSnapshot(id, raw, snapshot)
    }
  } finally {
    passRunning = false
  }
}

export function startCfSyncScheduler() {
  if (
    process.env.NODE_ENV === "test" ||
    process.env.ICPC_DISABLE_BG_SYNC === "1"
  )
    return
  return setInterval(
    () => {
      void runDueCfSyncPass().catch((error) =>
        console.error("Codeforces sync pass failed:", error),
      )
    },
    15 * 60 * 1000,
  ).unref()
}
