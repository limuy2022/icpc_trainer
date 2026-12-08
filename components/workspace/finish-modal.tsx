"use client"
import { t as ui } from "@/lib/locale"
import { useState } from "react"
import {
  bottleneckLabels,
  bottleneckTags,
  normalizeBottlenecks,
} from "@/lib/bottlenecks"
import { extractTakeaway, takeawayTemplate } from "@/lib/takeaway-extract"
import type { BottleneckTag, Session } from "@/lib/types"
import Modal from "./modal"
import ElapsedClock from "./elapsed-clock"
import { CheckCircle2, Flag } from "lucide-react"

/** End-of-training modal: records the self-marked outcome and a transferable takeaway. */
export default function FinishModal({
  session,
  takeaway,
  setTakeaway,
  complete,
  onClose,
}: {
  session: Session
  takeaway: string
  setTakeaway: (value: string) => void
  complete: (outcome: Session["outcome"], bottlenecks: BottleneckTag[]) => void
  onClose: () => void
}) {
  const [bottlenecks, setBottlenecks] = useState(
    () => normalizeBottlenecks(session.bottlenecks) ?? [],
  )
  return (
    <Modal label={ui("记录训练结果")} onClose={onClose}>
      <span className="modal-icon">
        <Flag size={25} />
      </span>
      <h2>{ui("这次思考，带走什么？")}</h2>
      <p>
        {session.blindBox ? ui("盲盒挑战") : session.problem.id} ·{" "}
        <ElapsedClock
          elapsedBase={session.elapsed}
          startedAt={session.startedAt}
        />{" "}
        {session.hints === 4
          ? ui("查看过完整解法")
          : ui("使用至 {0} 级提示", [session.hints])}
        {ui("。训练结果由你标记，不代表 CF 已通过。")}
      </p>
      <fieldset className="finish-bottlenecks">
        <legend>{ui("这次卡在哪里？（可多选）")}</legend>
        <div className="bottleneck-chips">
          {bottleneckTags.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-pressed={bottlenecks.includes(tag)}
              onClick={() =>
                setBottlenecks((previous) =>
                  previous.includes(tag)
                    ? previous.filter((item) => item !== tag)
                    : [...previous, tag],
                )
              }
            >
              {ui(bottleneckLabels[tag])}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="takeaway-heading">
        <label htmlFor="finish-takeaway">{ui("一句可以迁移的观察")}</label>
        <button
          type="button"
          className="secondary"
          onClick={() =>
            setTakeaway(extractTakeaway(session, ui(takeawayTemplate)))
          }
        >
          {ui("从对话提炼观察")}
        </button>
      </div>
      <textarea
        id="finish-takeaway"
        rows={4}
        value={takeaway}
        onChange={(e) => setTakeaway(e.target.value)}
        placeholder={ui("比如：遇到拆分很难维护时，试着把操作顺序倒过来。")}
      />
      <div className="finish-options">
        <button
          className="primary"
          onClick={() =>
            complete(session.hints ? "assisted" : "independent", bottlenecks)
          }
        >
          <CheckCircle2 size={16} />
          {session.hints ? ui("提示后解出") : ui("独立解出")}
        </button>
        <button
          className="secondary"
          onClick={() => complete("review", bottlenecks)}
        >
          {ui("还没走通，待重练")}
        </button>
      </div>
    </Modal>
  )
}
