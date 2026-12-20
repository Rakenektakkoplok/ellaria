import type { GroupInfo } from './types'

const endpoint = (id: string) => `/api/messages/conversations/${encodeURIComponent(id)}/group`

async function read<T>(response: Response): Promise<T> {
  const result = await response.json()
  if (!response.ok || !result.success) {
    throw new Error(result.message || 'Permintaan grup gagal.')
  }
  return result.data as T
}

export async function fetchGroup(id: string) {
  return read<GroupInfo>(await fetch(endpoint(id), { cache: 'no-store' }))
}

export async function updateGroup(id: string, method: 'PATCH' | 'POST' | 'DELETE', payload: Record<string, unknown>) {
  return read<{ groupName?: string; members?: GroupInfo['members']; memberCount?: number }>(
    await fetch(endpoint(id), {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  )
}

export async function createGroup(name: string, usernames: string[]) {
  return read<{ id: string }>(await fetch('/api/messages/groups', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, usernames }),
  }))
}
