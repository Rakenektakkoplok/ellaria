'use client'

import { useState } from 'react'
import { Share2, Check } from 'lucide-react'

export default function ShareProfileButton({ username, iconOnly = false }: { username: string; iconOnly?: boolean }) {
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
    <button type="button" onClick={() => void shareProfile()} className={iconOnly ? 'flex h-10 w-10 items-center justify-center rounded-full border border-[#97A7D3]/35 bg-white/80 text-[#263653] transition hover:bg-[#97A7D3]/20' : 'inline-flex items-center gap-2 rounded-xl border border-[#97A7D3]/20 bg-white/75 px-3 py-2 text-xs font-semibold text-[#263653] transition hover:bg-[#97A7D3]/20'} aria-label={copied ? 'Tautan profil disalin' : 'Bagikan profil'} title={copied ? 'Tautan disalin' : 'Bagikan profil'}>
      {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
      {!iconOnly && (copied ? 'Tautan disalin' : 'Bagikan profil')}
    </button>
  )
}
