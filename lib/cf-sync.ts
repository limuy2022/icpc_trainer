export type CfTagStat = {
  solved: number
  avgRating: number | null
  maxRating: number | null
}

export type CfSyncData = {
  handle: string
  syncedAt: string
  solvedIds: string[]
  tagStats: Record<string, CfTagStat>
  autoSync?: boolean
  syncRating?: boolean
  syncedRating?: number | null
  lastAttemptedAt?: string
  lastError?: string | null
  totalSolved: number
}

export function isValidCfHandle(handle: string): boolean {
  return /^[A-Za-z0-9_.-]{1,32}$/.test(handle)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

export function parseCfUserRating(payload: unknown): number | null {
  if (
    !isRecord(payload) ||
    payload.status !== "OK" ||
    !Array.isArray(payload.result)
  )
    return null
  const user: unknown = payload.result[0]
  const rating = isRecord(user) ? user.rating : null
  return typeof rating === "number" &&
    Number.isSafeInteger(rating) &&
    rating > 0
    ? rating
    : null
}

export function isCfSyncDue(
  cfSync: CfSyncData | null,
  nowMs: number,
  intervalMs = 60 * 60 * 1000,
): boolean {
  if (!cfSync?.handle || cfSync.autoSync === false) return false
  return (
    nowMs - Date.parse(cfSync.lastAttemptedAt ?? cfSync.syncedAt) >= intervalMs
  )
}

export function summarizeCfSubmissions(
  handle: string,
  submissions: unknown[],
  syncedAt = new Date().toISOString(),
): CfSyncData {
  const solvedIds = new Set<string>()
  const stats = new Map<
    string,
    { solved: number; rated: number; sum: number; maxRating: number | null }
  >()
  for (const submission of submissions) {
    if (!isRecord(submission) || submission.verdict !== "OK") continue
    const problem = submission.problem
    if (!isRecord(problem)) continue
    const { contestId, index, rating, tags } = problem
    if (
      typeof contestId !== "number" ||
      !Number.isSafeInteger(contestId) ||
      contestId <= 0 ||
      typeof index !== "string" ||
      !/^[A-Za-z][A-Za-z0-9]*$/.test(index)
    )
      continue
    const id = `${contestId}${index}`
    if (solvedIds.has(id)) continue
    solvedIds.add(id)

    if (!Array.isArray(tags)) continue
    for (const tag of new Set(tags)) {
      if (typeof tag !== "string" || !tag) continue
      const stat = stats.get(tag) ?? {
        solved: 0,
        rated: 0,
        sum: 0,
        maxRating: null,
      }
      stat.solved++
      if (typeof rating === "number" && Number.isFinite(rating) && rating > 0) {
        stat.rated++
        stat.sum += rating
        stat.maxRating = Math.max(stat.maxRating ?? rating, rating)
      }
      stats.set(tag, stat)
    }
  }

  return {
    handle,
    syncedAt,
    solvedIds: [...solvedIds].slice(0, 5000),
    totalSolved: solvedIds.size,
    tagStats: Object.fromEntries(
      [...stats].map(([tag, { solved, rated, sum, maxRating }]) => [
        tag,
        {
          solved,
          avgRating: rated ? Math.round(sum / rated) : null,
          maxRating,
        },
      ]),
    ),
  }
}
