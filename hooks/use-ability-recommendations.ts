import { useEffect, useState } from "react"
import { api } from "@/lib/api-client"
import type { Session } from "@/lib/types"
import type { RecommendationsResponse } from "@/lib/api-types"

export function useAbilityRecommendations({
  enabled,
  cfRating,
  sessions,
  save,
}: {
  enabled: boolean
  cfRating: number | null
  sessions: Session[]
  save: () => Promise<void>
}) {
  const [data, setData] = useState<RecommendationsResponse | null>(null)
  const [request, setRequest] = useState(0)
  const [result, setResult] = useState<{
    request: number
    cfRating: number | null
    sessions: Session[]
    error: boolean
  } | null>(null)

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    async function load() {
      try {
        await save()
        if (controller.signal.aborted) return
        const payload = await api<RecommendationsResponse>(
          "/api/recommendations",
          { signal: controller.signal },
        )
        if (controller.signal.aborted) return
        setData(payload)
        setResult({ request, cfRating, sessions, error: false })
      } catch {
        if (!controller.signal.aborted)
          setResult({ request, cfRating, sessions, error: true })
      }
    }
    void load()
    return () => controller.abort()
  }, [enabled, cfRating, request, save, sessions])

  const current =
    result?.request === request &&
    result.cfRating === cfRating &&
    result.sessions === sessions
  return {
    data,
    busy: !enabled || !current,
    error: current && result.error,
    refresh: () => setRequest((previous) => previous + 1),
  }
}
