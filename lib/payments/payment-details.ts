export type PaymentCheckoutDetails = {
  instructions?: string
  paymentUrl?: string
  qrImage?: string
}

export function parsePaymentCheckoutDetails(
  value: string | null | undefined
): PaymentCheckoutDetails {
  if (!value) return {}

  try {
    const parsed: unknown = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }

    const data = parsed as Record<string, unknown>
    return {
      instructions:
        typeof data.instructions === 'string'
          ? data.instructions
          : undefined,
      paymentUrl:
        typeof data.paymentUrl === 'string'
          ? data.paymentUrl
          : typeof data.checkoutUrl === 'string'
            ? data.checkoutUrl
            : undefined,
      qrImage:
        typeof data.qrImage === 'string'
          ? data.qrImage
          : typeof data.qrUrl === 'string'
            ? data.qrUrl
            : undefined,
    }
  } catch {
    return {}
  }
}
