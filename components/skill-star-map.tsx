"use client";
import { useId, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import type { AbilityProfile } from "@/lib/ability-profile";
import type { CfSyncData } from "@/lib/cf-sync";
import { t as ui, useLocale } from "@/lib/locale";
import {
  buildSkillTree,
  SECTOR_META,
  SKILL_TREE_VIEWBOX,
  type SkillNodeStatus,
  type SkillTreeNode,
} from "@/lib/skill-tree";
import type { Session } from "@/lib/types";

export type SkillStarMapProps = {
  sessions: Session[];
  profile: AbilityProfile | null;
  cfSync: CfSyncData | null;
  onCfSync: () => void;
  onBlindBox: () => void;
  blindBoxBusy: boolean;
  onOpenLesson: (topicId: string) => void;
  onPracticeTag: (tag: string, range: [number, number]) => void;
  onMasteryChange?: (topicId: string, mastered: boolean) => void;
};

const STATUS_LABELS: Record<SkillNodeStatus, string> = {
  mastered: "已掌握",
  learning: "学习中",
  "needs-review": "待巩固",
  frontier: "待探索前沿",
  locked: "未解锁星域",
};

// Deterministic background starfield so SSR/CSR rendering is always identical
const BACKGROUND_STARS = Array.from({ length: 84 }, (_, index) => {
  const seed = (index + 1) * 9301 + 49297;
  const x = ((seed * 17) % 1090) + 15;
  const y = ((seed * 31) % 650) + 15;
  const r = index % 7 === 0 ? 1.5 : index % 3 === 0 ? 1.05 : 0.7;
  const opacity = 0.2 + ((seed % 55) / 100);
  return { x, y, r, opacity };
});

function nodeRadius(node: SkillTreeNode): number {
  if (node.status === "mastered") {
    return Math.min(18, 12.5 + Math.sqrt(node.solved) * 1.4);
  }
  if (node.status === "learning" || node.status === "needs-review") {
    return 12.5;
  }
  if (node.status === "frontier") {
    return 10.5;
  }
  return 8.5;
}

export default function SkillStarMap({
  sessions,
  profile,
  cfSync,
  onCfSync,
  onOpenLesson,
  onBlindBox,
  blindBoxBusy,
  onPracticeTag,
  onMasteryChange,
}: SkillStarMapProps) {
  useLocale();
  const uid = useId().replace(/:/g, "");
  const [showAll, setShowAll] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const tree = useMemo(
    () => buildSkillTree(sessions, profile, cfSync),
    [sessions, profile, cfSync],
  );

  const visibleNodes = useMemo(
    () =>
      showAll
        ? tree.nodes
        : tree.nodes.filter((node) => node.status !== "locked"),
    [tree.nodes, showAll],
  );
  const visibleIds = useMemo(
    () => new Set(visibleNodes.map((n) => n.topicId)),
    [visibleNodes],
  );
  const visibleEdges = useMemo(
    () =>
      tree.edges.filter(
        (edge) => visibleIds.has(edge.from) && visibleIds.has(edge.to),
      ),
    [tree.edges, visibleIds],
  );
  const nodeById = useMemo(
    () => new Map(tree.nodes.map((node) => [node.topicId, node])),
    [tree.nodes],
  );

  const selectedNode = selectedId ? (nodeById.get(selectedId) ?? null) : null;
  const focusId = hoveredId ?? selectedId;

  const connectedToFocus = useMemo(() => {
    if (!focusId) return null;
    const set = new Set<string>([focusId]);
    for (const edge of visibleEdges) {
      if (edge.from === focusId) set.add(edge.to);
      if (edge.to === focusId) set.add(edge.from);
    }
    return set;
  }, [focusId, visibleEdges]);

  const progressPct =
    tree.summary.total > 0
      ? Math.round((tree.summary.lit / tree.summary.total) * 100)
      : 0;

  function adjustZoom(delta: number) {
    setZoom((prev) => Math.max(0.75, Math.min(2.1, Number((prev + delta).toFixed(2)))));
  }

  function resetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function handlePointerDown(event: React.PointerEvent<SVGSVGElement>) {
    if ((event.target as Element).closest(".star-node")) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      originX: pan.x,
      originY: pan.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent<SVGSVGElement>) {
    if (!dragRef.current.active) return;
    const dx = event.clientX - dragRef.current.startX;
    const dy = event.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }
    setPan({
      x: dragRef.current.originX + dx / zoom,
      y: dragRef.current.originY + dy / zoom,
    });
  }

  function handlePointerUp(event: React.PointerEvent<SVGSVGElement>) {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!wasMoved) {
      setSelectedId(null);
    }
  }

  const { width, height } = SKILL_TREE_VIEWBOX;
  const cx = width / 2;
  const cy = height / 2;

  return (
    <section
      className="admin-section star-map-section"
      aria-labelledby="star-map-title"
    >
      <header className="star-map-header">
        <div>
          <span className="star-map-eyebrow">
            <Sparkles size={14} /> KNOWLEDGE CONSTELLATION
          </span>
          <h2 id="star-map-title">{ui("知识星图与技能树")}</h2>
          <p>
            {ui(
              "点亮的星标由专题掌握与刷题表现共同构成，外围灰色星轨是你下一批可探索的前沿专题。",
            )}
          </p>
          <button type="button" className="primary" onClick={onBlindBox} disabled={blindBoxBusy}>
            <Sparkles size={16} />
            {ui("星图综合盲盒挑战")}
          </button>
          <button type="button" className="star-tool-btn" onClick={onCfSync}>
            <RotateCcw size={14} />
            {ui("同步 CF")}
          </button>
        </div>        <div className="star-map-stats">
          <div className="star-map-stat-pill">
            <strong>
              {tree.summary.lit} / {tree.summary.total}
            </strong>
            <span>{ui("已点亮星标")}</span>
          </div>
          <div className="star-map-stat-pill">
            <strong>{tree.summary.frontier}</strong>
            <span>{ui("前沿可探索")}</span>
          </div>
          <div className="star-map-progress" aria-label={ui("点亮进度")}>
            <div className="star-map-progress-bar">
              <span style={{ width: `${progressPct}%` }} />
            </div>
            <small>{progressPct}%</small>
          </div>
        </div>
      </header>

      <div className="star-map-stage">
        <div className="star-map-toolbar">
          <button
            type="button"
            className="star-tool-btn"
            aria-pressed={showAll}
            onClick={() => setShowAll((prev) => !prev)}
          >
            {showAll ? <Eye size={14} /> : <EyeOff size={14} />}
            {showAll ? ui("仅看已亮与前沿") : ui("展开全部星域")}
          </button>
          <div className="star-tool-group" role="group" aria-label={ui("星图缩放")}>
            <button
              type="button"
              className="star-tool-icon"
              aria-label={ui("缩小星图")}
              onClick={() => adjustZoom(-0.2)}
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="star-tool-icon"
              aria-label={ui("重置视角")}
              onClick={resetView}
            >
              <RotateCcw size={13} />
            </button>
            <button
              type="button"
              className="star-tool-icon"
              aria-label={ui("放大星图")}
              onClick={() => adjustZoom(0.2)}
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <svg
          className="star-map-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={ui("ICPC 知识星图：已点亮 {0} 个专题，{1} 个前沿专题待探索", [
            tree.summary.lit,
            tree.summary.frontier,
          ])}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <defs>
            <radialGradient id={`${uid}-bg`} cx="50%" cy="50%" r="68%">
              <stop offset="0%" stopColor="#12213d" />
              <stop offset="55%" stopColor="#0a1326" />
              <stop offset="100%" stopColor="#050914" />
            </radialGradient>
            <radialGradient id={`${uid}-core`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(56, 189, 248, 0.2)" />
              <stop offset="100%" stopColor="rgba(56, 189, 248, 0)" />
            </radialGradient>
            <filter id={`${uid}-glow`} x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="4.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Deep cosmos backdrop */}
          <rect width={width} height={height} fill={`url(#${uid}-bg)`} />

          {/* Background starfield */}
          <g className="star-bg-field" pointerEvents="none">
            {BACKGROUND_STARS.map((star, idx) => (
              <circle
                key={idx}
                cx={star.x}
                cy={star.y}
                r={star.r}
                fill="#dbeafe"
                opacity={star.opacity}
              />
            ))}
          </g>

          {/* Interactive pannable/zoomable constellation group */}
          <g
            transform={`translate(${cx}, ${cy}) scale(${zoom}) translate(${-cx + pan.x}, ${-cy + pan.y})`}
          >
            {/* Subtle orbital astrolabe rings */}
            <circle cx={cx} cy={cy} r={145} fill={`url(#${uid}-core)`} />
            <circle
              cx={cx}
              cy={cy}
              r={140}
              fill="none"
              stroke="rgba(148, 163, 184, 0.12)"
              strokeDasharray="3 7"
            />
            <circle
              cx={cx}
              cy={cy}
              r={265}
              fill="none"
              stroke="rgba(148, 163, 184, 0.09)"
              strokeDasharray="4 9"
            />
            <circle
              cx={cx}
              cy={cy}
              r={385}
              fill="none"
              stroke="rgba(148, 163, 184, 0.07)"
              strokeDasharray="4 12"
            />

            {/* Sector labels */}
            {Object.entries(SECTOR_META).map(([sectorKey, meta]) => (
              <text
                key={sectorKey}
                x={meta.labelX}
                y={meta.labelY}
                textAnchor="middle"
                className="star-sector-label"
                fill={meta.color}
              >
                {ui(meta.label)}
              </text>
            ))}

            {/* Constellation edges */}
            <g className="star-edges">
              {visibleEdges.map((edge) => {
                const from = nodeById.get(edge.from);
                const to = nodeById.get(edge.to);
                if (!from || !to) return null;
                const isHighlighted =
                  focusId !== null &&
                  (edge.from === focusId || edge.to === focusId);
                const isDimmed = focusId !== null && !isHighlighted;
                const sectorColor = SECTOR_META[to.sector].color;

                return (
                  <line
                    key={edge.id}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    className={`star-edge star-edge-${edge.kind}`}
                    stroke={
                      isHighlighted
                        ? sectorColor
                        : edge.kind === "active"
                          ? sectorColor
                          : edge.kind === "frontier"
                            ? "#94a3b8"
                            : "#475569"
                    }
                    strokeWidth={
                      isHighlighted ? 2.6 : edge.kind === "active" ? 2 : 1.3
                    }
                    strokeDasharray={
                      edge.kind === "active"
                        ? undefined
                        : edge.kind === "frontier"
                          ? "5 5"
                          : "2 6"
                    }
                    opacity={
                      isHighlighted
                        ? 0.95
                        : isDimmed
                          ? 0.14
                          : edge.kind === "active"
                            ? 0.68
                            : edge.kind === "frontier"
                              ? 0.36
                              : 0.18
                    }
                  />
                );
              })}
            </g>

            {/* Constellation nodes */}
            <g className="star-nodes">
              {visibleNodes.map((node) => {
                const r = nodeRadius(node);
                const meta = SECTOR_META[node.sector];
                const isSelected = selectedId === node.topicId;
                const isHovered = hoveredId === node.topicId;
                const isDimmed =
                  connectedToFocus !== null &&
                  !connectedToFocus.has(node.topicId);
                const stageRatio =
                  node.totalStages > 0
                    ? node.completedStages / node.totalStages
                    : 0;
                const ringCircumference = 2 * Math.PI * (r + 4);

                return (
                  <g
                    key={node.topicId}
                    className={`star-node star-node-${node.status}${isSelected ? " is-selected" : ""}`}
                    transform={`translate(${node.x}, ${node.y})`}
                    opacity={
                      isDimmed
                        ? 0.24
                        : node.status === "locked"
                          ? 0.36
                          : 1
                    }
                    role="button"
                    tabIndex={0}
                    aria-label={`${ui(node.label)} · ${ui(STATUS_LABELS[node.status])}`}
                    onMouseEnter={() => setHoveredId(node.topicId)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedId(node.topicId);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedId(node.topicId);
                      }
                    }}
                  >
                    {/* Invisible comfortable hit area */}
                    <circle r={Math.max(20, r + 8)} fill="transparent" />

                    {/* Selection / Hover halo */}
                    {(isSelected || isHovered) && (
                      <circle
                        r={r + 8}
                        fill="none"
                        stroke={
                          node.status === "frontier" || node.status === "locked"
                            ? "#cbd5e1"
                            : node.status === "needs-review"
                              ? "#f59e0b"
                              : meta.color
                        }
                        strokeWidth={1.6}
                        opacity={0.85}
                      />
                    )}

                    {/* Mastered outer glow */}
                    {node.status === "mastered" && (
                      <circle
                        r={r + 5}
                        fill={meta.glow}
                        filter={`url(#${uid}-glow)`}
                      />
                    )}

                    {/* Needs-review amber warning ring */}
                    {node.status === "needs-review" && (
                      <circle
                        r={r + 4.5}
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth={1.8}
                        strokeDasharray="4 3"
                        className="star-pulse-ring"
                      />
                    )}

                    {/* Learning progress arc */}
                    {node.status === "learning" && (
                      <>
                        <circle
                          r={r + 4}
                          fill="none"
                          stroke="rgba(148, 163, 184, 0.28)"
                          strokeWidth={2}
                        />
                        {stageRatio > 0 && (
                          <circle
                            r={r + 4}
                            fill="none"
                            stroke={meta.color}
                            strokeWidth={2.2}
                            strokeDasharray={`${ringCircumference * stageRatio} ${ringCircumference}`}
                            transform="rotate(-90)"
                          />
                        )}
                      </>
                    )}

                    {/* Core star circle */}
                    {node.status === "mastered" ? (
                      <>
                        <circle
                          r={r}
                          fill={meta.color}
                          stroke="#f8fafc"
                          strokeWidth={1.6}
                        />
                        <circle r={r * 0.38} fill="#ffffff" opacity={0.92} />
                      </>
                    ) : node.status === "learning" ? (
                      <>
                        <circle
                          r={r}
                          fill="#13223b"
                          stroke={meta.color}
                          strokeWidth={2.2}
                        />
                        <circle r={r * 0.42} fill={meta.color} opacity={0.85} />
                      </>
                    ) : node.status === "needs-review" ? (
                      <>
                        <circle
                          r={r}
                          fill="#2b1e0a"
                          stroke="#f59e0b"
                          strokeWidth={2.2}
                        />
                        <circle r={r * 0.42} fill="#fbbf24" />
                      </>
                    ) : (
                      /* Frontier / Locked gray node */
                      <circle
                        r={r}
                        fill="#1e293b"
                        stroke={
                          node.status === "frontier" ? "#94a3b8" : "#475569"
                        }
                        strokeWidth={node.status === "frontier" ? 1.6 : 1.1}
                        strokeDasharray={
                          node.status === "frontier" ? "3 2.5" : undefined
                        }
                      />
                    )}

                    {/* Label */}
                    <text
                      y={r + 16}
                      textAnchor="middle"
                      className={`star-node-label star-label-${node.status}`}
                    >
                      {ui(node.label)}
                    </text>

                    {/* Tiny solved-count badge for lit nodes with problem data */}
                    {node.lit && node.solved > 0 && (
                      <text
                        y={r + 28}
                        textAnchor="middle"
                        className="star-node-sublabel"
                      >
                        {ui("{0} 题", [node.solved])}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </g>
        </svg>

        {/* Floating detail card on node click */}
        {selectedNode && (
          <aside
            className="star-detail-card"
            aria-label={ui("{0} 节点详情", [ui(selectedNode.label)])}
          >
            <div className="star-detail-head">
              <div className="star-detail-badges">
                <span
                  className={`star-status-badge status-${selectedNode.status}`}
                >
                  {ui(STATUS_LABELS[selectedNode.status])}
                </span>
                <span className="star-band-badge">
                  CF {selectedNode.ratingBand[0]}–{selectedNode.ratingBand[1]}
                </span>
              </div>
              <button
                type="button"
                className="star-detail-close"
                aria-label={ui("关闭详情")}
                onClick={() => setSelectedId(null)}
              >
                <X size={16} />
              </button>
            </div>

            <h3>{ui(selectedNode.name)}</h3>
            <p className="star-detail-goal">{ui(selectedNode.goal)}</p>

            <div className="star-detail-metrics">
              <div>
                <span>{ui("已解题目")}</span>
                <strong>{selectedNode.solved}</strong>
              </div>
              <div>
                <span>{ui("独立解出率")}</span>
                <strong>
                  {selectedNode.independentRate !== null
                    ? `${selectedNode.independentRate}%`
                    : "—"}
                </strong>
              </div>
              <div>
                <span>{ui("平均解出难度")}</span>
                <strong>
                  {selectedNode.avgSolvedRating
                    ? `CF ${selectedNode.avgSolvedRating}`
                    : "—"}
                </strong>
              </div>
              <div>
                <span>{ui("专题进度")}</span>
                <strong>
                  {selectedNode.completedStages} / {selectedNode.totalStages}
                </strong>
              </div>
            </div>

            {selectedNode.missingPrerequisites.length > 0 ? (
              <p className="star-detail-prereq">
                <Compass size={14} />
                {ui("建议前置：{0}", [
                  selectedNode.missingPrerequisites
                    .map((name) => ui(name))
                    .join(" / "),
                ])}
              </p>
            ) : (
              selectedNode.unlockedCount > 0 && (
                <p className="star-detail-prereq ok">
                  <Sparkles size={14} />
                  {selectedNode.lit
                    ? ui("已向外连通 {0} 个进阶专题", [
                        selectedNode.unlockedCount,
                      ])
                    : ui("前置条件已满足，点亮后可延伸 {0} 个进阶专题", [
                        selectedNode.unlockedCount,
                      ])}
                </p>
              )
            )}

            <div className="star-detail-actions">
              <button
                type="button"
                className="star-btn-primary"
                onClick={() => onOpenLesson(selectedNode.topicId)}
              >
                <BookOpen size={15} />
                {selectedNode.lit ? ui("进入专题学习") : ui("开始学习")}
              </button>
              <button
                type="button"
                className="star-btn-secondary"
                onClick={() =>
                  onPracticeTag(selectedNode.tag, selectedNode.ratingBand)
                }
              >
                <Target size={15} />
                {ui("筛选练习题")}
              </button>
              {onMasteryChange && (
                <button
                  type="button"
                  className="star-btn-ghost"
                  onClick={() =>
                    onMasteryChange(
                      selectedNode.topicId,
                      !selectedNode.lessonMastered,
                    )
                  }
                >
                  <CheckCircle2 size={15} />
                  {selectedNode.lessonMastered
                    ? ui("标记为未掌握")
                    : ui("标记为已掌握")}
                </button>
              )}
            </div>
          </aside>
        )}

        {/* Bottom legend */}
        <div className="star-map-legend">
          <span>
            <i className="legend-dot mastered" />
            {ui("已掌握")} ({tree.summary.mastered})
          </span>
          <span>
            <i className="legend-dot learning" />
            {ui("学习中")} ({tree.summary.learning})
          </span>
          <span>
            <i className="legend-dot review" />
            {ui("待巩固")} ({tree.summary.needsReview})
          </span>
          <span>
            <i className="legend-dot frontier" />
            {ui("待探索前沿")} ({tree.summary.frontier})
          </span>
          <span className="star-map-hint">{ui("拖拽平移 · 点击星标查看详情")}</span>
        </div>
      </div>
    </section>
  );
}
