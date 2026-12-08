"use client"
import { t as ui, useLocale } from "@/lib/locale"
import { useRef, useState } from "react"
import { api } from "@/lib/api-client"
import { isValidCfHandle, type CfSyncData } from "@/lib/cf-sync"
import { ratingRange } from "@/lib/rating-range"

export default function RatingForm({
  rating,
  cfSync,
  onSync,
  onSaved,
}: {
  rating: number | null
  cfSync: CfSyncData | null
  onSync: (result: {
    cfSync: CfSyncData | null
    cfRating: number | null
  }) => void
  onSaved: (rating: number | null) => void
}) {
  const locale = useLocale()
  const ratingInput = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(rating == null ? "" : String(rating))
  const [handleInput, setHandleInput] = useState(cfSync?.handle ?? "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const handle = handleInput.trim()
  const autoRating = cfSync != null && cfSync.syncRating !== false
  const parsed = value.trim() === "" ? null : Number(value)
  const valid =
    parsed === null ||
    (Number.isInteger(parsed) && parsed >= 0 && parsed <= 5000)
  const range = ratingRange(autoRating ? rating : valid ? parsed : null)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError("")
    try {
      await action()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function update(
    method: "POST" | "PATCH" | "DELETE",
    preferences?: {
      autoSync?: boolean
      syncRating?: boolean
    },
  ) {
    return run(async () => {
      const result = await api<{
        cfSync: CfSyncData | null
        cfRating: number | null
      }>("/api/cf-sync", {
        method,
        body: method === "POST" ? { handle } : preferences,
      })
      if (method !== "PATCH") setHandleInput(result.cfSync?.handle ?? "")
      if (
        method === "POST" ||
        (method === "PATCH" && preferences?.syncRating !== undefined)
      )
        setValue(result.cfRating == null ? "" : String(result.cfRating))
      onSync(result)
    })
  }

  async function overrideRating() {
    if (await update("PATCH", { syncRating: false })) {
      requestAnimationFrame(() => ratingInput.current?.focus())
    }
  }

  return (
    <section className="account-form">
      <h2>{ui("Codeforces 账号绑定与等级分")}</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy && isValidCfHandle(handle)) void update("POST")
        }}
      >
        <p>{ui("从最近 1500 条公开提交中导入已通过的题目。")}</p>
        <label>
          {ui("Codeforces 用户名")}
          <input
            autoComplete="off"
            spellCheck={false}
            maxLength={32}
            value={handleInput}
            onChange={(event) => setHandleInput(event.target.value)}
            disabled={busy}
          />
        </label>
        <div className="cf-account-actions">
          <button
            className="primary"
            disabled={busy || !isValidCfHandle(handle)}
          >
            {ui(cfSync?.handle === handle ? "立即同步" : "绑定并同步")}
          </button>
          {cfSync && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => void update("DELETE")}
            >
              {ui("解除绑定")}
            </button>
          )}
        </div>
      </form>
      {cfSync && (
        <>
          <div className="rating-preview" role="status">
            {ui("@{0} · 已同步 {1} 题", [cfSync.handle, cfSync.totalSolved])}
            {" · "}
            {ui(
              cfSync.autoSync === false
                ? "后台自动同步已关闭"
                : "后台自动同步中",
            )}
            <small>
              {ui("上次同步：{0}", [
                new Date(cfSync.syncedAt).toLocaleString(locale),
              ])}
            </small>
            {cfSync.lastError && (
              <small>{ui("上次同步失败：{0}", [ui(cfSync.lastError)])}</small>
            )}
          </div>
          <div className="cf-account-preferences">
            <label>
              {ui("后台定时自动同步")}
              <input
                type="checkbox"
                role="switch"
                checked={cfSync.autoSync !== false}
                disabled={busy}
                onChange={(event) =>
                  void update("PATCH", { autoSync: event.target.checked })
                }
              />
            </label>
            <label>
              {ui("自动同步 CF 等级分")}
              <input
                type="checkbox"
                role="switch"
                checked={autoRating}
                disabled={busy}
                onChange={(event) =>
                  void update("PATCH", { syncRating: event.target.checked })
                }
              />
            </label>
          </div>
        </>
      )}
      {autoRating ? (
        <div className="cf-account-actions">
          <span>
            {cfSync?.syncedRating === undefined
              ? ui("等待同步 CF 等级分")
              : cfSync.syncedRating === null
                ? ui("Codeforces 暂无等级分")
                : ui("自动同步的 CF 等级分：{0}", [cfSync.syncedRating])}
          </span>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void overrideRating()}
          >
            {ui("手动覆盖等级分")}
          </button>
        </div>
      ) : (
        <form
          id="cf-manual-rating"
          onSubmit={(event) => {
            event.preventDefault()
            if (busy || !valid) return
            void run(async () => {
              const data = await api<{ cfRating: number | null }>(
                "/api/profile",
                {
                  method: "PATCH",
                  body: { cfRating: parsed },
                },
              )
              onSaved(data.cfRating)
            })
          }}
        >
          <label>
            {ui("个人等级分")}
            <input
              ref={ratingInput}
              aria-label={ui("个人 CF 等级分")}
              type="number"
              inputMode="numeric"
              min={0}
              max={5000}
              step={1}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={ui("例如 1600")}
              disabled={busy}
            />
          </label>
        </form>
      )}
      <div className="rating-preview">
        {autoRating || valid
          ? ui("默认题目难度：{0}–{1}", [range.min, range.max])
          : ui("请输入有效的整数等级分")}
        <small>
          {ui("题库范围为 800–3500，超出部分按边界截取；留空使用 1400–1800。")}
        </small>
      </div>
      {!autoRating && (
        <button
          form="cf-manual-rating"
          className="primary"
          disabled={busy || !valid}
        >
          {ui("保存并应用预设")}
        </button>
      )}
      {busy && <small role="status">{ui("正在保存…")}</small>}
      {error && (
        <div className="form-error" role="alert">
          {ui(error)}
        </div>
      )}
    </section>
  )
}
