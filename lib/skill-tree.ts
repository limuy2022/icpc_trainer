import type { AbilityProfile, TopicAbility } from "./ability-profile";
import type { CfSyncData } from "./cf-sync";
import { isLessonMastered, lessonCatalog, lessonStages } from "./lessons";
import type { Session } from "./types";

export type ConstellationSector =
  | "foundations"
  | "data-structures"
  | "graphs"
  | "dp"
  | "math"
  | "strings";

export type SkillNodeStatus =
  | "mastered"
  | "learning"
  | "needs-review"
  | "frontier"
  | "locked";

export type SkillNodeSpec = {
  topicId: string;
  label: string;
  sector: ConstellationSector;
  tag: string;
  prerequisites: string[];
  ratingBand: [number, number];
  /** Normalized position in the 1120x680 constellation coordinate space */
  x: number;
  y: number;
};

export type SkillTreeNode = SkillNodeSpec & {
  name: string;
  chapter: string;
  goal: string;
  status: SkillNodeStatus;
  lit: boolean;
  lessonMastered: boolean;
  completedStages: number;
  totalStages: number;
  ability: TopicAbility | null;
  solved: number;
  attempts: number;
  independentRate: number | null;
  avgSolvedRating: number | null;
  unlockedCount: number;
  missingPrerequisites: string[];
};

export type SkillTreeEdge = {
  id: string;
  from: string;
  to: string;
  kind: "active" | "frontier" | "locked";
};

export type SkillTreeData = {
  nodes: SkillTreeNode[];
  edges: SkillTreeEdge[];
  summary: {
    total: number;
    mastered: number;
    learning: number;
    needsReview: number;
    frontier: number;
    lit: number;
  };
};

export const SKILL_TREE_VIEWBOX = { width: 1120, height: 680 } as const;

export const SECTOR_META: Record<
  ConstellationSector,
  { label: string; color: string; glow: string; labelX: number; labelY: number }
> = {
  foundations: {
    label: "基础思维",
    color: "#38bdf8",
    glow: "rgba(56, 189, 248, 0.45)",
    labelX: 315,
    labelY: 56,
  },
  "data-structures": {
    label: "数据结构",
    color: "#a78bfa",
    glow: "rgba(167, 139, 250, 0.45)",
    labelX: 805,
    labelY: 56,
  },
  graphs: {
    label: "图论",
    color: "#34d399",
    glow: "rgba(52, 211, 153, 0.45)",
    labelX: 1020,
    labelY: 342,
  },
  dp: {
    label: "动态规划",
    color: "#fbbf24",
    glow: "rgba(251, 191, 36, 0.45)",
    labelX: 790,
    labelY: 636,
  },
  math: {
    label: "数学与数论",
    color: "#fb7185",
    glow: "rgba(251, 113, 133, 0.45)",
    labelX: 310,
    labelY: 636,
  },
  strings: {
    label: "字符串",
    color: "#22d3ee",
    glow: "rgba(34, 211, 238, 0.45)",
    labelX: 102,
    labelY: 300,
  },
};

/**
 * Curated 39-node ICPC core skill tree in topological order (inner roots -> outer advanced rings).
 * Every topicId matches an entry in lessonCatalog so clicking "开始学习" always opens a valid lesson.
 */
