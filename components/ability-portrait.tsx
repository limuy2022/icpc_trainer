"use client"
import { useState } from "react"
import { sortAbilityTopics } from "@/lib/workspace-filters"
import { RefreshCw } from "lucide-react"
import { t as ui, useLocale } from "@/lib/locale"
import type {
  AbilityProfile,
  ConsolidationTrigger,
} from "@/lib/ability-profile"
import type { RecommendationsResponse } from "@/lib/api-types"
import type { Problem } from "@/lib/types"
import DifficultyBadge from "./difficulty-badge"

export type AbilityActions = {
  onOpenLesson: (topicId: string) => void
  onPracticeTag: (tag: string, range: [number, number]) => void
}

export type AbilityRequest = {
  data: RecommendationsResponse | null
  busy: boolean
  error: boolean
  refresh: () => void
}

const statusLabels = {
  unexplored: "未探索",
  weak: "薄弱",
  developing: "提升中",
  proficient: "熟练",
  stale: "需要巩固",
}
const confidenceLabels = {
  low: "低置信度",
  medium: "中置信度",
  high: "高置信度",
}
const sourceLabels = {
  training: "训练记录",
  "cf-rating": "CF 等级分",
  "learner-memory": "学习记忆",
  lessons: "专题学习",
  xcpc: "XCPC 档案",
}
const intentLabels = {
  weakness: "短板突破",
  consolidation: "脱拐巩固",
  stretch: "能力跃迁",
  "lesson-transfer": "专题迁移",
}
const triggerLabels: Record<ConsolidationTrigger, string> = {
  "review-pending": "待复盘巩固",
  "hint-dependent": "减少提示依赖",
  stale: "遗忘提醒",
}

function AbilityRefresh({ busy, refresh }: AbilityRequest) {
  return (
    <button className="secondary" onClick={refresh} disabled={busy}>
      <RefreshCw size={15} className={busy ? "spin" : ""} />
      {ui("刷新建议")}
    </button>
  )
}

function AbilityFeedback({ busy, error }: AbilityRequest) {
  if (error) return <p role="alert">{ui("训练建议暂时无法加载，请重试。")}</p>
  if (busy) return <p role="status">{ui("正在更新训练建议…")}</p>
  return null
}

function AbilitySuggestions({
  profile,
  compact,
  onOpenLesson,
  onPracticeTag,
}: AbilityActions & {
  profile: AbilityProfile
  compact?: boolean
}) {
  const learning = profile.learningSuggestions.slice(0, compact ? 2 : undefined)
  const consolidation = profile.consolidationSuggestions.slice(
    0,
    compact ? 2 : undefined,
  )
  return (
    <div className="ability-suggestions">
      <div>
        <h3>{ui("关键知识点学习建议")}</h3>
        {learning.length === 0 && <p>{ui("当前没有适合的学习建议。")}</p>}
        {learning.map((item) =>
          compact ? (
            <button
              className="secondary"
              key={item.topicId}
              onClick={() => onOpenLesson(item.topicId)}
            >
              {ui(item.name)}
            </button>
          ) : (
            <article className="ability-card" key={item.topicId}>
              <h4>{ui(item.name)}</h4>
              <div className="ability-meta">
                <span className="ability-pill">
                  {item.prerequisitesMet
                    ? ui("前置知识已满足")
                    : ui("建议先学 {0}", [
                        item.missingPrerequisites
                          .map((name) => ui(name))
                          .join(" / "),
                      ])}
                </span>
                <span>{item.ratingBand.join("–")}</span>
              </div>
              <p>{ui(item.reason)}</p>
              <p>{ui(item.goal)}</p>
              <button
                className="secondary"
                onClick={() => onOpenLesson(item.topicId)}
              >
                {ui("打开专题")}
              </button>
            </article>
          ),
        )}
      </div>
      <div>
        <h3>{ui("重点知识点巩固建议")}</h3>
        {consolidation.length === 0 && <p>{ui("当前没有待巩固的知识点。")}</p>}
        {consolidation.map((item) =>
          compact ? (
            <button
              className="secondary"
              key={item.tag}
              onClick={() => onPracticeTag(item.tag, item.suggestedRatingRange)}
            >
              {ui(item.label)} · {ui(triggerLabels[item.trigger])}
            </button>
          ) : (
            <article className="ability-card" key={item.tag}>
              <h4>{ui(item.label)}</h4>
              <div className="ability-meta">
                <span className="ability-pill">
                  {ui(triggerLabels[item.trigger])}
                </span>
              </div>
              <p>
                {ui(item.reason)} {ui(item.actionHint)}
              </p>
              <div className="ability-actions">
                <button
                  className="secondary"
                  onClick={() =>
                    onPracticeTag(item.tag, item.suggestedRatingRange)
                  }
                >
                  {ui("筛选练习题")} · {item.suggestedRatingRange.join("–")}
                </button>
                {item.topicId && (
                  <button
                    className="text-button"
                    onClick={() => onOpenLesson(item.topicId!)}
                  >
                    {ui("复习专题")}
                  </button>
                )}
              </div>
            </article>
          ),
        )}
      </div>
    </div>
  )
}

