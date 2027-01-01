
'use client'

import React, { useCallback, useEffect, useId, useState } from 'react'
import { Flag, Loader2, X } from 'lucide-react'

type ReportSeriesButtonProps = {
  seriesId: string
  seriesTitle: string
}

const REPORT_REASONS = [
  'Plagiarisme',
  'Pelanggaran hak cipta',
  'Konten tidak pantas',
  'Spam atau promosi',
  'Informasi karya menyesatkan',
  'Alasan lainnya',
] as const

type ReportReasonOption = (typeof REPORT_REASONS)[number]

const MIN_REASON_LENGTH = 3
const MAX_REASON_LENGTH = 500

export default function ReportSeriesButton({
  seriesId,
  seriesTitle,
}: ReportSeriesButtonProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [selectedReason, setSelectedReason] =
    useState<ReportReasonOption>('Plagiarisme')
  const [customReason, setCustomReason] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  const titleId = useId()
  const customReasonId = useId()

  const isOtherReason = selectedReason === 'Alasan lainnya'

  const effectiveReason = (
    isOtherReason ? customReason : selectedReason
  ).trim()

  const handleClose = useCallback(() => {
    if (isSubmitting) return

    setIsOpen(false)
    setFeedback(null)
  }, [isSubmitting])

  useEffect(() => {
    if (!isOpen) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        handleClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [isOpen, isSubmitting, handleClose])

  function handleOpen() {
    setFeedback(null)
    setIsOpen(true)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (isSubmitting) return

    if (
      effectiveReason.length < MIN_REASON_LENGTH ||
      effectiveReason.length > MAX_REASON_LENGTH
    ) {
      setFeedback({
        type: 'error',
        message: `Alasan laporan harus terdiri dari ${MIN_REASON_LENGTH} hingga ${MAX_REASON_LENGTH} karakter.`,
      })
      return
    }

    setIsSubmitting(true)
    setFeedback(null)

    try {
      const response = await fetch('/api/series/report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          seriesId,
          reason: effectiveReason,
        }),
      })

      let data: { message?: string } | null = null

      try {
        data = await response.json()
      } catch {
        data = null
      }

      if (response.status === 201) {
        setSelectedReason('Plagiarisme')
        setCustomReason('')

        setFeedback({
          type: 'success',
          message:
            data?.message ||
            'Laporan karya berhasil dikirim. Terima kasih atas bantuan Anda.',
        })

        setIsOpen(false)
        return
      }

      if (response.status === 401) {
        setFeedback({
          type: 'error',
          message:
            data?.message ||
            'Silakan login terlebih dahulu untuk melaporkan karya.',
        })
        return
      }

      if (response.status === 403) {
        setFeedback({
          type: 'error',
          message: data?.message || 'Akun Anda belum dapat mengirim laporan.',
        })
        return
      }

      if (response.status === 404) {
        setFeedback({
          type: 'error',
          message: data?.message || 'Karya tidak ditemukan.',
        })
        return
      }

      if (response.status === 409) {
        setFeedback({
          type: 'error',
          message:
            data?.message ||
            'Anda sudah memiliki laporan yang masih diproses untuk karya ini.',
        })
        return
      }

      setFeedback({
        type: 'error',
        message:
          data?.message ||
          'Gagal mengirim laporan. Silakan coba beberapa saat lagi.',
      })
    } catch {
      setFeedback({
        type: 'error',
        message: 'Terjadi kesalahan jaringan saat mengirim laporan.',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className="mx-auto flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#97A7D3]/55 bg-gradient-to-br from-white/90 to-[#97A7D3]/35 px-4 text-sm font-semibold text-[#263653] shadow-[inset_0_1px_0_rgba(255,255,255,.9),0_4px_14px_rgba(38,54,83,.08)] transition hover:border-[#7188bd] hover:from-white hover:to-[#97A7D3]/45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7188bd]"
      >
        <Flag
          className="h-4 w-4 text-[#526895]"
          aria-hidden="true"
        />
        <span>Laporkan Karya</span>
      </button>

      {feedback && !isOpen && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-2.5 rounded-xl border px-3 py-2.5 text-xs leading-5 ${
            feedback.type === 'success'
              ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
              : 'border-red-400/30 bg-red-500/10 text-red-200'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {isOpen && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center overflow-y-auto overscroll-contain bg-[#17243a]/65 p-4 backdrop-blur-md [padding-top:max(1rem,env(safe-area-inset-top))] [padding-bottom:max(1rem,env(safe-area-inset-bottom))]"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              handleClose()
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="relative my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-[#97A7D3]/55 bg-[linear-gradient(145deg,rgba(248,250,252,.98),rgba(223,230,233,.98))] p-5 text-[#263653] shadow-[0_24px_80px_rgba(15,27,48,.35)] backdrop-blur-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Flag
                    className="h-4 w-4 shrink-0 text-[#9CC8E8]"
                    aria-hidden="true"
                  />
                  <h2
                    id={titleId}
                    className="text-base font-bold text-[#263653] sm:text-lg"
                  >
                    Laporkan Karya
                  </h2>
                </div>

                <p className="mt-1 truncate text-xs text-[#607092] sm:text-sm">
                  {seriesTitle}
                </p>
              </div>

              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                aria-label="Tutup modal laporan"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#97A7D3]/40 bg-white/70 text-[#52658b] transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7188bd]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <fieldset className="space-y-2" disabled={isSubmitting}>
                <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#52658b]">
                  Pilih Alasan Laporan
                </legend>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {REPORT_REASONS.map((reasonOption) => {
                    const checked = selectedReason === reasonOption

                    return (
                      <label
                        key={reasonOption}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition sm:text-sm ${
                          checked
                            ? 'border-[#7188bd]/65 bg-[#97A7D3]/25 text-[#263653]'
                            : 'border-[#97A7D3]/35 bg-white/65 text-[#52658b] hover:border-[#7188bd]/60 hover:text-[#263653]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="reportReason"
                          value={reasonOption}
                          checked={checked}
                          onChange={() => {
                            setSelectedReason(reasonOption)
                            setFeedback(null)
                          }}
                          className="h-4 w-4 accent-[#7188bd] focus:ring-2 focus:ring-[#7188bd]"
                        />

                        <span className="leading-snug">
                          {reasonOption}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>

              {isOtherReason && (
                <div className="space-y-1.5">
                  <label
                    htmlFor={customReasonId}
                    className="block text-xs font-semibold uppercase tracking-wide text-[#52658b]"
                  >
                    Penjelasan Alasan
                  </label>

                  <textarea
                    id={customReasonId}
                    name="customReason"
                    rows={4}
                    maxLength={MAX_REASON_LENGTH}
                    value={customReason}
                    disabled={isSubmitting}
                    onChange={(event) => {
                      setCustomReason(event.target.value)
                      setFeedback(null)
                    }}
                    placeholder="Jelaskan detail laporan Anda..."
                    className="w-full rounded-xl border border-[#97A7D3]/45 bg-white/80 px-3.5 py-2.5 text-sm text-[#263653] placeholder:text-[#7180a0] transition focus:border-[#9CC8E8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7188bd] disabled:cursor-not-allowed disabled:opacity-50"
                  />

                  <div className="flex items-center justify-between text-xs text-[#607092]">
                    <span>Minimal {MIN_REASON_LENGTH} karakter</span>
                    <span>
                      {customReason.length}/{MAX_REASON_LENGTH}
                    </span>
                  </div>
                </div>
              )}

              {feedback && (
                <div
                  role="alert"
                  aria-live="assertive"
                  className={`rounded-xl border px-3 py-2.5 text-xs leading-5 sm:text-sm ${
                    feedback.type === 'success'
                      ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                      : 'border-red-400/30 bg-red-500/10 text-red-200'
                  }`}
                >
                  {feedback.message}
                </div>
              )}

              <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={isSubmitting}
                  className="flex h-10 w-full items-center justify-center rounded-xl border border-[#97A7D3]/40 bg-white/70 px-4 text-xs font-semibold text-[#52658b] transition hover:bg-white hover:text-[#263653] disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7188bd] sm:w-auto"
                >
                  Batal
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  aria-busy={isSubmitting}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#7188bd]/45 bg-gradient-to-r from-[#DFE6E9] to-[#97A7D3] px-5 text-xs font-bold text-[#263653] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7188bd] sm:w-auto"
                >
                  {isSubmitting && (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  )}

                  <span>
                    {isSubmitting ? 'Mengirim...' : 'Kirim Laporan'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
    