export const SKILL_TREE_SPECS: SkillNodeSpec[] = [
  // --- Ring 1: Core starter constellation (roots) ---
  {
    topicId: "prefix",
    label: "前缀和与差分",
    sector: "foundations",
    tag: "implementation",
    prerequisites: [],
    ratingBand: [800, 1500],
    x: 470,
    y: 255,
  },
  {
    topicId: "binary-search",
    label: "二分",
    sector: "foundations",
    tag: "binary search",
    prerequisites: [],
    ratingBand: [900, 1800],
    x: 445,
    y: 175,
  },
  {
    topicId: "greedy",
    label: "贪心",
    sector: "foundations",
    tag: "greedy",
    prerequisites: [],
    ratingBand: [800, 1900],
    x: 345,
    y: 230,
  },
  {
    topicId: "dsu",
    label: "并查集",
    sector: "data-structures",
    tag: "dsu",
    prerequisites: [],
    ratingBand: [1200, 2000],
    x: 650,
    y: 245,
  },
  {
    topicId: "wiki-graph_bfs",
    label: "BFS",
    sector: "graphs",
    tag: "graphs",
    prerequisites: [],
    ratingBand: [900, 1700],
    x: 715,
    y: 325,
  },
  {
    topicId: "wiki-graph_dfs",
    label: "DFS",
    sector: "graphs",
    tag: "dfs and similar",
    prerequisites: [],
    ratingBand: [900, 1700],
    x: 705,
    y: 410,
  },
  {
    topicId: "dp",
    label: "动态规划基础",
    sector: "dp",
    tag: "dp",
    prerequisites: [],
    ratingBand: [1200, 2100],
    x: 605,
    y: 460,
  },
  {
    topicId: "wiki-math_bit",
    label: "位运算",
    sector: "math",
    tag: "bitmasks",
    prerequisites: [],
    ratingBand: [1000, 1800],
    x: 485,
    y: 445,
  },
  {
    topicId: "wiki-math_number-theory_gcd",
    label: "最大公约数",
    sector: "math",
    tag: "number theory",
    prerequisites: [],
    ratingBand: [900, 1600],
    x: 405,
    y: 390,
  },

  // --- Ring 2: Intermediate constellation ---
  {
    topicId: "wiki-misc_two-pointer",
    label: "双指针",
    sector: "foundations",
    tag: "two pointers",
    prerequisites: ["prefix"],
    ratingBand: [1100, 1800],
    x: 365,
    y: 135,
  },
  {
    topicId: "wiki-basic_divide-and-conquer",
    label: "递归与分治",
    sector: "foundations",
    tag: "divide and conquer",
    prerequisites: ["binary-search"],
    ratingBand: [1300, 2100],
    x: 245,
    y: 175,
  },
  {
    topicId: "wiki-basic_binary-lifting",
    label: "倍增",
    sector: "foundations",
    tag: "binary search",
    prerequisites: ["binary-search"],
    ratingBand: [1500, 2200],
    x: 525,
    y: 112,
  },
  {
    topicId: "wiki-ds_monotonic-stack",
    label: "单调栈",
    sector: "data-structures",
    tag: "data structures",
    prerequisites: ["prefix"],
    ratingBand: [1400, 2100],
    x: 590,
    y: 175,
  },
  {
    topicId: "fenwick",
    label: "树状数组",
    sector: "data-structures",
    tag: "data structures",
    prerequisites: ["prefix", "wiki-math_bit"],
    ratingBand: [1400, 2200],
    x: 690,
    y: 155,
  },
  {
    topicId: "seg",
    label: "线段树",
    sector: "data-structures",
    tag: "data structures",
    prerequisites: ["prefix"],
    ratingBand: [1600, 2500],
    x: 785,
    y: 195,
  },
  {
    topicId: "wiki-graph_topo",
    label: "拓扑排序",
    sector: "graphs",
    tag: "graphs",
    prerequisites: ["wiki-graph_bfs"],
    ratingBand: [1300, 2000],
    x: 840,
    y: 270,
  },
  {
    topicId: "shortest",
    label: "最短路",
    sector: "graphs",
    tag: "shortest paths",
    prerequisites: ["wiki-graph_bfs"],
    ratingBand: [1400, 2200],
    x: 865,
    y: 345,
  },
  {
    topicId: "wiki-graph_mst",
    label: "最小生成树",
    sector: "graphs",
    tag: "graphs",
    prerequisites: ["dsu", "wiki-graph_bfs"],
    ratingBand: [1400, 2100],
    x: 790,
    y: 290,
  },
  {
    topicId: "wiki-graph_lca",
    label: "最近公共祖先",
    sector: "graphs",
    tag: "trees",
    prerequisites: ["wiki-graph_dfs", "wiki-basic_binary-lifting"],
    ratingBand: [1600, 2300],
    x: 840,
    y: 420,
  },
  {
    topicId: "wiki-dp_knapsack_basic",
    label: "背包 DP",
    sector: "dp",
    tag: "dp",
    prerequisites: ["dp"],
    ratingBand: [1300, 2000],
    x: 665,
    y: 545,
  },
  {
    topicId: "wiki-dp_interval",
    label: "区间 DP",
    sector: "dp",
    tag: "dp",
    prerequisites: ["dp"],
    ratingBand: [1500, 2200],
    x: 755,
    y: 525,
  },
  {
    topicId: "wiki-dp_tree",
    label: "树形 DP",
    sector: "dp",
    tag: "trees",
    prerequisites: ["dp", "wiki-graph_dfs"],
    ratingBand: [1600, 2400],
    x: 790,
    y: 475,
  },
  {
    topicId: "wiki-math_binary-exponentiation",
    label: "快速幂",
    sector: "math",
    tag: "math",
    prerequisites: ["wiki-math_bit"],
    ratingBand: [1200, 1900],
    x: 425,
    y: 520,
  },
  {
    topicId: "wiki-math_number-theory_sieve",
    label: "素数筛法",
    sector: "math",
    tag: "number theory",
    prerequisites: ["wiki-math_number-theory_gcd"],
    ratingBand: [1200, 1900],
    x: 295,
    y: 455,
  },
  {
    topicId: "wiki-math_combinatorics_combination",
    label: "排列组合",
    sector: "math",
    tag: "combinatorics",
    prerequisites: ["wiki-math_binary-exponentiation"],
    ratingBand: [1400, 2200],
    x: 505,
    y: 585,
  },
  {
    topicId: "wiki-string_hash",
    label: "字符串哈希",
    sector: "strings",
    tag: "hashing",
    prerequisites: ["prefix"],
    ratingBand: [1400, 2200],
    x: 285,
    y: 295,
  },
  {
    topicId: "kmp",
    label: "KMP",
    sector: "strings",
    tag: "strings",
    prerequisites: ["prefix"],
    ratingBand: [1500, 2300],
    x: 245,
    y: 350,
  },
  {
    topicId: "wiki-string_trie",
    label: "字典树 Trie",
    sector: "strings",
    tag: "strings",
    prerequisites: ["wiki-graph_dfs"],
    ratingBand: [1500, 2200],
    x: 285,
    y: 400,
  },

  // --- Ring 3: Outer advanced constellation ---
  {
    topicId: "wiki-ds_sparse-table",
    label: "ST 表",
    sector: "data-structures",
    tag: "data structures",
    prerequisites: ["wiki-basic_binary-lifting"],
    ratingBand: [1600, 2300],
    x: 645,
    y: 84,
  },
  {
    topicId: "wiki-misc_mo-algo",
    label: "莫队算法",
    sector: "data-structures",
    tag: "data structures",
    prerequisites: ["wiki-misc_two-pointer", "fenwick"],
    ratingBand: [1900, 2700],
    x: 785,
    y: 102,
  },
  {
    topicId: "persistent-seg",
    label: "主席树",
    sector: "data-structures",
    tag: "data structures",
    prerequisites: ["seg"],
    ratingBand: [2100, 3100],
    x: 915,
    y: 148,
  },
  {
    topicId: "wiki-graph_scc",
    label: "强连通分量",
    sector: "graphs",
    tag: "graphs",
    prerequisites: ["wiki-graph_dfs", "wiki-graph_topo"],
    ratingBand: [1800, 2500],
    x: 960,
    y: 265,
  },
  {
    topicId: "max-flow",
    label: "网络流：最大流",
    sector: "graphs",
    tag: "flows",
    prerequisites: ["wiki-graph_bfs", "wiki-graph_dfs"],
    ratingBand: [1900, 2900],
    x: 985,
    y: 380,
  },
  {
    topicId: "hld",
    label: "树链剖分",
    sector: "graphs",
    tag: "trees",
    prerequisites: ["wiki-graph_lca", "seg"],
    ratingBand: [2000, 3000],
    x: 945,
    y: 460,
  },
  {
    topicId: "wiki-dp_state",
    label: "状压 DP",
    sector: "dp",
    tag: "bitmasks",
    prerequisites: ["dp", "wiki-math_bit"],
    ratingBand: [1700, 2400],
    x: 590,
    y: 595,
  },
  {
    topicId: "wiki-dp_opt_monotonic-queue-stack",
    label: "单调队列优化 DP",
    sector: "dp",
    tag: "dp",
    prerequisites: ["wiki-dp_knapsack_basic", "wiki-ds_monotonic-stack"],
    ratingBand: [1900, 2600],
    x: 845,
    y: 570,
  },
  {
    topicId: "wiki-math_number-theory_inverse",
    label: "模逆元",
    sector: "math",
    tag: "number theory",
    prerequisites: [
      "wiki-math_binary-exponentiation",
      "wiki-math_number-theory_gcd",
    ],
    ratingBand: [1400, 2100],
    x: 350,
    y: 575,
  },
  {
    topicId: "wiki-math_game-theory_impartial-game",
    label: "博弈论",
    sector: "math",
    tag: "games",
    prerequisites: ["wiki-math_bit"],
    ratingBand: [1500, 2300],
    x: 215,
    y: 515,
  },
  {
    topicId: "wiki-string_ac-automaton",
    label: "AC 自动机",
    sector: "strings",
    tag: "strings",
    prerequisites: ["kmp", "wiki-string_trie"],
    ratingBand: [2000, 2900],
    x: 135,
    y: 375,
  },
];

