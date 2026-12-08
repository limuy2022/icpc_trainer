import assert from "node:assert/strict"
import { test } from "node:test"
import { transform } from "esbuild"
import { readFile } from "node:fs/promises"

const source = await readFile(
  new URL("../lib/wiki-reading-position.ts", import.meta.url),
  "utf8",
)
const { code } = await transform(source, { loader: "ts" })
const { saveWikiReadingPosition, wikiReadingPosition } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
)

test("restores OI Wiki scroll positions from individual history entries", () => {
  const hash = "#/lesson/lesson-dsu#merge"
  const history = {
    state: { otherState: true },
    replaceState(state) {
      this.state = state
    },
  }
  assert.equal(wikiReadingPosition(history, hash), undefined)

  saveWikiReadingPosition(history, hash, 480)
  const firstVisit = history.state
  assert.equal(firstVisit.otherState, true)
  assert.equal(
    wikiReadingPosition(history, "#/lesson/lesson-fenwick"),
    undefined,
  )
  assert.equal(
    wikiReadingPosition(history, "#/lesson/lesson-dsu#find"),
    undefined,
  )

  history.state = null
  saveWikiReadingPosition(history, hash, 0)
  assert.equal(wikiReadingPosition(history, hash), 0)

  history.state = firstVisit
  assert.equal(wikiReadingPosition(history, hash), 480)
})
