import type { TopicAbility } from "./ability-profile"
import type { Session } from "./types"

export type HistoryOutcome = "all" | Exclude<Session["outcome"], "training">

export function filterHistorySessions(
  sessions: Session[],
  query: string,
  outcome: HistoryOutcome,
  takeawaysOnly = false,
) {
  const term = query.trim().toLowerCase()
  return sessions.filter(
    (session) =>
      (outcome === "all" || session.outcome === outcome) &&
      (!takeawaysOnly ||
        (typeof session.takeaway === "string" &&
          Boolean(session.takeaway.trim()))) &&
      (!term ||
        [
          session.problem.id,
          session.problem.name,
          session.takeaway,
          session.notes,
        ].some(
          (field) =>
            typeof field === "string" && field.toLowerCase().includes(term),
        )),
  )
}

export function sortAbilityTopics(
  topics: TopicAbility[],
  hideUnexplored: boolean,
  sort: "mastery" | "recent",
) {
  return topics
    .filter((topic) => !hideUnexplored || topic.status !== "unexplored")
    .sort((a, b) => {
      if (sort === "recent") {
        return (
          (a.daysSinceLastPractice ?? Infinity) -
            (b.daysSinceLastPractice ?? Infinity) || b.score - a.score
        )
      }
      return b.score - a.score
    })
}