export default function AbilityPortrait({
  request,
  ...actions
}: AbilityActions & { request: AbilityRequest }) {
  useLocale()
  const [hideUnexplored, setHideUnexplored] = useState(false)
  const [sort, setSort] = useState<"mastery" | "recent">("mastery")
  const profile = request.data?.profile
  const topics = sortAbilityTopics(profile?.topics ?? [], hideUnexplored, sort)
  return (
    <section className="ability-panel" aria-labelledby="ability-title">
      <div className="ability-heading">
        <h2 id="ability-title" tabIndex={-1}>
          {ui("能力画像概览")}
        </h2>
        <AbilityRefresh {...request} />
      </div>
      <AbilityFeedback {...request} />
      {profile && (
        <>
          <div className="ability-summary">
            <div>
              <span>{ui("估计水平")}</span>{" "}
              <strong>{profile.estimatedLevel}</strong>
            </div>
            <div>
              <span>{ui("训练目标难度")}</span>{" "}
              <strong>{profile.targetRating}</strong>
            </div>
            <div className="ability-meta">
              {profile.sources.length ? (
                profile.sources.map((source) => (
                  <span className="ability-pill" key={source}>
                    {ui(sourceLabels[source])}
                  </span>
                ))
              ) : (
                <span className="ability-pill">{ui("基础难度参考")}</span>
              )}
            </div>
          </div>
          <AbilitySuggestions profile={profile} {...actions} />
          <div className="ability-topic-heading">
            <h3>{ui("标签掌握情况")}</h3>
            <div className="workspace-filters">
              <label className="ability-filter-toggle">
                <input
                  type="checkbox"
                  checked={hideUnexplored}
                  onChange={(event) => setHideUnexplored(event.target.checked)}
                />
                {ui("隐藏未探索")}
              </label>
              <select
                aria-label={ui("标签排序")}
                value={sort}
                onChange={(event) =>
                  setSort(
                    event.target.value === "recent" ? "recent" : "mastery",
                  )
                }
              >
                <option value="mastery">{ui("按掌握度")}</option>
                <option value="recent">{ui("按最近练习")}</option>
              </select>
            </div>
          </div>
          {!topics.length && <p>{ui("暂无符合筛选条件的标签。")}</p>}
          <div className="ability-grid">
            {topics.map((topic) => (
              <article
                className="ability-card"
                data-status={topic.status}
                key={topic.tag}
              >
                <h4>{ui(topic.label)}</h4>
                <div className="ability-meta">
                  <span className="ability-pill ability-status">
                    {ui(statusLabels[topic.status])}
                  </span>
                  <span>{ui(confidenceLabels[topic.confidence])}</span>
                </div>
                {topic.status !== "unexplored" && (
                  <div className="ability-score">
                    <div
                      className="ability-score-track"
                      role="meter"
                      aria-label={ui("掌握度")}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={topic.score}
                    >
                      <span style={{ width: `${topic.score}%` }} />
                    </div>
                    <span>{topic.score}/100</span>
                  </div>
                )}
                <p>
                  {ui("独立 {0} · 辅助 {1} · 复盘 {2}", [
                    topic.independent,
                    topic.assisted,
                    topic.review,
                  ])}
                </p>
                <p>
                  {topic.daysSinceLastPractice === null
                    ? ui("暂无练习日期")
                    : ui("距上次练习 {0} 天", [topic.daysSinceLastPractice])}
                </p>
                {topic.selfAssessment?.mismatch === "overestimated" && (
                  <span className="ability-pill">{ui("自评高于练习表现")}</span>
                )}
                {topic.selfAssessment?.mismatch === "underestimated" && (
                  <span className="ability-pill">{ui("练习表现高于自评")}</span>
                )}
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

export function TargetedRecommendations({
  request,
  start,
  onOpenPortrait,
  hideTags,
  ...actions
}: AbilityActions & {
  request: AbilityRequest
  start: (problem: Problem) => void
  onOpenPortrait: () => void
  hideTags: boolean
}) {
  useLocale()
  return (
    <section className="ability-panel" aria-labelledby="recommendations-title">
      <div className="ability-heading">
        <h2 id="recommendations-title">{ui("为你定制的训练建议")}</h2>
        <div className="ability-actions">
          <button className="text-button" onClick={onOpenPortrait}>
            {ui("查看能力画像")}
          </button>
          <AbilityRefresh {...request} />
        </div>
      </div>
      <AbilityFeedback {...request} />
      {request.data && (
        <>
          <div className="ability-grid">
            {request.data.recommendations.map((item) => (
              <article className="ability-card" key={item.problem.id}>
                <div className="ability-meta">
                  <span className="ability-pill">
                    {ui(intentLabels[item.intent])}
                  </span>
                  <DifficultyBadge rating={item.problem.rating} />
                </div>
                <h4>
                  {item.problem.id} · {item.problem.name}
                </h4>
                {!hideTags && (
                  <div className="ability-meta">
                    {ui(
                      request.data?.profile.topics.find(
                        (topic) => topic.tag === item.tag,
                      )?.label ?? item.tag,
                    )}
                  </div>
                )}
                <p>{ui(item.reason)}</p>
                <button
                  className="row-start"
                  disabled={request.busy || request.error}
                  onClick={() => start(item.problem)}
                >
                  {ui("开始训练")}
                </button>
              </article>
            ))}
          </div>
          {!request.data.recommendations.length && (
            <p>{ui("当前没有匹配的推荐题目。")}</p>
          )}
          <AbilitySuggestions
            profile={request.data.profile}
            compact
            {...actions}
          />
        </>
      )}
    </section>
  )
}
