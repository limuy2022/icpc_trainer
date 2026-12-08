import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { build } from "esbuild";

const dir = await mkdtemp(join(tmpdir(), "icpc-skill-tree-"));
after(() => rm(dir, { recursive: true, force: true }));

const skillOut = join(dir, "skill-tree.mjs");
const lessonsOut = join(dir, "lessons.mjs");

await Promise.all([
  build({
    entryPoints: ["lib/skill-tree.ts"],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: skillOut,
  }),
  build({
    entryPoints: ["lib/lessons.ts"],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: lessonsOut,
  }),
]);

const { buildSkillTree, SKILL_TREE_SPECS } = await import(skillOut);
const { lessonCatalog, setLessonMastered } = await import(lessonsOut);

test("every skill tree node references a valid lessonCatalog topic and forms a DAG", () => {
  const catalogIds = new Set(lessonCatalog.map((topic) => topic.id));
  const specIds = new Set(SKILL_TREE_SPECS.map((spec) => spec.topicId));
  const seen = new Set();

  for (const spec of SKILL_TREE_SPECS) {
    assert.ok(
      catalogIds.has(spec.topicId),
      `Missing lessonCatalog entry for ${spec.topicId}`,
    );
    for (const prereq of spec.prerequisites) {
      assert.ok(
        specIds.has(prereq),
        `Unknown prerequisite ${prereq} for ${spec.topicId}`,
      );
      assert.ok(
        seen.has(prereq),
        `Skill tree must be topologically ordered: ${prereq} should precede ${spec.topicId}`,
      );
    }
    seen.add(spec.topicId);
  }
});

test("fresh learner sees root nodes as frontier and deeper nodes as locked", () => {
  const tree = buildSkillTree([], null);
  assert.equal(tree.summary.lit, 0);
  const byId = new Map(tree.nodes.map((node) => [node.topicId, node]));

  assert.equal(byId.get("prefix")?.status, "frontier");
  assert.equal(byId.get("binary-search")?.status, "frontier");
  assert.equal(byId.get("seg")?.status, "locked");
  assert.equal(byId.get("persistent-seg")?.status, "locked");
});

test("mastering a root lesson lights it up and extends frontier ring to its children", () => {
  const sessions = setLessonMastered([], "prefix", true);
  const tree = buildSkillTree(sessions, null);
  const byId = new Map(tree.nodes.map((node) => [node.topicId, node]));
  const edgeById = new Map(tree.edges.map((edge) => [edge.id, edge]));

  assert.equal(byId.get("prefix")?.status, "mastered");
  assert.equal(byId.get("prefix")?.lit, true);
  // Direct children become frontier gray nodes
  assert.equal(byId.get("seg")?.status, "frontier");
  assert.equal(byId.get("wiki-misc_two-pointer")?.status, "frontier");
  assert.equal(byId.get("kmp")?.status, "frontier");
  // Two hops away stays locked
  assert.equal(byId.get("persistent-seg")?.status, "locked");
  // Edge from lit parent to frontier child is marked frontier
  assert.equal(edgeById.get("prefix->seg")?.kind, "frontier");

  // Mastering seg too lights the edge between prefix and seg as active, and unlocks persistent-seg as frontier
  const sessions2 = setLessonMastered(sessions, "seg", true);
  const tree2 = buildSkillTree(sessions2, null);
  const byId2 = new Map(tree2.nodes.map((node) => [node.topicId, node]));
  const edgeById2 = new Map(tree2.edges.map((edge) => [edge.id, edge]));

  assert.equal(byId2.get("seg")?.status, "mastered");
  assert.equal(edgeById2.get("prefix->seg")?.kind, "active");
  assert.equal(byId2.get("persistent-seg")?.status, "frontier");
});

test("ability profile integrates problem stats without falsely mastering high-rating shared tags", () => {
  const profile = {
    targetRating: 1500,
    estimatedLevel: 1400,
    sources: ["training"],
    learningSuggestions: [],
    consolidationSuggestions: [],
    topics: [
      {
        tag: "data structures",
        label: "数据结构",
        status: "proficient",
        confidence: "high",
        score: 82,
        attempts: 6,
        solved: 5,
        independent: 4,
        assisted: 1,
        review: 0,
        avgHints: 0.2,
        avgSolvedRating: 1500,
        lastPracticedAt: "2026-12-01T00:00:00Z",
        daysSinceLastPractice: 7,
        decayRisk: 0.1,
        selfAssessment: null,
      },
      {
        tag: "binary search",
        label: "二分",
        status: "stale",
        confidence: "medium",
        score: 68,
        attempts: 4,
        solved: 3,
        independent: 2,
        assisted: 1,
        review: 0,
        avgHints: 0.5,
        avgSolvedRating: 1400,
        lastPracticedAt: "2026-09-01T00:00:00Z",
        daysSinceLastPractice: 98,
        decayRisk: 0.85,
        selfAssessment: null,
      },
    ],
  };

  let sessions = setLessonMastered([], "prefix", true);
  sessions = setLessonMastered(sessions, "binary-search", true);

  const tree = buildSkillTree(sessions, profile);
  const byId = new Map(tree.nodes.map((node) => [node.topicId, node]));

  // avgSolvedRating 1500 satisfies seg's ratingBand [1600, 2500] (1600 - 100 = 1500) and prereq prefix is lit
  assert.equal(byId.get("seg")?.status, "mastered");
  assert.equal(byId.get("seg")?.solved, 5);
  assert.equal(byId.get("seg")?.independentRate, 80);

  // persistent-seg has ratingBand [2100, 3100], so 1500 rating must NOT mark it mastered — only frontier!
  assert.equal(byId.get("persistent-seg")?.status, "frontier");

  // binary-search is lessonMastered but stale in practice -> needs-review
  assert.equal(byId.get("binary-search")?.status, "needs-review");
  assert.equal(byId.get("binary-search")?.lit, true);
});
