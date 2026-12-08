import type { Session } from "./types"

export const takeawayTemplate =
  "遇到［题型或现象］时，先尝试［可复用的观察或方法］。用［边界情况或小例子］检验这个想法。"

const insight =
  /^(?:关键(?:观察|结论|性质|思路)|核心(?:观察|结论|思路)|可迁移(?:的观察)?|观察|总结|结论|复盘|takeaway|key (?:insight|observation|idea)|summary|in short)(?:\s*[:：]\s*|\s*$)/i
const realization =
  /^(?:我(?:才|终于|现在)?(?:意识到|发现|明白了|想通了|学到)|原来|(?:I (?:realized|noticed|learned|figured out)(?: that)?))\s*[:：,，]?\s*/i
const reusable =
  /(?:遇到|尝试|可以|只需|先.+再|通过|转化为|等价于|不变量|\b(?:try|when|if|use|can|instead|invariant|equivalent)\b)/i

function candidateLines(text: string) {
  return text
    .replace(
      /^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[ \t]*\r?$|(?![\s\S]))/gm,
      "",
    )
    .replace(/\$\$[\s\S]*?\$\$/g, "")
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*(?:#{1,6}\s+|>\s*|[-+*]\s+|\d+[.)]\s+)+/, "")
        .replace(/!?\[([^\]]*)\]\([^)]+\)/g, "$1")
        .replace(/\*\*|__|~~|`+/g, "")
        .trim(),
    )
}

export function extractTakeaway(
  { messages, notes }: Pick<Session, "messages" | "notes">,
  fallback = takeawayTemplate,
) {
  let best = { score: 0, text: fallback }
  const sources = [{ role: "notes", content: notes }, ...messages].reverse()
  for (const { role, content } of sources) {
    let underInsightHeading = false
    for (const line of candidateLines(content)) {
      if (!line) continue
      const marked = insight.test(line)
      const realized = role !== "assistant" && realization.test(line)
      const statement = line.replace(insight, "").replace(realization, "")
      if (!statement) {
        underInsightHeading = marked
        continue
      }
      const score = realized
        ? 4
        : marked || underInsightHeading
          ? 3
          : role === "notes"
            ? 2
            : role === "assistant" && reusable.test(statement)
              ? 1
              : 0
      underInsightHeading = false
      if (score <= best.score || /^[|<]/.test(statement)) continue
      const sentences =
        statement.match(/.+?(?:[。！？!?]+|\.(?=\s|$)|$)/g) ?? []
      const draft = sentences
        .map((sentence) => sentence.trim())
        .filter((sentence) => sentence.length >= 6 && !/[？?]/.test(sentence))
        .slice(0, 2)
        .join(/[\u3400-\u9fff]/.test(statement) ? "" : " ")
      if (draft && draft.length <= 240) {
        const sentenceCase = draft[0].toUpperCase() + draft.slice(1)
        best = {
          score,
          text: /[。.!！]$/.test(draft)
            ? sentenceCase
            : sentenceCase + (/[\u3400-\u9fff]/.test(draft) ? "。" : "."),
        }
      }
    }
  }
  return best.text
}
