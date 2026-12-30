import { NextResponse } from 'next/server'
import { PaymentService } from '@/lib/payments/payment.service'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  try {
    const rawBody = await req.text()
    const contentType = req.headers.get('content-type')?.toLowerCase() || ''

    let payload: Record<string, unknown>
    if (contentType.includes('application/json')) {
      const parsed: unknown = JSON.parse(rawBody)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return new NextResponse('Invalid callback payload', { status: 400 })
      }
      payload = parsed as Record<string, unknown>
    } else {
      payload = Object.fromEntries(new URLSearchParams(rawBody).entries())
    }

    const signature = typeof payload.signature === 'string'
      ? payload.signature
      : ''

    const result = await PaymentService.processWebhook(
      'duitku',
      payload,
      signature
    )

    // Duitku expects an HTTP 200 response to acknowledge a handled callback.
    return new NextResponse(result.success ? 'SUCCESS' : result.message, {
      status: result.success ? 200 : 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  } catch (error) {
    console.error('Duitku webhook error:', error)
    const message = error instanceof Error ? error.message : 'Webhook error'
    const status = message.toLowerCase().includes('signature') ? 403 : 400
    return new NextResponse(status === 403 ? 'INVALID SIGNATURE' : 'CALLBACK FAILED', {
      status,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
}
