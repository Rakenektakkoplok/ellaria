'use client'

import { useState } from 'react'
import { Share2, Check } from 'lucide-react'

export default function ShareProfileButton({ username }: { username: string }) {
  const [copied, setCopied] = useState(false)

  async function shareProfile() {
    const url = `${window.location.origin}/profile/${encodeURIComponent(username)}`
    try {
      if (navigator.share) {
        await navigator.share({ title: `Profil @${username} di Ellaria`, url })
        return
      }
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      try {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        window.setTimeout(() => setCopied(false), 2200)
      } catch {
        setCopied(false)
      }
    }
  }

  return (
    <button type="button" onClick={() => void shareProfile()} className="inline-flex items-center gap-2 rounded-xl border border-[#B8CDE2]/20 bg-[#B8CDE2]/10 px-3 py-2 text-xs font-semibold text-[#DCE7F2] transition hover:bg-[#B8CDE2]/15" aria-label="Bagikan profil">
      {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
      {copied ? 'Tautan disalin' : 'Bagikan profil'}
    </button>
  )
}
