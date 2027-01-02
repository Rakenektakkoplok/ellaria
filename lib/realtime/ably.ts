import 'server-only'

function getAblyApiKey(): string {
  const apiKey = process.env.ABLY_API_KEY
  if (!apiKey) throw new Error('ABLY_API_KEY belum dikonfigurasi')
  return apiKey
}

export async function publishConversationEvent(
  conversationId: string,
  eventName: string,
  payload: Record<string, unknown>
) {
  if (!conversationId || !eventName) {
    throw new Error('Conversation dan event wajib diisi')
  }

  const apiKey = getAblyApiKey()
  const channel = `private-conversation:${conversationId}`
  const endpoint = `https://main.realtime.ably.net/channels/${encodeURIComponent(channel)}/messages?clientType=server`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(apiKey)}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ name: eventName, data: payload }),
    cache: 'no-store',
  })

  if (!response.ok) {
    // Do not include request headers or the API key in thrown errors/logs.
    throw new Error(`Ably publish failed with status ${response.status}`)
  }
}
