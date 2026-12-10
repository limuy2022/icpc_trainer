"use client"

import { useEffect, type CSSProperties } from "react"
import { Star } from "lucide-react"
import { IcpcBalloon } from "@/components/icpc-balloon"
import { t as ui, useLocale } from "@/lib/locale"
import type { Problem } from "@/lib/types"

export type Celebration = {
  sessionId: string
  problem: Pick<Problem, "id" | "rating">
  outcome: "independent" | "assisted"
}

const duration = 3200
const colors = ["#6292ca", "#cb787a", "#65a68c", "#aa83bd", "#d9865b", "#70a6b5"]

export function AcCelebration({
  celebration,
  onDone,
}: {
  celebration: Celebration
  onDone: () => void
}) {
  useLocale()
  useEffect(() => {
    const timeout = window.setTimeout(onDone, duration)
    return () => window.clearTimeout(timeout)
  }, [celebration, onDone])

  const { outcome, problem } = celebration
  const independent = outcome === "independent"

  return (
    <div
      className="ac-celebration"
      data-outcome={outcome}
      style={{ "--ac-duration": `${duration}ms` } as CSSProperties}
    >
      <div className="ac-balloons" aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => (
          <span
            className="ac-balloon"
            key={index}
            style={{
              left: `${5 + index * 8.2}%`,
              color: independent && index % 4 === 1 ? "#d8aa49" : colors[(index * 5) % colors.length],
              animationDelay: `${((index * 7) % 12) * 55}ms`,
              "--balloon-size": `${28 + ((index * 11) % 26)}px`,
              "--balloon-sway": `${index % 2 ? -22 : 22}px`,
            } as CSSProperties}
          >
            <IcpcBalloon />
          </span>
        ))}
        {Array.from({ length: 16 }, (_, index) => (
          <span
            className="ac-sparkle"
            key={index}
            style={{
              left: `${7 + ((index * 29) % 87)}%`,
              top: `${18 + ((index * 17) % 67)}%`,
              backgroundColor: colors[index % colors.length],
              animationDelay: `${180 + index * 75}ms`,
            }}
          />
        ))}
      </div>
      <div className="ac-badge" role="status">
        <span className="ac-badge-icon" aria-hidden="true">
          {independent ? <Star size={22} fill="currentColor" /> : <IcpcBalloon />}
        </span>
        <span>
          <strong>{ui(independent ? "独立 AC！气球 +1" : "解出成功！气球 +1")}</strong>
          <small>{problem.id} · {ui("难度 {0}", [problem.rating])}</small>
        </span>
      </div>
    </div>
  )
}