const catalogById = new Map(lessonCatalog.map((topic) => [topic.id, topic]));
const specById = new Map(SKILL_TREE_SPECS.map((spec) => [spec.topicId, spec]));

function isLitStatus(status: SkillNodeStatus): boolean {
  return (
    status === "mastered" || status === "learning" || status === "needs-review"
  );
}

/**
 * Builds the interactive skill tree graph by combining lesson mastery/progress
 * with problem-solving statistics from AbilityProfile.
 */
export function buildSkillTree(
  sessions: Session[],
  profile: AbilityProfile | null,
  cfSync?: CfSyncData | null,
): SkillTreeData {
  const lessonByTopic = new Map(
    sessions.flatMap((session) =>
      session.lesson ? [[session.lesson.topicId, session.lesson] as const] : [],
    ),
  );
  const abilityByTag = new Map(
    (profile?.topics ?? []).map((topic) => [topic.tag, topic]),
  );

  // Count how many downstream nodes each topic directly unlocks
  const downstreamCount = new Map<string, number>();
  for (const spec of SKILL_TREE_SPECS) {
    for (const prereq of spec.prerequisites) {
      downstreamCount.set(prereq, (downstreamCount.get(prereq) ?? 0) + 1);
    }
  }

  const nodeMap = new Map<string, SkillTreeNode>();
  const nodes: SkillTreeNode[] = [];

  for (const spec of SKILL_TREE_SPECS) {
    const catalogTopic = catalogById.get(spec.topicId);
    const lesson = lessonByTopic.get(spec.topicId);
    const ability = abilityByTag.get(spec.tag) ?? null;

    const lessonMastered = isLessonMastered(lesson);
    const completedStages = lesson?.completed.length ?? 0;
    const totalStages = lessonStages.length;

    const prereqNodes = spec.prerequisites
      .map((id) => nodeMap.get(id))
      .filter((n): n is SkillTreeNode => Boolean(n));
    const allPrereqsLit =
      spec.prerequisites.length === 0 || prereqNodes.every((n) => n.lit);
    const anyPrereqLit =
      spec.prerequisites.length === 0 || prereqNodes.some((n) => n.lit);
    const missingPrerequisites = spec.prerequisites
      .filter((id) => !nodeMap.get(id)?.lit)
      .map((id) => specById.get(id)?.label ?? id);

    // Avoid falsely marking advanced topics (e.g., persistent-seg) as mastered
    // just because the user solved easy problems sharing a broad tag.
    const ratingEligible =
      ability !== null &&
      ability.solved > 0 &&
      (ability.avgSolvedRating !== null
        ? ability.avgSolvedRating >= spec.ratingBand[0] - 100
        : spec.ratingBand[0] <= 1200);

    const cfStat = cfSync?.tagStats[spec.tag];
    const cfEligible = Boolean(
      cfStat &&
        cfStat.solved >= 2 &&
        Math.max(cfStat.avgRating ?? 0, cfStat.maxRating ?? 0) >=
          spec.ratingBand[0] - 100,
    );

    let status: SkillNodeStatus;
    if (cfEligible) {
      status = "mastered";
    } else if (lessonMastered) {
      status =
        ability &&
        ratingEligible &&
        (ability.status === "stale" || ability.status === "weak")
          ? "needs-review"
          : "mastered";
    } else if (
      ability?.status === "proficient" &&
      ratingEligible &&
      allPrereqsLit
    ) {
      status = "mastered";
    } else if (
      completedStages > 0 ||
      lesson?.mastery === "explain" ||
      (ability &&
        ratingEligible &&
        (ability.status === "developing" || ability.status === "proficient"))
    ) {
      status = "learning";
    } else if (
      ability &&
      ratingEligible &&
      (ability.status === "weak" || ability.status === "stale")
    ) {
      status = "needs-review";
    } else if (anyPrereqLit) {
      status = "frontier";
    } else {
      status = "locked";
    }

    const localSolved = ability?.solved ?? 0;
    const cfSolved = cfStat?.solved ?? 0;
    const localAverage = ability?.avgSolvedRating ?? null;
    const cfAverage = cfStat?.avgRating ?? cfStat?.maxRating ?? null;
    const ratedLocal = localAverage === null ? 0 : localSolved;
    const ratedCf = cfAverage === null ? 0 : cfSolved;
    const rated = ratedLocal + ratedCf;
    const avgSolvedRating = rated
      ? Math.round(((localAverage ?? 0) * ratedLocal + (cfAverage ?? 0) * ratedCf) / rated)
      : null;
    const attempts = ability?.attempts ?? 0;
    const independentRate =
      localSolved > 0
        ? Math.round(((ability?.independent ?? 0) / localSolved) * 100)
        : null;

    const node: SkillTreeNode = {
      ...spec,
      name: catalogTopic?.name ?? spec.label,
      chapter: catalogTopic?.chapter ?? SECTOR_META[spec.sector].label,
      goal:
        catalogTopic?.goal ??
        "理解本专题的核心概念、适用条件与典型用法。",
      status,
      lit: isLitStatus(status),
      lessonMastered,
      completedStages,
      totalStages,
      ability,
      solved: localSolved + cfSolved,
      attempts,
      independentRate,
      avgSolvedRating,
      unlockedCount: downstreamCount.get(spec.topicId) ?? 0,
      missingPrerequisites,
    };

    nodeMap.set(spec.topicId, node);
    nodes.push(node);
  }

  const edges: SkillTreeEdge[] = [];
  for (const node of nodes) {
    for (const prereqId of node.prerequisites) {
      const fromNode = nodeMap.get(prereqId);
      if (!fromNode) continue;
      let kind: SkillTreeEdge["kind"] = "locked";
      if (fromNode.lit && node.lit) {
        kind = "active";
      } else if (fromNode.lit && node.status === "frontier") {
        kind = "frontier";
      }
      edges.push({
        id: `${prereqId}->${node.topicId}`,
        from: prereqId,
        to: node.topicId,
        kind,
      });
    }
  }

  const summary = {
    total: nodes.length,
    mastered: nodes.filter((n) => n.status === "mastered").length,
    learning: nodes.filter((n) => n.status === "learning").length,
    needsReview: nodes.filter((n) => n.status === "needs-review").length,
    frontier: nodes.filter((n) => n.status === "frontier").length,
    lit: nodes.filter((n) => n.lit).length,
  };

  return { nodes, edges, summary };
}
