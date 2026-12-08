"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, RefreshCw, Sparkles, Target } from "lucide-react";
import { api } from "@/lib/api-client";
import {
  lessonPracticeSpec,
  pickLessonPracticeProblems,
  type PracticeTier,
} from "@/lib/lesson-practice";
import { currentLocale, t as ui, useLocale } from "@/lib/locale";
import { tagLabels, type Problem } from "@/lib/types";
import DifficultyBadge from "./difficulty-badge";

type ProblemsPayload = {
  items: Problem[];
  total: number;
};

const TIER_LABELS: Record<PracticeTier, string> = {
  warmup: "热身巩固",
  target: "匹配当前",
  stretch: "进阶拔高",
};

export default function LessonPracticePanel({
  topicId,
  userRating,
  solvedIds,
  cfSyncedAt,
  inProgressIds,
  onStartProblem,
  onPracticeTag,
}: {
  topicId: string;
  userRating?: number | null;
  solvedIds: Set<string>;
  cfSyncedAt?: string;
  inProgressIds: Set<string>;
  onStartProblem: (problem: Problem) => void;
  onPracticeTag: (tag: string, range: [number, number]) => void;
}) {
  useLocale();
  const spec = useMemo(
    () => lessonPracticeSpec(topicId, userRating),
    [topicId, userRating],
  );

  const solvedExcludeKey = useMemo(
    () => [...solvedIds].sort().slice(0, 400).join(","),
    [solvedIds],
  );

  const fetchKey = spec.tag
    ? `${spec.tag}|${spec.queryRange[0]}-${spec.queryRange[1]}|${solvedExcludeKey}|${cfSyncedAt ?? ""}`
    : "";

  const [state, setState] = useState<{
    key: string;
    pool: Problem[];
    error: boolean;
  }>({ key: "", pool: [], error: false });
  const [batchState, setBatchState] = useState<{ key: string; value: number }>({
    key: "",
    value: 0,
  });

  useEffect(() => {
    if (!spec.tag || !fetchKey) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      min: String(spec.queryRange[0]),
      max: String(spec.queryRange[1]),
      tags: spec.tag,
      sort: "popular",
      limit: "48",
      excludeCf: "1",
    });
    if (solvedExcludeKey) {
      params.set("exclude", solvedExcludeKey);
    }
    api<ProblemsPayload>("/api/problems?" + params, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setState({ key: fetchKey, pool: res.items ?? [], error: false });
        }
      })
      .catch((err) => {
        if ((err as Error).name !== "AbortError") {
          setState({ key: fetchKey, pool: [], error: true });
        }
      });
    return () => controller.abort();
  }, [spec.tag, spec.queryRange, solvedExcludeKey, fetchKey]);

  const loading = Boolean(fetchKey) && state.key !== fetchKey;
  const error = state.key === fetchKey && state.error;
  const pool = useMemo(
    () => (state.key === fetchKey ? state.pool : []),
    [state, fetchKey],
  );
  const batch = batchState.key === fetchKey ? batchState.value : 0;

  const recommendations = useMemo(
    () =>
      pickLessonPracticeProblems(pool, {
        anchor: spec.anchor,
        band: spec.band,
        solvedIds,
        inProgressIds,
        batch,
        count: 4,
      }),
    [pool, spec.anchor, spec.band, solvedIds, inProgressIds, batch],
  );

  if (!spec.tag) return null;

  const tagName = tagLabels[spec.tag] ? ui(tagLabels[spec.tag]) : spec.tag;
  const canRotate = pool.filter((p) => !solvedIds.has(p.id)).length > 4;

  return (
    <section
      className="lesson-practice-panel"
      aria-labelledby="lesson-practice-title"
    >
      <div className="lesson-practice-head">
        <div>
          <h3 id="lesson-practice-title">
            <Sparkles size={15} />
            {ui("专题推荐练习题")}
          </h3>
          <p className="muted">
            {ui("按 {0} · CF {1}–{2} 梯度精选，点击直接进入站内陪练", [
              tagName,
              spec.queryRange[0],
              spec.queryRange[1],
            ])}
          </p>
        </div>
        {canRotate && (
          <button
            type="button"
            className="secondary lesson-practice-refresh"
            disabled={loading}
            onClick={() =>
              setBatchState((prev) => ({
                key: fetchKey,
                value: prev.key === fetchKey ? prev.value + 1 : 1,
              }))
            }
          >
            <RefreshCw size={13} className={loading ? "spin" : ""} />
            {ui("换一批")}
          </button>
        )}
      </div>

      {loading && (
        <p className="muted lesson-practice-status" role="status">
          {ui("正在挑选匹配当前难度的练习题…")}
        </p>
      )}

      {!loading && error && (
        <p className="muted lesson-practice-status" role="alert">
          {ui("推荐练习题加载失败，可前往题库筛选。")}
        </p>
      )}

      {!loading && !error && recommendations.length === 0 && (
        <p className="muted lesson-practice-status">
          {ui("当前难度区间内暂无未解出的推荐题。")}
        </p>
      )}

      {!loading && recommendations.length > 0 && (
        <ul className="lesson-practice-list">
          {recommendations.map(({ problem, tier, inProgress }) => (
            <li key={problem.id} className="lesson-practice-card">
              <div className="lesson-practice-card-top">
                <span className={`lesson-tier-pill tier-${tier}`}>
                  {ui(TIER_LABELS[tier])}
                </span>
                <DifficultyBadge rating={problem.rating} />
                <span className="lesson-practice-rating">
                  CF {problem.rating}
                </span>
              </div>
              <div className="lesson-practice-card-title">
                <strong>{problem.id}</strong>
                <span>{problem.name}</span>
              </div>
              <div className="lesson-practice-card-foot">
                <small className="muted">
                  {ui("{0} 人通过", [
                    problem.solvedCount.toLocaleString(currentLocale()),
                  ])}
                </small>
                <button
                  type="button"
                  className={inProgress ? "secondary" : "primary"}
                  onClick={() => onStartProblem(problem)}
                >
                  {inProgress ? ui("继续训练") : ui("开始陪练")}
                  <ArrowRight size={14} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        className="secondary lesson-practice-more"
        onClick={() => onPracticeTag(spec.tag!, spec.queryRange)}
      >
        <Target size={14} />
        {ui("去题库查看更多同类题")}
      </button>
    </section>
  );
}
