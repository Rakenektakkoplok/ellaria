
'use client'

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import SeriesReviewReactions from './SeriesReviewReactions'
import {
  AlertTriangle,
  CornerDownRight,
  Eye,
  EyeOff,
  Flag,
  Heart,
  Loader2,
  MessageCircle,
  Pencil,
  Send,
  Trash2,
  X,
  Check,
} from 'lucide-react'

type ReviewUser = {
  id: string
  username: string
  displayName?: string | null
  avatar?: string | null
  role?: string
  level?: number
}

type ReviewReply = {
  id: string
  content: string
  createdAt: string
  user: ReviewUser
}

type Review = {
  id: string
  content: string
  createdAt: string
  isSpoiler?: boolean
  user: ReviewUser
  likes: { userId: string }[]
  replies: ReviewReply[]
}

type Props = {
  seriesId: string
}

const REPORT_REASONS = [
  'Spam atau promosi mengganggu',
  'Pelecehan atau perundungan',
  'Konten tidak pantas',
  'Ujaran kebencian',
  'Informasi menyesatkan',
  'Lainnya',
]

function nameOf(user: ReviewUser) {
  return user.displayName?.trim() || user.username
}

function dateOf(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'

  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export default function SeriesReviews({ seriesId }: Props) {
  const { data: session, status } = useSession()
  const currentUserId = session?.user?.id
  const currentRoles = [session?.user?.role, ...(session?.user?.roles ?? [])].filter(Boolean) as string[]

  const [reviews, setReviews] = useState<Review[]>([])
  const [content, setContent] = useState('')
  const [isSpoiler, setIsSpoiler] = useState(false)
  const [revealed, setRevealed] = useState<string[]>([])
  const [replyContent, setReplyContent] = useState<Record<string, string>>({})
  const [replyingTo, setReplyingTo] = useState<string | null>(null)
  const [reportingId, setReportingId] = useState<string | null>(null)
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0])
  const [customReason, setCustomReason] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editContent, setEditContent] = useState('')
  const [editSpoiler, setEditSpoiler] = useState(false)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [liking, setLiking] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [message, setMessage] = useState('')
  const [noticeType, setNoticeType] = useState<'success' | 'error'>('success')
  const loadRequestRef = useRef(0)

  const loadReviews = useCallback(async () => {
    const requestId = ++loadRequestRef.current

    try {
      const response = await fetch(
        `/api/comments?seriesId=${encodeURIComponent(seriesId)}`,
        { cache: 'no-store' }
      )
      const result = await response.json()

      if (requestId !== loadRequestRef.current) return

      if (!response.ok || !result.success) {
        setNoticeType('error')
        setMessage(result.message || 'Ulasan gagal dimuat.')
        return
      }

      setReviews(result.comments || [])
    } catch {
      if (requestId === loadRequestRef.current) {
        setNoticeType('error')
        setMessage('Tidak dapat memuat ulasan. Periksa koneksi internet.')
      }
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false)
    }
  }, [seriesId])

  useEffect(() => {
    setReviews([])
    setLoading(true)
    setMessage('')
    void loadReviews()

    return () => {
      loadRequestRef.current += 1
    }
  }, [loadReviews])

  function notify(text: string, type: 'success' | 'error' = 'error') {
    setNoticeType(type)
    setMessage(text)
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = content.trim()

    if (!currentUserId) {
      notify('Silakan login terlebih dahulu untuk menulis ulasan.')
      return
    }

    if (!trimmed || sending) return

    setSending(true)
    setMessage('')

    try {
      const response = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seriesId, content: trimmed, isSpoiler }),
      })
      const result = await response.json()

      if (!response.ok || !result.success) {
        notify(result.message || 'Ulasan gagal dikirim.')
        return
      }

      setContent('')
      setIsSpoiler(false)
      await loadReviews()
      notify('Ulasan berhasil dikirim.', 'success')
    } catch {
      notify('Gagal mengirim ulasan. Coba lagi.')
    } finally {
      setSending(false)
    }
  }

  function startEdit(review: Review) {
    setEditingId(review.id)
    setEditContent(review.content)
    setEditSpoiler(!!review.isSpoiler)
    setReportingId(null)
    setReplyingTo(null)
  }

  function cancelEdit() {
    setEditingId(null)
    setEditContent('')
    setEditSpoiler(false)
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmed = editContent.trim()
    if (!editingId || !trimmed || savingEdit) return

    setSavingEdit(true)

    try {
      const response = await fetch('/api/comments/edit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commentId: editingId,
          content: trimmed,
          isSpoiler: editSpoiler,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        notify(result.message || 'Ulasan gagal diperbarui.')
        return
      }

      cancelEdit()
      await loadReviews()
      notify('Ulasan berhasil diperbarui.', 'success')
    } catch {
      notify('Gagal memperbarui ulasan. Coba lagi.')
    } finally {
      setSavingEdit(false)
    }
  }

  async function toggleLike(reviewId: string) {
    if (!currentUserId) {
      notify('Silakan login untuk menyukai ulasan.')
      return
    }

    if (liking) return
    setLiking(reviewId)

    try {
      const response = await fetch('/api/comments/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commentId: reviewId }),
      })
      const result = await response.json()

      if (!response.ok || !result.success) {
        notify(result.message || 'Like gagal diproses.')
        return
      }

      setReviews(current =>
        current.map(review => {
          if (review.id !== reviewId) return review

          const likes = review.likes.filter(
            item => item.userId !== currentUserId
          )

          if (result.liked) likes.push({ userId: currentUserId })
          return { ...review, likes }
        })
      )
    } catch {
      notify('Like gagal diproses. Coba lagi.')
    } finally {
      setLiking(null)
    }
  }

  async function submitReply(
    event: FormEvent<HTMLFormElement>,
    reviewId: string
  ) {
    event.preventDefault()
    const trimmed = (replyContent[reviewId] || '').trim()

    if (!currentUserId) {
      notify('Silakan login terlebih dahulu untuk membalas.')
      return
    }

    if (!trimmed || sending) return
    setSending(true)

    try {
      const response = await fetch('/api/comments/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commentId: reviewId, content: trimmed }),
      })
      const result = await response.json()

      if (!response.ok || !result.success) {
        notify(result.message || 'Balasan gagal dikirim.')
        return
      }

      setReplyContent(current => ({ ...current, [reviewId]: '' }))
      setReplyingTo(null)
      await loadReviews()
      notify('Balasan berhasil dikirim.', 'success')
    } catch {
      notify('Balasan gagal dikirim. Coba lagi.')
    } finally {
      setSending(false)
    }
  }

  async function deleteReview(reviewId: string) {
    if (!window.confirm('Yakin ingin menghapus ulasan ini?')) return

    setDeleting(reviewId)

    try {
      const response = await fetch(
        `/api/comments?id=${encodeURIComponent(reviewId)}`,
        { method: 'DELETE' }
      )
      const result = await response.json()

      if (!response.ok || !result.success) {
        notify(result.message || 'Ulasan gagal dihapus.')
        return
      }

      setReviews(current => current.filter(review => review.id !== reviewId))
      notify('Ulasan berhasil dihapus.', 'success')
    } catch {
      notify('Gagal menghapus ulasan. Coba lagi.')
    } finally {
      setDeleting(null)
    }
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!reportingId || reporting) return

    if (!currentUserId) {
      notify('Silakan login untuk melaporkan ulasan.')
      return
    }

    const reason =
      reportReason === 'Lainnya' ? customReason.trim() : reportReason

    if (reason.length < 3 || reason.length > 500) {
      notify('Alasan laporan harus terdiri dari 3–500 karakter.')
      return
    }

    setReporting(true)

    try {
      const response = await fetch('/api/comments/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commentId: reportingId, reason }),
      })
      const result = await response.json()

      if (!response.ok || !result.success) {
        notify(result.message || 'Laporan gagal dikirim.')
        return
      }

      setReportingId(null)
      setCustomReason('')
      setReportReason(REPORT_REASONS[0])
      notify('Laporan berhasil dikirim untuk ditinjau.', 'success')
    } catch {
      notify('Gagal mengirim laporan. Coba lagi.')
    } finally {
      setReporting(false)
    }
  }

  function toggleSpoiler(reviewId: string) {
    setRevealed(current =>
      current.includes(reviewId)
        ? current.filter(id => id !== reviewId)
        : [...current, reviewId]
    )
  }

  const canModerate = currentRoles.some(role => ['ADMIN', 'FOUNDER', 'MODERATOR'].includes(role))

  return (
    <section className="mt-7 rounded-2xl border border-[#e7a9c6]/15 bg-[#382c39]/70 p-4 shadow-xl shadow-black/10 backdrop-blur-xl sm:p-5">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#fff7fa]">
            Ulasan Pembaca
          </h2>
          <p className="mt-1 text-[11px] text-[#c9aab8]">
            Bagikan pendapatmu tentang series ini.
          </p>
        </div>

        <div className="rounded-xl border border-[#e7a9c6]/15 bg-[#493b49]/70 px-3 py-2 text-center">
          <p className="text-lg font-bold text-[#fff0f5]">{reviews.length}</p>
          <p className="text-[9px] text-[#c9aab8]">Ulasan</p>
        </div>
      </div>

      {status === 'authenticated' ? (
        <form onSubmit={submitReview} className="mb-5">
          <textarea
            value={content}
            onChange={event => setContent(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Tulis ulasanmu tentang cerita ini..."
            className="w-full resize-y rounded-xl border border-[#e7a9c6]/15 bg-[#302331]/80 px-4 py-3 text-sm text-[#fff7fa] outline-none transition placeholder:text-[#c9aab8] focus:border-[#e8a9ba]/50 focus:ring-2 focus:ring-[#e8a9ba]/10"
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[10px] text-[#c9aab8]">
              {content.length}/2000
            </span>

            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#e0cbd5]">
              <input
                type="checkbox"
                checked={isSpoiler}
                onChange={event => setIsSpoiler(event.target.checked)}
                className="accent-[#e8a9ba]"
              />
              Tandai sebagai spoiler
            </label>
          </div>

          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={!content.trim() || sending}
              className="inline-flex items-center gap-2 rounded-xl border border-[#f3c4d0]/20 bg-[#e8a9ba] px-4 py-2.5 text-xs font-bold text-[#241d27] transition hover:bg-[#ffe0e8] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              Kirim Ulasan
            </button>
          </div>
        </form>
      ) : (
        <div className="mb-5 rounded-xl border border-[#e7a9c6]/15 bg-[#302331]/60 p-4 text-xs text-[#e0cbd5]">
          Silakan{' '}
          <a href="/login" className="font-semibold text-[#f3c4d0] hover:underline">
            login
          </a>{' '}
          untuk menulis ulasan dan ikut berdiskusi.
        </div>
      )}

      {message && (
        <div
          role="status"
          className={`mb-4 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            noticeType === 'success'
              ? 'border-[#e7a9c6]/20 bg-[#493b49]/60 text-[#f3c4d0]'
              : 'border-red-300/20 bg-red-400/10 text-red-200'
          }`}
        >
          {noticeType === 'error' && (
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          )}
          <span className="flex-1">{message}</span>
          <button type="button" onClick={() => setMessage('')} aria-label="Tutup pesan">
            <X size={14} />
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#c9aab8]">
          <Loader2 size={15} className="animate-spin" />
          Memuat ulasan...
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#e7a9c6]/20 bg-[#302331]/40 px-4 py-9 text-center">
          <MessageCircle className="mx-auto h-7 w-7 text-[#c9aab8]" />
          <p className="mt-3 text-sm font-semibold text-[#fff0f5]">
            Belum ada ulasan
          </p>
          <p className="mt-1 text-xs text-[#c9aab8]">
            Jadilah pembaca pertama yang memberikan ulasan.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map(review => {
            const ownReview = currentUserId === review.user.id
            const liked = !!currentUserId &&
              review.likes.some(item => item.userId === currentUserId)
            const canDelete = ownReview || canModerate
            const isRevealed = revealed.includes(review.id)
            const isReportingThis = reportingId === review.id
            const isEditingThis = editingId === review.id

            return (
              <article
                key={review.id}
                className="rounded-xl border border-[#e7a9c6]/10 bg-[#493b49]/55 p-4"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#e7a9c6]/20 bg-[#493b49] text-xs font-bold text-[#fff0f5]">
                    {review.user.avatar ? (
                      <img src={review.user.avatar} alt="" className="h-full w-full object-cover" />
                    ) : (
                      nameOf(review.user).slice(0, 1).toUpperCase()
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-xs font-semibold text-[#fff7fa]">
                        {nameOf(review.user)}
                      </span>
                      <span className="text-[10px] text-[#c9aab8]">
                        @{review.user.username}
                      </span>
                      {review.user.role && review.user.role !== 'USER' && (
                        <span className="rounded-full border border-[#e8a9ba]/20 bg-[#e8a9ba]/10 px-2 py-0.5 text-[9px] text-[#f3c4d0]">
                          {review.user.role}
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-[10px] text-[#c9aab8]">
                      {dateOf(review.createdAt)}
                    </p>

                    {isEditingThis ? (
                      <form onSubmit={saveEdit} className="mt-3 rounded-xl border border-[#e7a9c6]/20 bg-[#302331]/70 p-3">
                        <textarea
                          value={editContent}
                          onChange={event => setEditContent(event.target.value)}
                          maxLength={2000}
                          rows={4}
                          autoFocus
                          className="w-full resize-y rounded-lg border border-[#e7a9c6]/15 bg-[#382c39] px-3 py-3 text-xs leading-6 text-[#fff7fa] outline-none placeholder:text-[#c9aab8] focus:border-[#e8a9ba]/50"
                        />
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[10px] text-[#c9aab8]">
                            {editContent.length}/2000
                          </span>
                          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#e0cbd5]">
                            <input
                              type="checkbox"
                              checked={editSpoiler}
                              onChange={event => setEditSpoiler(event.target.checked)}
                              className="accent-[#e8a9ba]"
                            />
                            Tandai sebagai spoiler
                          </label>
                        </div>
                        <div className="mt-3 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={cancelEdit}
                            disabled={savingEdit}
                            className="rounded-lg border border-[#e7a9c6]/15 px-3 py-2 text-xs text-[#e0cbd5] disabled:opacity-50"
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            disabled={!editContent.trim() || savingEdit}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#e8a9ba] px-3 py-2 text-xs font-bold text-[#241d27] disabled:opacity-40"
                          >
                            {savingEdit ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                            Simpan
                          </button>
                        </div>
                      </form>
                    ) : review.isSpoiler && !isRevealed ? (
                      <button
                        type="button"
                        onClick={() => toggleSpoiler(review.id)}
                        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#e7a9c6]/20 bg-[#302331]/80 px-3 py-4 text-xs text-[#e0cbd5] transition hover:bg-[#493b49]"
                      >
                        <Eye size={14} />
                        Ulasan mengandung spoiler. Tampilkan?
                      </button>
                    ) : (
                      <div className="mt-3">
                        {review.isSpoiler && (
                          <button
                            type="button"
                            onClick={() => toggleSpoiler(review.id)}
                            className="mb-2 inline-flex items-center gap-1.5 text-[10px] text-[#c9aab8] hover:text-[#fff0f5]"
                          >
                            <EyeOff size={12} />
                            Sembunyikan spoiler
                          </button>
                        )}
                        <p className="whitespace-pre-wrap break-words text-xs leading-6 text-[#e0cbd5]">
                          {review.content}
                        </p>
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        disabled={liking === review.id}
                        onClick={() => toggleLike(review.id)}
                        className={`inline-flex items-center gap-1.5 text-xs transition disabled:opacity-50 ${
                          liked ? 'text-[#e5b9c4]' : 'text-[#c9aab8] hover:text-[#e5b9c4]'
                        }`}
                      >
                        {liking === review.id ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
                        )}
                        {review.likes?.length || 0}
                      </button>

                      {currentUserId && (
                        <button
                          type="button"
                          onClick={() => setReplyingTo(replyingTo === review.id ? null : review.id)}
                          className="inline-flex items-center gap-1.5 text-xs text-[#c9aab8] transition hover:text-[#fff0f5]"
                        >
                          <CornerDownRight size={14} />
                          Balas
                        </button>
                      )}

                      {ownReview && !isEditingThis && (
                        <button
                          type="button"
                          onClick={() => startEdit(review)}
                          className="inline-flex items-center gap-1.5 text-xs text-[#c9aab8] transition hover:text-[#fff0f5]"
                        >
                          <Pencil size={13} />
                          Edit
                        </button>
                      )}

                      {currentUserId && !ownReview && (
                        <button
                          type="button"
                          onClick={() => {
                            setReportingId(isReportingThis ? null : review.id)
                            setReportReason(REPORT_REASONS[0])
                            setCustomReason('')
                          }}
                          className="inline-flex items-center gap-1.5 text-xs text-[#c9aab8] transition hover:text-[#fff0f5]"
                        >
                          <Flag size={13} />
                          Laporkan
                        </button>
                      )}

                      {canDelete && (
                        <button
                          type="button"
                          disabled={deleting === review.id}
                          onClick={() => deleteReview(review.id)}
                          className="inline-flex items-center gap-1.5 text-xs text-[#c9aab8] transition hover:text-red-300 disabled:opacity-50"
                        >
                          {deleting === review.id ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Trash2 size={13} />
                          )}
                          Hapus
                        </button>
                      )}
                    </div>

                    <SeriesReviewReactions commentId={review.id} />

                    {replyingTo === review.id && (
                      <form
                        onSubmit={event => submitReply(event, review.id)}
                        className="mt-4 flex flex-col gap-2 sm:flex-row"
                      >
                        <input
                          value={replyContent[review.id] || ''}
                          onChange={event => setReplyContent(current => ({
                            ...current,
                            [review.id]: event.target.value,
                          }))}
                          maxLength={2000}
                          placeholder="Tulis balasan..."
                          className="min-w-0 flex-1 rounded-xl border border-[#e7a9c6]/15 bg-[#302331]/80 px-3 py-2.5 text-xs text-[#fff7fa] outline-none placeholder:text-[#c9aab8] focus:border-[#e8a9ba]/50"
                        />
                        <button
                          type="submit"
                          disabled={!(replyContent[review.id] || '').trim() || sending}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#e8a9ba] px-4 py-2.5 text-xs font-bold text-[#241d27] hover:bg-[#ffe0e8] disabled:opacity-40"
                        >
                          {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                          Balas
                        </button>
                      </form>
                    )}

                    {isReportingThis && (
                      <form onSubmit={submitReport} className="mt-4 rounded-xl border border-[#e7a9c6]/15 bg-[#302331]/70 p-3">
                        <div className="mb-3 flex items-center justify-between">
                          <p className="text-xs font-semibold text-[#fff0f5]">
                            Laporkan ulasan
                          </p>
                          <button
                            type="button"
                            onClick={() => setReportingId(null)}
                            className="text-[#c9aab8] hover:text-white"
                            aria-label="Tutup laporan"
                          >
                            <X size={14} />
                          </button>
                        </div>

                        <select
                          value={reportReason}
                          onChange={event => setReportReason(event.target.value)}
                          disabled={reporting}
                          className="w-full rounded-lg border border-[#e7a9c6]/15 bg-[#382c39] px-3 py-2.5 text-xs text-[#fff0f5] outline-none"
                        >
                          {REPORT_REASONS.map(reason => (
                            <option key={reason} value={reason}>{reason}</option>
                          ))}
                        </select>

                        {reportReason === 'Lainnya' && (
                          <textarea
                            value={customReason}
                            onChange={event => setCustomReason(event.target.value)}
                            maxLength={500}
                            rows={3}
                            placeholder="Jelaskan alasan laporan..."
                            className="mt-2 w-full rounded-lg border border-[#e7a9c6]/15 bg-[#382c39] px-3 py-2.5 text-xs text-[#fff7fa] outline-none placeholder:text-[#c9aab8]"
                          />
                        )}

                        <div className="mt-3 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReportingId(null)}
                            disabled={reporting}
                            className="rounded-lg border border-[#e7a9c6]/15 px-3 py-2 text-xs text-[#e0cbd5]"
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            disabled={reporting || (reportReason === 'Lainnya' && customReason.trim().length < 3)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#e8a9ba] px-3 py-2 text-xs font-bold text-[#241d27] disabled:opacity-40"
                          >
                            {reporting && <Loader2 size={12} className="animate-spin" />}
                            Kirim Laporan
                          </button>
                        </div>
                      </form>
                    )}

                    {review.replies?.length > 0 && (
                      <div className="mt-4 space-y-3 border-l border-[#e7a9c6]/20 pl-3">
                        {review.replies.map(reply => (
                          <div key={reply.id} className="flex items-start gap-2.5">
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#e7a9c6]/15 bg-[#493b49] text-[10px] font-bold text-[#fff0f5]">
                              {reply.user.avatar ? (
                                <img src={reply.user.avatar} alt="" className="h-full w-full object-cover" />
                              ) : (
                                nameOf(reply.user).slice(0, 1).toUpperCase()
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="text-[11px] font-semibold text-[#fff0f5]">
                                  {nameOf(reply.user)}
                                </span>
                                <span className="text-[10px] text-[#c9aab8]">
                                  @{reply.user.username}
                                </span>
                                <span className="text-[10px] text-[#c9aab8]">
                                  {dateOf(reply.createdAt)}
                                </span>
                              </div>
                              <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-[#e0cbd5]">
                                {reply.content}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
    
