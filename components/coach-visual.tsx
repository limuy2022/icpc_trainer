"use client"
import { t as ui, useLocale } from "@/lib/locale"
import { useEffect, useMemo, useRef, useState } from "react"
import TracePlayer from "./trace-player"
import { parseTrace } from "@/lib/visual-trace"
import { Maximize2, Minimize2, RotateCcw } from "lucide-react"
import { MAX_VISUAL_LENGTH, visualDocument } from "@/lib/coach-visual"

export default function CoachVisual({ source }: { source: string }) {
  useLocale()
  const section = useRef<HTMLElement>(null)
  const [expanded, setExpanded] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)
  const [revision, setRevision] = useState(0)
  const [height, setHeight] = useState(300)
  const [failed, setFailed] = useState(false)
  const tooLarge = source.length > MAX_VISUAL_LENGTH
  const structured = source.trimStart().startsWith("{")
  const trace = useMemo(
    () => (structured && !tooLarge ? parseTrace(source) : null),
    [source, structured, tooLarge],
  )
  useEffect(() => {
    const sync = () =>
      setExpanded(document.fullscreenElement === section.current)
    document.addEventListener("fullscreenchange", sync)
    return () => document.removeEventListener("fullscreenchange", sync)
  }, [])
  // Keep the document stable on theme changes, so the current step is preserved.
  const html = useMemo(
    () => (structured || tooLarge ? "" : visualDocument(source, false)),
    [source, tooLarge, structured],
  )
  useEffect(() => {
    const theme = () =>
      frame.current?.contentWindow?.postMessage(
        {
          type: "icpc-visual-theme",
          dark: window.document.documentElement.dataset.theme === "dark",
        },
        "*",
      )
    const observer = new MutationObserver(theme)
    observer.observe(window.document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    })
    const receive = (event: MessageEvent) => {
      if (
        !frame.current?.contentWindow ||
        event.source !== frame.current.contentWindow
      )
        return
      if (
        event.data?.type === "icpc-visual-size" &&
        Number.isFinite(event.data.height)
      ) {
        setHeight(Math.max(160, Math.min(1400, event.data.height)))
        theme()
      }
      if (event.data?.type === "icpc-visual-error") setFailed(true)
    }
    window.addEventListener("message", receive)
    return () => {
      observer.disconnect()
      window.removeEventListener("message", receive)
    }
  }, [])
  return (
    <section
      ref={section}
      className="coach-visual"
      aria-label={ui("交互式算法图示")}
    >
      <div className="coach-visual-toolbar">
        <span>{ui("交互图示 · 可逐步探索")}</span>
        <div className="visual-actions">
          <button
            type="button"
            onClick={() => {
              setFailed(false)
              setRevision((n) => n + 1)
            }}
          >
            <RotateCcw size={14} />
            {ui("重新演示")}
          </button>
          {typeof document !== "undefined" && document.fullscreenEnabled && (
            <button
              type="button"
              aria-label={expanded ? ui("退出全屏") : ui("全屏")}
              onClick={() =>
                expanded
                  ? document.exitFullscreen()
                  : section.current?.requestFullscreen()
              }
            >
              {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          )}
        </div>
      </div>
      {tooLarge ? (
        <p role="alert">{ui("图示内容过大，请让 AI 用更小的例子重新画图。")}</p>
      ) : trace ? (
        <TracePlayer key={revision} trace={trace} />
      ) : structured ? (
        <p role="alert">
          {ui("图示数据不完整或下标越界，请让 AI 检查步骤后重新生成。")}
        </p>
      ) : (
        <iframe
          key={revision}
          ref={frame}
          title={ui("AI 交互式算法讲解")}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          srcDoc={html}
          style={{ height }}
          onLoad={() =>
            frame.current?.contentWindow?.postMessage(
              {
                type: "icpc-visual-theme",
                dark: window.document.documentElement.dataset.theme === "dark",
              },
              "*",
            )
          }
        />
      )}
      {failed && (
        <p role="alert">
          {ui("图示运行出错，可重新演示，或请 AI 修正图示。文字讲解仍可阅读。")}
        </p>
      )}
      <details>
        <summary>{ui("查看图示源码")}</summary>
        <pre>
          <code>{source}</code>
        </pre>
      </details>
    </section>
  )
}
