import { lessonCatalog } from "./lessons";
import { SKILL_TREE_SPECS } from "./skill-tree";
import type { Problem } from "./types";

export type PracticeTier = "warmup" | "target" | "stretch";

export type LessonPracticeSpec = {
  topicId: string;
  tag: string | null;
  band: [number, number];
  anchor: number;
  queryRange: [number, number];
};

export type RecommendedLessonProblem = {
  problem: Problem;
  tier: PracticeTier;
  inProgress: boolean;
};

const skillSpecById = new Map(
  SKILL_TREE_SPECS.map((spec) => [spec.topicId, spec]),
);
const catalogById = new Map(lessonCatalog.map((topic) => [topic.id, topic]));

function roundRating(value: number): number {
  return Math.round(value / 100) * 100;
}

/**
 * Computes the tag and difficulty window for recommending CF practice problems
 * for a given lesson topic, personalized to the user's current rating.
 */
export function lessonPracticeSpec(
  topicId: string,
  userRating?: number | null,
): LessonPracticeSpec {
  const skill = skillSpecById.get(topicId);
  const topic = catalogById.get(topicId);
  const tag = skill?.tag ?? topic?.tag ?? null;
  const band: [number, number] = skill?.ratingBand ?? [1000, 1900];

  const baseAnchor =
    userRating && Number.isFinite(userRating) && userRating >= 800
      ? Math.max(band[0], Math.min(band[1], roundRating(userRating)))
      : roundRating(band[0] + Math.min(300, (band[1] - band[0]) * 0.35));

  const queryMin = Math.max(800, Math.min(band[0], baseAnchor - 300));
  const queryMax = Math.min(3500, Math.max(band[1], baseAnchor + 400));

  return {
    topicId,
    tag,
    band,
    anchor: baseAnchor,
    queryRange: [queryMin, queryMax],
  };
}

/**
 * Picks a gradient set of classic CF problems (warmup -> target -> stretch),
 * excluding already-solved problems and supporting rotating batches ("换一批").
 */
export function pickLessonPracticeProblems(
  problems: Problem[],
  options: {
    anchor: number;
    band: [number, number];
    solvedIds?: Set<string>;
    inProgressIds?: Set<string>;
    batch?: number;
    count?: number;
  },
): RecommendedLessonProblem[] {
  const {
    anchor,
    band,
    solvedIds,
    inProgressIds,
    batch = 0,
    count = 4,
  } = options;

  const candidates = problems
    .filter((problem) => !solvedIds?.has(problem.id))
    .sort((a, b) => b.solvedCount - a.solvedCount || a.rating - b.rating);

  if (!candidates.length) return [];

  const warmupMin = Math.max(800, Math.min(band[0], anchor - 300));
  const warmupMax = Math.max(warmupMin, anchor - 100);
  const targetMin = Math.max(800, anchor - 100);
  const targetMax = Math.min(3500, anchor + 100);
  const stretchMin = Math.min(3500, anchor + 100);
  const stretchMax = Math.min(3500, Math.max(band[1], anchor + 400));

  const buckets: { tier: PracticeTier; pool: Problem[]; slots: number }[] = [
    {
      tier: "warmup",
      pool: candidates.filter(
        (p) => p.rating >= warmupMin && p.rating < warmupMax,
      ),
      slots: 1,
    },
    {
      tier: "target",
      pool: candidates.filter(
        (p) => p.rating >= targetMin && p.rating <= targetMax,
      ),
      slots: count >= 4 ? 2 : 1,
    },
    {
      tier: "stretch",
      pool: candidates.filter(
        (p) => p.rating > stretchMin && p.rating <= stretchMax,
      ),
      slots: 1,
    },
  ];

  const picked: RecommendedLessonProblem[] = [];
  const used = new Set<string>();

  for (const bucket of buckets) {
    if (!bucket.pool.length) continue;
    const startOffset = (batch * bucket.slots) % bucket.pool.length;
    let added = 0;
    for (
      let i = 0;
      i < bucket.pool.length && added < bucket.slots && picked.length < count;
      i++
    ) {
      const candidate = bucket.pool[(startOffset + i) % bucket.pool.length];
      if (used.has(candidate.id)) continue;
      used.add(candidate.id);
      picked.push({
        problem: candidate,
        tier: bucket.tier,
        inProgress: Boolean(inProgressIds?.has(candidate.id)),
      });
      added++;
    }
  }

  // Fallback fill from remaining candidates closest to anchor
  if (picked.length < count) {
    const remaining = candidates
      .filter((p) => !used.has(p.id))
      .sort(
        (a, b) =>
          Math.abs(a.rating - anchor) - Math.abs(b.rating - anchor) ||
          b.solvedCount - a.solvedCount,
      );
    const offset = remaining.length ? (batch * 2) % remaining.length : 0;
    for (let i = 0; i < remaining.length && picked.length < count; i++) {
      const candidate = remaining[(offset + i) % remaining.length];
      if (used.has(candidate.id)) continue;
      used.add(candidate.id);
      const tier: PracticeTier =
        candidate.rating < anchor
          ? "warmup"
          : candidate.rating > anchor + 100
            ? "stretch"
            : "target";
      picked.push({
        problem: candidate,
        tier,
        inProgress: Boolean(inProgressIds?.has(candidate.id)),
      });
    }
  }

  return picked.sort((a, b) => a.problem.rating - b.problem.rating);
}
