
'use client'

type AblyBrowserSdk = {
  createClient: (options: Record<string, unknown>) => unknown
}

declare global {
  interface Window {
    AblyPubSub?: AblyBrowserSdk
  }
}

let loadingPromise: Promise<AblyBrowserSdk> | null = null

export function loadAblyBrowserSdk(): Promise<AblyBrowserSdk> {
  if (typeof window === 'undefined') {
    return Promise.reject(
      new Error('Ably hanya dapat dimuat di browser.')
    )
  }

  if (window.AblyPubSub?.createClient) {
    return Promise.resolve(window.AblyPubSub!)
  }

  if (loadingPromise) {
    return loadingPromise
  }

  loadingPromise = new Promise<AblyBrowserSdk>((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>(
      'script[data-ellaria-ably-sdk]'
    )

    const cleanup = (element: HTMLScriptElement) => {
      element.removeEventListener('load', handleLoad)
      element.removeEventListener('error', handleError)
    }

    const handleLoad = () => {
      if (window.AblyPubSub?.createClient) {
        if (script) {
          script.dataset.ellariaAblyLoaded = 'true'
          cleanup(script)
        }

        resolve(window.AblyPubSub)
        return
      }

      if (script) cleanup(script)

      reject(
        new Error('SDK Ably v3 berhasil dimuat tetapi tidak tersedia.')
      )
    }

    const handleError = () => {
      if (script) {
        script.dataset.ellariaAblyFailed = 'true'
        cleanup(script)
      }

      reject(new Error('Gagal memuat SDK realtime.'))
    }

    if (script?.dataset.ellariaAblyLoaded === 'true') {
      reject(new Error('SDK Ably sudah dimuat tetapi tidak tersedia.'))
      return
    }

    if (script?.dataset.ellariaAblyFailed === 'true') {
      script.remove()
      script = null
    }

    const shouldAppend = !script

    if (!script) {
      script = document.createElement('script')
      script.src = 'https://cdn.ably.com/lib/ably.min-3.js'
      script.async = true
      script.dataset.ellariaAblySdk = 'true'
    }

    // Attach listeners before appending: a fast cached response must not beat them.
    script.addEventListener('load', handleLoad, { once: true })
    script.addEventListener('error', handleError, { once: true })

    if (shouldAppend) {
      document.head.appendChild(script)
    }

    if (window.AblyPubSub?.createClient) {
      handleLoad()
    }
  }).catch((error) => {
    loadingPromise = null
    throw error
  })

  return loadingPromise
}
    
