
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Flame } from 'lucide-react'

type StreakPromptData = {
  type: 'BUILD_STREAK' | 'KEEP_STREAK'
  message: string
}

type StreakState = {
  currentStreak: number
  isActive: boolean
}

type Props = {
  conversationId: string
  refreshKey?: number
}

export default function StreakPrompt({
  conversationId,
  refreshKey = 0,
}: Props) {
  const [prompt, setPrompt] = useState<StreakPromptData | null>(null)
  const [streak, setStreak] = useState<StreakState>({ currentStreak: 0, isActive: false })
  const [loading, setLoading] = useState(true)

  const loadPrompt = useCallback(async () => {
    if (!conversationId) return

    try {
      const response = await fetch(
        `/api/messages/conversations/${encodeURIComponent(conversationId)}/streak`,
        { cache: 'no-store' }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Streak gagal dimuat')
      }

      setPrompt(result.data?.prompt ?? null)
      setStreak({
        currentStreak: Number(result.data?.currentStreak) || 0,
        isActive: Boolean(result.data?.isActive),
      })
    } catch (error) {
      console.error('STREAK_PROMPT_ERROR:', error)
    } finally {
      setLoading(false)
    }
  }, [conversationId])

  useEffect(() => {
    void loadPrompt()
  }, [loadPrompt, refreshKey])

  if (loading || (!streak.isActive && !prompt)) return null

  return (
    <div
      role="status"
      className={`mx-auto mb-4 flex max-w-md items-center gap-2 rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed ${
        streak.isActive
          ? 'border-orange-300/15 bg-orange-300/[0.07] text-orange-100/85'
          : 'border-rose-200/10 bg-rose-200/[0.045] text-rose-100/75'
      }`}
    >
      <Flame size={14} className="shrink-0 text-orange-300" />
      <span className="min-w-0 flex-1">
        {streak.isActive
          ? `Streak kalian ${streak.currentStreak} hari.`
          : prompt?.message}
        {streak.isActive && prompt?.type === 'KEEP_STREAK' ? ` ${prompt.message}` : ''}
      </span>
    </div>
  )
}
    
