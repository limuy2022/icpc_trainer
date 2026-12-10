"use client"

import { ChevronDown, Languages } from "lucide-react"
import { setLocale, t as ui, useLocale } from "@/lib/locale"

export default function LanguageSwitch() {
  const locale = useLocale()
  return (
    <label className="appearance-pill" title={ui("界面语言")}>
      <Languages size={16} aria-hidden="true" />
      <select
        aria-label={ui("界面语言")}
        value={locale}
        onChange={(event) => setLocale(event.target.value as "zh-CN" | "en")}
      >
        <option value="zh-CN" lang="zh-CN">简体中文</option>
        <option value="en" lang="en">English</option>
      </select>
      <ChevronDown size={12} className="appearance-chevron" aria-hidden="true" />
    </label>
  )
}
