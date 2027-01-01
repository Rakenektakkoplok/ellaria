'use client'

import { useEffect } from 'react'

export default function ProfileViewTracker({ username }: { username: string }) {
  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/profile/views/${encodeURIComponent(username)}`, {
      method: 'POST',
      cache: 'no-store',
      signal: controller.signal,
    }).catch(() => undefined)
    return () => controller.abort()
  }, [username])

  return null
}
