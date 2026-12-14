import { useEffect, useId, useRef, useState } from "react"
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react"
import type { VisualTrace } from "@/lib/visual-trace"
import { t as ui, useLocale } from "@/lib/locale"

export default function TracePlayer({ trace }: { trace: VisualTrace }) {
  useLocale()
  const arrow = useId()
  const [pos, setPos] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1)
  const { steps, columns, edges, base } = trace
  const last = steps.length - 1
  const step = steps[pos]
  const prev = steps[pos - 1]
  const values = step.values ?? trace.values
  const before = prev?.values ?? trace.values
  const n = values.length
  const stage = useRef<HTMLDivElement>(null)
  const showLabels =
    !edges && steps.some((s) => Object.keys(s.labels).length > 0)
  // Only scroll the diagram, never the surrounding conversation.
  useEffect(() => {
    const viewport = stage.current
    const current = viewport?.querySelector('[data-state="active"]')
    if (!viewport || !current) return
    const box = viewport.getBoundingClientRect()
    const cell = current.getBoundingClientRect()
    if (cell.left < box.left || cell.right > box.right)
      viewport.scrollLeft += cell.left - box.left - (box.width - cell.width) / 2
  }, [pos])
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      setPos(pos + 1)
      if (pos + 1 === last) setPlaying(false)
    }, 2400 / rate)
    return () => clearTimeout(timer)
  }, [playing, pos, rate, last])
  function seek(i: number) {
    setPlaying(false)
    setPos(i)
  }
  const radius = Math.max(76, n * 12)
  const size = radius * 2 + 92
  const points = values.map((_, i) => {
    const angle = (2 * Math.PI * i) / n
    return {
      x: size / 2 + (n === 1 ? 0 : radius * Math.sin(angle)),
      y: size / 2 - (n === 1 ? 0 : radius * Math.cos(angle)),
    }
  })
  const state = (i: number) =>
    step.active.includes(i)
      ? "active"
      : step.marked.includes(i)
        ? "marked"
        : "idle"
  return (
    <div className="trace">
      <div className="trace-heading">
        <b>{trace.title}</b>
        <span>
          {pos + 1} / {steps.length}
        </span>
      </div>
      <div className="trace-stage" ref={stage}>
        <div
          className="trace-board"
          style={
            edges
              ? { width: size, height: size }
              : {
                  gridTemplateColumns: `repeat(${columns ?? n},minmax(44px,1fr))`,
                }
          }
        >
          {edges && (
            <svg width={size} height={size} aria-hidden="true">
              <defs>
                <marker
                  id={arrow}
                  markerWidth="7"
                  markerHeight="7"
                  refX="6"
                  refY="3"
                  orient="auto"
                  markerUnits="userSpaceOnUse"
                >
                  <path d="M0 0L6 3L0 6Z" fill="var(--green)" />
                </marker>
              </defs>
              {edges.map(([a, b], i) => {
                const from = points[a],
                  to = points[b]
                const dx = to.x - from.x,
                  dy = to.y - from.y
                const k = 24 / Math.hypot(dx, dy)
                return (
                  <line
                    key={i}
                    x1={from.x + dx * k}
                    y1={from.y + dy * k}
                    x2={to.x - dx * k}
                    y2={to.y - dy * k}
                    stroke="var(--green)"
                    strokeWidth={step.links.includes(i) ? 4 : 1.6}
                    opacity={step.links.includes(i) ? 1 : 0.52}
                    markerEnd={trace.directed ? `url(#${arrow})` : undefined}
                  />
                )
              })}
            </svg>
          )}
          {values.map((v, i) => {
            const next = steps.findIndex(
              (s, j) => j > pos && s.active.includes(i),
            )
            const target =
              next < 0 ? steps.findIndex((s) => s.active.includes(i)) : next
            const label = step.labels[i]
            const idx = columns
              ? `${Math.floor(i / columns) + base},${(i % columns) + base}`
              : i + base
            const jump = target >= 0 && target !== pos
            const changed = prev && before[i] !== v
            return (
              <button
                type="button"
                className="trace-cell"
                key={i}
                data-state={state(i)}
                aria-current={state(i) === "active" ? "step" : undefined}
                style={
                  edges
                    ? {
                        position: "absolute",
                        left: points[i].x - 22,
                        top: points[i].y - 22,
                      }
                    : undefined
                }
                disabled={!jump}
                title={jump ? ui("跳到第 {0} 步", [target + 1]) : undefined}
                onClick={() => seek(target)}
              >
                {(label || showLabels) && <small>{label}</small>}
                <span>{v}</span>
                {!edges && <small>{idx}</small>}
                {changed && (
                  <small className="trace-old">
                    {before[i]} → {v}
                  </small>
                )}
              </button>
            )
          })}
        </div>
      </div>
      <div className="trace-key">
        <span data-state="active">{ui("当前")}</span>
        {steps.some((s) => s.marked.length > 0) && (
          <span data-state="marked">{ui("已处理")}</span>
        )}
        {steps.some((s, j) => s.active.length && j !== pos) &&
          ui("点选元素跳到相关步骤")}
      </div>
      <div className="trace-status" aria-live="polite">
        {Object.keys(step.vars).length > 0 && (
          <div className="trace-vars">
            {Object.entries(step.vars).map(([name, val]) => {
              const old =
                prev && Object.hasOwn(prev.vars, name)
                  ? prev.vars[name]
                  : undefined
              return (
                <span key={name}>
                  {name} ={" "}
                  {old !== undefined && old !== val && <em>{old} → </em>}
                  <b>{val}</b>
                </span>
              )
            })}
          </div>
        )}
        {step.note}
      </div>
      {last > 0 && (
        <div className="trace-controls">
          <input
            aria-label={ui("演示进度")}
            type="range"
            min={1}
            max={last + 1}
            value={pos + 1}
            onChange={(e) => seek(+e.target.value - 1)}
          />
          <button
            type="button"
            disabled={!pos}
            onClick={() => seek(pos - 1)}
            aria-label={ui("上一步")}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="trace-play"
            onClick={() => {
              if (pos === last) setPos(0)
              setPlaying(!playing)
            }}
          >
            {playing ? (
              <Pause size={15} />
            ) : pos === last ? (
              <RotateCcw size={15} />
            ) : (
              <Play size={15} />
            )}
            {playing ? ui("暂停") : pos === last ? ui("重播") : ui("播放")}
          </button>
          <button
            type="button"
            disabled={pos === last}
            onClick={() => seek(pos + 1)}
            aria-label={ui("下一步")}
          >
            <ChevronRight size={18} />
          </button>
          <select
            aria-label={ui("播放速度")}
            value={rate}
            onChange={(e) => setRate(+e.target.value)}
          >
            {[0.5, 1, 1.5, 2].map((x) => (
              <option key={x} value={x}>
                {x}×
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  )
}
