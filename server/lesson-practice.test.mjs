import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { build } from "esbuild";

const dir = await mkdtemp(join(tmpdir(), "icpc-lesson-practice-"));
after(() => rm(dir, { recursive: true, force: true }));

const outfile = join(dir, "lesson-practice.mjs");
await build({
  entryPoints: ["lib/lesson-practice.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile,
});

const { lessonPracticeSpec, pickLessonPracticeProblems } =
  await import(outfile);

function makeProblem(id, rating, solvedCount, tags = ["binary search"]) {
  return {
    id,
    contestId: Number(id.slice(0, -1)) || 1000,
    index: id.slice(-1),
    name: `Problem ${id}`,
    rating,
    tags,
    solvedCount,
  };
}

test("lessonPracticeSpec clamps user rating into the topic band", () => {
  const segLow = lessonPracticeSpec("seg", 1100);
  assert.equal(segLow.tag, "data structures");
  assert.equal(segLow.anchor, 1600);
  assert.deepEqual(segLow.band, [1600, 2500]);

  const binMid = lessonPracticeSpec("binary-search", 1460);
  assert.equal(binMid.tag, "binary search");
  assert.equal(binMid.anchor, 1500);
});

test("pickLessonPracticeProblems selects warmup/target/stretch gradient, excludes solved, marks in-progress, and rotates batches", () => {
  const pool = [
    makeProblem("1001A", 1200, 20000),
    makeProblem("1002A", 1200, 15000),
    makeProblem("1003B", 1400, 18000),
    makeProblem("1004B", 1500, 17000),
    makeProblem("1005B", 1500, 14000),
    makeProblem("1006B", 1500, 12000),
    makeProblem("1007C", 1700, 11000),
    makeProblem("1008C", 1800, 9000),
  ];

  const solvedIds = new Set(["1001A"]);
  const inProgressIds = new Set(["1004B"]);

  const batch0 = pickLessonPracticeProblems(pool, {
    anchor: 1500,
    band: [900, 1800],
    solvedIds,
    inProgressIds,
    batch: 0,
    count: 4,
  });

  assert.equal(batch0.length, 4);
  assert.ok(!batch0.some((item) => item.problem.id === "1001A"));
  assert.deepEqual(
    batch0.map((item) => item.tier),
    ["warmup", "target", "target", "stretch"],
  );
  assert.equal(batch0[0].problem.id, "1002A");
  assert.equal(
    batch0.find((item) => item.problem.id === "1004B")?.inProgress,
    true,
  );
  assert.equal(batch0[3].problem.id, "1007C");

  const batch1 = pickLessonPracticeProblems(pool, {
    anchor: 1500,
    band: [900, 1800],
    solvedIds,
    inProgressIds,
    batch: 1,
    count: 4,
  });
  assert.equal(batch1.length, 4);
  assert.notDeepEqual(
    batch0.map((item) => item.problem.id),
    batch1.map((item) => item.problem.id),
  );
});
