import { buildAbilityProfile, recommendProblems } from "../lib/ability-profile"
import type { RecommendationsResponse } from "../lib/api-types"
import type { LearnerMemory } from "../lib/learner-memory"
import {
  isLessonDeferred,
  isLessonMastered,
  lessonCatalog,
} from "../lib/lessons"
import { getBank } from "../lib/problem-bank"
import type { Session } from "../lib/types"
import type { XcpcProfile } from "../lib/xcpc-profile"
import { readCfSync } from "./cf-sync"
import { db } from "./database"
import { requireUser } from "./security"

export async function recommendations(request: Request) {
  const user = requireUser(request)
  const row = db
    .prepare(
      `SELECT users.cf_rating, users.learner_memory, users.xcpc_profile, training_data.payload
     FROM users LEFT JOIN training_data ON training_data.user_id = users.id
     WHERE users.id = ?`,
    )
    .get(user.id) as {
    cf_rating: number | null
    learner_memory: string
    xcpc_profile: string | null
    payload: string | null
  }
  const sessions: Session[] = JSON.parse(row.payload ?? "[]")
  const learnerMemory: LearnerMemory = JSON.parse(row.learner_memory)
  const xcpcProfile: XcpcProfile | null = JSON.parse(row.xcpc_profile ?? "null")
  const excludedIds = new Set(
    sessions
      .filter((session) => session.kind !== "assistant" && !session.lesson)
      .map((session) => session.problem.id),
  )
  for (const id of readCfSync(user.id)?.solvedIds ?? []) excludedIds.add(id)
  const activeTopics = new Set(
    sessions.flatMap((session) =>
      session.lesson &&
      !isLessonMastered(session.lesson) &&
      !isLessonDeferred(session.lesson)
        ? [session.lesson.topicId]
        : [],
    ),
  )
  const activeLessonTags = lessonCatalog.flatMap((topic) =>
    activeTopics.has(topic.id) && topic.tag ? [topic.tag] : [],
  )
  const bank = await getBank()
  const now = Date.now()
  const profile = buildAbilityProfile({
    sessions,
    cfRating: row.cf_rating,
    learnerMemory,
    xcpcProfile,
    now,
  })
  return Response.json(
    {
      profile,
      recommendations: recommendProblems(bank.problems, profile, excludedIds, {
        activeLessonTags,
      }),
      bankSource: bank.source,
      generatedAt: new Date(now).toISOString(),
    } satisfies RecommendationsResponse,
    { headers: { "Cache-Control": "private, no-store" } },
  )
}
