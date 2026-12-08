"use client"

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react"
import { ExternalLink, Minus, Plus, RotateCcw, X } from "lucide-react"
import { lessonWikiUrl } from "@/lib/lessons"
import { t as ui, useLocale } from "@/lib/locale"
import { api } from "@/lib/api-client"
import type { WikiArticleResponse } from "@/lib/api-types"
import { parseWorkspaceHash } from "@/lib/workspace-route"
import {
  saveWikiReadingPosition,
  wikiReadingPosition,
} from "@/lib/wiki-reading-position"

export default function LessonWiki({
  topic,
  children,
  onQuote,
}: {
  topic: { id: string; name: string; path: string }
  children: ReactNode
  onQuote: (quote: string) => void
}) {
  useLocale()
  const [showWiki, setShowWiki] = useState(true)
  const [article, setArticle] = useState<
    { html: string } | { failed: true } | null
  >(null)
  const [attempt, setAttempt] = useState(0)
  const [lightbox, setLightbox] = useState<{
    src: string
    alt: string
  } | null>(null)
  const [lightboxZoom, setLightboxZoom] = useState(1)
  const scrollRef = useRef<HTMLDivElement>(null)
  const articleRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!lightbox) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setLightbox(null)
      } else if (event.key === "+" || event.key === "=") {
        setLightboxZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))
      } else if (event.key === "-") {
        setLightboxZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))
      } else if (event.key === "0") {
        setLightboxZoom(1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [lightbox])
  useEffect(() => {
    if (!showWiki || !article || !("html" in article)) return

    let frame: number
    function restorePosition() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const scroll = scrollRef.current
        const hash = window.location.hash
        const route = parseWorkspaceHash(hash, false)
        if (
          !scroll ||
          route.view !== "lesson" ||
          route.current !== "lesson-" + topic.id
        )
          return

        const saved = wikiReadingPosition(window.history, hash)
        if (saved !== undefined) {
          scroll.scrollTop = saved
          return
        }

        const anchors =
          articleRef.current?.querySelectorAll<HTMLElement>(
            "[data-wiki-anchor]",
          )
        const target =
          anchors &&
          Array.from(anchors).find(
            (element) => element.dataset.wikiAnchor === route.section,
          )
        if (target) target.scrollIntoView({ block: "start" })
        else scroll.scrollTop = 0
      })
    }

    restorePosition()
    window.addEventListener("hashchange", restorePosition)
    window.addEventListener("popstate", restorePosition)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("hashchange", restorePosition)
      window.removeEventListener("popstate", restorePosition)
    }
  }, [showWiki, article, topic.id])

  function handleArticleClick(event: MouseEvent<HTMLElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return
    const img =
      event.target instanceof Element ? event.target.closest("img") : null
    if (img instanceof HTMLImageElement) {
      const src = img.currentSrc || img.getAttribute("src")
      if (src) {
        event.preventDefault()
        setLightbox({ src, alt: img.getAttribute("alt") || "" })
        setLightboxZoom(1)
        return
      }
    }
    const link =
      event.target instanceof Element && event.target.closest("a[href]")
    const scroll = scrollRef.current
    if (!link || !scroll || link.hasAttribute("target")) return
    const href = link.getAttribute("href")
    const hash = window.location.hash
    if (!href?.startsWith("#/lesson/") || href === hash) return
    saveWikiReadingPosition(window.history, hash, scroll.scrollTop)
  }

  const markup = useMemo(
    () => (article && "html" in article ? { __html: article.html } : undefined),
    [article],
  )
  const selectionRef = useRef<Range | null>(null)
  const [hasSelection, setHasSelection] = useState(false)
  useEffect(() => {
    function trackSelection() {
      const selection = window.getSelection()
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null
      selectionRef.current =
        range &&
        !range.collapsed &&
        articleRef.current?.contains(range.commonAncestorContainer)
          ? range.cloneRange()
          : null
      setHasSelection(Boolean(selectionRef.current))
    }
    document.addEventListener("selectionchange", trackSelection)
    trackSelection()
    return () => document.removeEventListener("selectionchange", trackSelection)
  }, [showWiki, article])

  function quoteSelection() {
    const range = selectionRef.current
    if (!range || !articleRef.current?.contains(range.commonAncestorContainer))
      return
    const excerpt = range.cloneContents()
    for (const formula of excerpt.querySelectorAll(".katex")) {
      const latex = formula.querySelector(
        'annotation[encoding="application/x-tex"]',
      )?.textContent
      if (latex) formula.replaceWith(document.createTextNode("$" + latex + "$"))
    }
    for (const block of excerpt.querySelectorAll(
      "h2,h3,h4,h5,h6,p,li,pre,tr,summary,br",
    )) {
      block.after("\n")
    }
    const text = excerpt.textContent?.trim()
    if (!text) return
    const limited =
      text.length > 3500 ? text.slice(0, 3500).trimEnd() + "…" : text
    const source = lessonWikiUrl(topic.path)
    const quote = limited
      .split("\n")
      .map((line) => "> " + line)
      .join("\n")
    onQuote("OI Wiki · " + topic.name + " · <" + source + ">\n\n" + quote)
    window.getSelection()?.removeAllRanges()
  }
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const data = await api<WikiArticleResponse>(
          "/api/wiki-article?" + new URLSearchParams({ topic: topic.id }),
          { signal: controller.signal },
        )
        if (typeof data.html !== "string") throw Error()
        // Load KaTeX styles before measuring the article's scroll position.
        await import("katex/dist/katex.min.css").catch(() => undefined)
        if (!controller.signal.aborted) setArticle({ html: data.html })
      } catch {
        if (!controller.signal.aborted) setArticle({ failed: true })
      }
    }
    void load()
    return () => controller.abort()
  }, [topic.id, attempt])

  return (
    <section id="problem-reader" className="statement-panel lesson-reader">
      <div
        className="panel-heading lesson-reader-toolbar"
        role="group"
        aria-label={ui("专题内容")}
      >
        <button
          type="button"
          className="secondary"
          aria-pressed={showWiki}
          onClick={() => setShowWiki(true)}
        >
          {ui("OI Wiki 原文")}
        </button>
        <button
          type="button"
          className="secondary"
          aria-pressed={!showWiki}
          onClick={() => setShowWiki(false)}
        >
          {ui("学习阶段")}
        </button>
        {showWiki && article && "html" in article && (
          <button
            type="button"
            className="secondary lesson-quote-button"
            disabled={!hasSelection}
            onPointerDown={(event) => event.preventDefault()}
            onClick={quoteSelection}
          >
            {ui("引用并提问")}
          </button>
        )}
      </div>
      {showWiki ? (
        <div
          ref={scrollRef}
          className="lesson-wiki-scroll"
          tabIndex={0}
          role="region"
          aria-label={ui("OI Wiki 原文")}
        >
          <header className="lesson-wiki-header">
            <h2>{ui(topic.name)}</h2>
            <a
              href={lessonWikiUrl(topic.path)}
              target="_blank"
              rel="noreferrer"
            >
              {ui("在 OI Wiki 打开")} <ExternalLink size={14} />
            </a>
          </header>
          {article === null ? (
            <p role="status">{ui("正在读取 OI Wiki 原文…")}</p>
          ) : "failed" in article ? (
            <div role="status">
              <p>{ui("暂时无法读取 OI Wiki 原文")}</p>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setArticle(null)
                  setAttempt((value) => value + 1)
                }}
              >
                {ui("重试")}
              </button>
            </div>
          ) : (
            <article
              ref={articleRef}
              onClick={handleArticleClick}
              className="lesson-wiki-body message-text"
              dangerouslySetInnerHTML={markup}
            />
          )}
        </div>
      ) : (
        children
      )}
      {lightbox && (
        <div
          className="wiki-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.alt || ui("放大查看图片")}
          onClick={() => setLightbox(null)}
        >
          <div
            className="wiki-lightbox-toolbar"
            onClick={(event) => event.stopPropagation()}
          >
            <span className="wiki-lightbox-caption">
              {lightbox.alt || ui("点击图片或使用按钮缩放，按 Esc 关闭")}
            </span>
            <div className="wiki-lightbox-controls">
              <button
                type="button"
                aria-label={ui("缩小图片")}
                onClick={() =>
                  setLightboxZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))
                }
              >
                <Minus size={15} />
              </button>
              <button
                type="button"
                className="wiki-lightbox-percent"
                aria-label={ui("重置缩放")}
                onClick={() => setLightboxZoom(1)}
              >
                {Math.round(lightboxZoom * 100)}%
              </button>
              <button
                type="button"
                aria-label={ui("放大图片")}
                onClick={() =>
                  setLightboxZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))
                }
              >
                <Plus size={15} />
              </button>
              <button
                type="button"
                aria-label={ui("重置缩放")}
                onClick={() => setLightboxZoom(1)}
              >
                <RotateCcw size={14} />
              </button>
              <button
                type="button"
                aria-label={ui("关闭大图预览")}
                onClick={() => setLightbox(null)}
              >
                <X size={16} />
              </button>
            </div>
          </div>
          <div
            className="wiki-lightbox-stage"
            onClick={(event) => {
              if (event.target === event.currentTarget) setLightbox(null)
            }}
          >
            <div
              className="wiki-lightbox-frame"
              onClick={(event) => event.stopPropagation()}
            >
              <img
                src={lightbox.src}
                alt={lightbox.alt}
                style={{ transform: `scale(${lightboxZoom})` }}
                onClick={() =>
                  setLightboxZoom((z) => (z >= 1.5 ? 1 : 1.75))
                }
              />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
