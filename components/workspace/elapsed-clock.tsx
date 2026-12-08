"use client"
import { useEffect, useState } from "react"
import { fmt } from "@/lib/training-labels"
import { t as ui } from "@/lib/locale"
import { Pause, Play } from "lucide-react"

type ClockProps = {
  elapsedBase: number
  startedAt: number | null
}

// Keep the once-per-second update out of the workspace tree.
function useElapsedSeconds({ elapsedBase, startedAt }: ClockProps) {
  const [now, setNow] = useState(() => (startedAt != null ? Date.now() : 0))
  useEffect(() => {
    if (startedAt == null) return
    const initial = setTimeout(() => setNow(Date.now()), 0)
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      clearTimeout(initial)
      clearInterval(timer)
    }
  }, [startedAt])
  return (
    elapsedBase +
    (startedAt != null ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0)
  )
}

export default function ElapsedClock(props: ClockProps) {
  return <span>{fmt(useElapsedSeconds(props))}</span>
}

export function ThinkingTimer({
  elapsedBase,
  startedAt,
  onToggle,
  onHint,
  busy,
}: ClockProps & {
  onToggle: () => void
  onHint: () => void
  busy: boolean
}) {
  const elapsed = useElapsedSeconds({ elapsedBase, startedAt })
  const [target, setTarget] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const seconds = target ? Math.max(0, target * 60 - elapsed) : elapsed
  return (
    <div className="thinking-timer">
      <div className="thinking-timer-controls">
        <button
          type="button"
          className="timer"
          aria-label={startedAt == null ? ui("继续计时") : ui("暂停计时")}
          onClick={onToggle}
        >
          {startedAt == null ? <Play size={15} /> : <Pause size={15} />}
          <span>{fmt(seconds)}</span>
        </button>
        <select
          aria-label={ui("思考时间目标")}
          value={target}
          onChange={(event) => {
            setTarget(Number(event.target.value))
            setDismissed(false)
          }}
        >
          <option value={0}>{ui("不限时")}</option>
          <option value={25}>{ui("25 分钟")}</option>
          <option value={45}>{ui("45 分钟")}</option>
        </select>
      </div>
      {target > 0 && seconds === 0 && !dismissed && (
        <div className="thinking-timer-reminder">
          <span role="status">
            {ui("已到设定思考时间，是否需要 1 级思路提示？")}
          </span>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onHint}
          >
            {ui("{0} 级提示", [1])}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => setDismissed(true)}
          >
            {ui("关闭")}
          </button>
        </div>
      )}
    </div>
  )
}

/** Full "checking… waited Ns" line; ticks once per second in this leaf. */
export function ThinkingWait({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <>
      {ui("正在检验思路… 已等待 {0} 秒", [
        Math.max(0, Math.floor((now - startedAt) / 1000)),
      ])}
    </>
  )
}
