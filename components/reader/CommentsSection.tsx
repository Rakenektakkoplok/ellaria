'use client'

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import {
  MessageCircle,
  Image as ImageIcon,
  Heart,
  Send,
  Trash2,
  CornerDownRight,
  Loader2,
  Flag,
  X,
} from 'lucide-react'

type CommentUser = {
  id: string
  displayName?: string | null
  username: string
  avatar?: string | null
  frames?: Array<{ frame: { image?: string | null; name?: string } }>
  role?: string
  userRoles?: { role: string }[]
  level?: number
}

type CommentReply = {
  id: string
  content: string
  createdAt: string
  user: CommentUser
}

type CommentItem = {
  id: string
  content: string
  mediaUrl?: string | null
  mediaType?: string | null
  createdAt: string
  isSpoiler?: boolean
  user: CommentUser
  likes: { userId: string }[]
  replies: CommentReply[]
}

type CommentsSectionProps = {
  chapterId?: string
  seriesId?: string
}

const REPORT_REASONS = [
  'Spam atau promosi mengganggu',
  'Pelecehan atau perundungan',
  'Konten tidak pantas',
  'Ujaran kebencian',
  'Informasi menyesatkan',
  'Lainnya',
] as const

type ReportReasonOption = (typeof REPORT_REASONS)[number]

type ReportFormState = {
  selectedReason: ReportReasonOption
  customReason: string
  submitting: boolean
  error: string
}

type NoticeState = {
  type: 'success' | 'error'
  message: string
}

function displayName(user: CommentUser) {
  return user.displayName?.trim() || user.username
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function createDefaultReportForm(): ReportFormState {
  return {
    selectedReason: REPORT_REASONS[0],
    customReason: '',
    submitting: false,
    error: '',
  }
}

export default function CommentsSection({ chapterId, seriesId }: CommentsSectionProps) {
  const targetQuery = chapterId
    ? `chapterId=${encodeURIComponent(chapterId)}`
    : `seriesId=${encodeURIComponent(seriesId ?? '')}`
  const { data: session, status } = useSession()
  const [comments, setComments] = useState<CommentItem[]>([])
  const [content, setContent] = useState('')
  const [mediaUrl, setMediaUrl] = useState<string | null>(null)
  const [uploadingMedia, setUploadingMedia] = useState(false)
  const [mediaInputKey, setMediaInputKey] = useState(0)
  const [replyContent, setReplyContent] = useState<Record<string, string>>({})
  const [replyingTo, setReplyingTo] = useState<string | null>(null)
  const [reportingCommentId, setReportingCommentId] = useState<string | null>(null)
  const [reportForms, setReportForms] = useState<Record<string, ReportFormState>>({})
  const [reportNotice, setReportNotice] = useState<NoticeState | null>(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState('')
  const loadRequestRef = useRef(0)

  const loadComments = useCallback(async () => {
    const requestId = ++loadRequestRef.current

    try {
      const response = await fetch(`/api/comments?${targetQuery}`, {
        cache: 'no-store',
      })
      const data = await response.json()

      if (requestId !== loadRequestRef.current) return

      if (response.ok && data.success) {
        setComments(data.comments || [])
      } else {
        setMessage(data.message || 'Komentar gagal dimuat.')
      }
    } catch {
      if (requestId === loadRequestRef.current) {
        setMessage('Tidak dapat memuat komentar. Periksa koneksi internet kamu.')
      }
    } finally {
      if (requestId === loadRequestRef.current) {
        setLoading(false)
      }
    }
  }, [targetQuery])

  useEffect(() => {
    setLoading(true)
    setComments([])
    setMessage('')
    void loadComments()

    return () => {
      loadRequestRef.current += 1
    }
  }, [loadComments])

  function openReportForm(commentId: string) {
    setReportNotice(null)
    if (reportingCommentId === commentId) {
      setReportingCommentId(null)
      return
    }

    setReportForms(prev => ({
      ...prev,
      [commentId]: prev[commentId]
        ? { ...prev[commentId], error: '' }
        : createDefaultReportForm(),
    }))
    setReportingCommentId(commentId)
  }

  function updateReportForm(commentId: string, patch: Partial<ReportFormState>) {
    setReportForms(prev => {
      const base = prev[commentId] || createDefaultReportForm()
      return {
        ...prev,
        [commentId]: { ...base, ...patch },
      }
    })
  }

  async function submitReport(event: FormEvent<HTMLFormElement>, commentId: string) {
    event.preventDefault()
    if (!session?.user?.id) {
      setReportNotice({
        type: 'error',
        message: 'Silakan login terlebih dahulu untuk melaporkan komentar.',
      })
      return
    }

    const currentForm = reportForms[commentId] || createDefaultReportForm()
    if (currentForm.submitting) return

    const finalReason =
      currentForm.selectedReason === 'Lainnya'
        ? currentForm.customReason.trim()
        : currentForm.selectedReason.trim()

    if (finalReason.length < 3 || finalReason.length > 500) {
      updateReportForm(commentId, {
        error: 'Alasan laporan harus terdiri dari 3 hingga 500 karakter.',
      })
      return
    }

    updateReportForm(commentId, { submitting: true, error: '' })
    setReportNotice(null)

    try {
      const response = await fetch('/api/comments/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commentId,
          reason: finalReason,
        }),
      })

      const data = await response.json().catch(() => ({}))

      if (response.status === 409) {
        setReportNotice({
          type: 'error',
          message: data.message || 'Kamu sudah melaporkan komentar tersebut sebelumnya.',
        })
        setReportingCommentId(null)
        return
      }

      if (!response.ok || data.success === false) {
        const errorText = data.message || 'Laporan gagal dikirim. Coba lagi.'
        updateReportForm(commentId, { error: errorText })
        setReportNotice({
          type: 'error',
          message: errorText,
        })
        return
      }

      setReportForms(prev => ({
        ...prev,
        [commentId]: createDefaultReportForm(),
      }))
      setReportingCommentId(null)
      setReportNotice({
        type: 'success',
        message: data.message || 'Laporan komentar sudah dikirim dan akan ditinjau tim moderasi.',
      })
    } catch {
      const errorText = 'Gagal mengirim laporan. Periksa koneksi internet kamu lalu coba lagi.'
      updateReportForm(commentId, { error: errorText })
      setReportNotice({
        type: 'error',
        message: errorText,
      })
    } finally {
      updateReportForm(commentId, { submitting: false })
    }
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = content.trim()
    if ((!trimmed && !mediaUrl) || sending || uploadingMedia) return
    setSending(true)
    setMessage('')
    try {
      const response = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(chapterId ? { chapterId } : { seriesId }), content: trimmed, mediaUrl, mediaType: mediaUrl ? 'image' : null }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        setMessage(data.message || 'Komentar gagal dikirim.')
        return
      }
      setContent('')
      setMediaUrl(null)
      setMediaInputKey(key => key + 1)
      await loadComments()
    } catch {
      setMessage('Komentar gagal dikirim. Coba lagi.')
    } finally {
      setSending(false)
    }
  }

  async function submitReply(event: FormEvent<HTMLFormElement>, commentId: string) {
    event.preventDefault()
    const trimmed = (replyContent[commentId] || '').trim()
    if (!trimmed || sending) return
    setSending(true)
    setMessage('')
    try {
      const response = await fetch('/api/comments/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commentId, content: trimmed }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        setMessage(data.message || 'Balasan gagal dikirim.')
        return
      }
      setReplyContent(current => ({ ...current, [commentId]: '' }))
      setReplyingTo(null)
      await loadComments()
    } catch {
      setMessage('Balasan gagal dikirim. Coba lagi.')
    } finally {
      setSending(false)
    }
  }

  async function toggleLike(commentId: string) {
    if (!session?.user?.id) {
      setMessage('Login terlebih dahulu untuk menyukai komentar.')
      return
    }
    try {
      const response = await fetch('/api/comments/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commentId }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        setMessage(data.message || 'Like gagal diproses.')
        return
      }
      setComments(current => current.map(comment => {
        if (comment.id !== commentId) return comment
        const liked = data.liked
        const likes = comment.likes.filter(item => item.userId !== session.user.id)
        if (liked) likes.push({ userId: session.user.id })
        return { ...comment, likes }
      }))
    } catch {
      setMessage('Like gagal diproses. Coba lagi.')
    }
  }

  async function deleteComment(commentId: string) {
    if (!window.confirm('Hapus komentar ini?')) return
    try {
      const response = await fetch(`/api/comments?id=${encodeURIComponent(commentId)}`, {
        method: 'DELETE',
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        setMessage(data.message || 'Komentar gagal dihapus.')
        return
      }
      setComments(current => current.filter(comment => comment.id !== commentId))
      if (reportingCommentId === commentId) {
        setReportingCommentId(null)
      }
    } catch {
      setMessage('Komentar gagal dihapus. Coba lagi.')
    }
  }

  const canModerate = ['ADMIN', 'FOUNDER', 'MODERATOR'].includes(session?.user?.role || '')
  const anyReportSubmitting = Object.values(reportForms).some(form => form.submitting)

  return (
    <section className="mx-auto w-full max-w-5xl px-4 pb-12 pt-8 sm:px-6">
      <div className="overflow-hidden rounded-3xl border border-white/10 bg-white/[0.035] shadow-[0_16px_60px_rgba(0,0,0,0.22)] backdrop-blur-xl">
        <div className="border-b border-white/[0.08] bg-gradient-to-r from-[#e7a9c6]/10 via-transparent to-transparent px-5 py-5 sm:px-7">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 text-[#fff0f5]">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-['Cambria'] text-lg font-bold text-white">{chapterId ? "Diskusi Chapter" : "Diskusi Coming Soon"}</h2>
              <p className="text-xs text-white/40">{comments.length} komentar</p>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-7">
          {status === 'authenticated' ? (
            <form onSubmit={submitComment} className="mb-7">
              <label htmlFor={chapterId ? "chapter-comment" : "series-comment"} className="mb-2 block text-sm font-medium text-white/75">
                Tulis komentar
              </label>
              <textarea
                id={chapterId ? "chapter-comment" : "series-comment"}
                value={content}
                onChange={event => setContent(event.target.value)}
                maxLength={2000}
                rows={3}
                placeholder={chapterId ? "Bagaimana pendapatmu tentang chapter ini?" : "Apa pendapatmu tentang karya yang akan datang ini?"}
                className="w-full resize-y rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/25 focus:border-[#e7a9c6]/50 focus:ring-2 focus:ring-[#e7a9c6]/10"
              />
              {mediaUrl && <div className="mt-3 flex items-start gap-3 rounded-xl border border-white/10 bg-black/20 p-2"><img src={mediaUrl} alt="Pratinjau lampiran komentar" className="h-20 w-20 rounded-lg object-cover" /><button type="button" onClick={() => setMediaUrl(null)} className="rounded-lg px-3 py-2 text-xs text-red-200 hover:bg-red-400/10">Hapus gambar</button></div>}
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3"><span className="text-[11px] text-white/30">{content.length}/2000</span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-white/60 hover:border-[#e7a9c6]/30 hover:text-[#fff0f5]">{uploadingMedia ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="h-3.5 w-3.5" />}{uploadingMedia ? 'Mengunggah...' : 'Tambah gambar'}<input key={mediaInputKey} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploadingMedia || sending} onChange={async event => { const file=event.target.files?.[0]; if(!file)return; if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){setMessage('Gunakan JPG, PNG, atau WebP maksimal 5 MB.');event.target.value='';return} setUploadingMedia(true);setMessage('');try{const encoded=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(new Error('Gagal membaca gambar.'));reader.onerror=()=>reject(new Error('Gagal membaca gambar.'));reader.readAsDataURL(file)});const upload=await fetch('/api/upload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({file:encoded,fileName:file.name,mimeType:file.type,folder:'comments'})});const result=await upload.json();if(!upload.ok||!result.success||!result.data?.url)throw new Error(result.message||'Upload gambar gagal.');setMediaUrl(result.data.url)}catch(error){setMessage(error instanceof Error?error.message:'Upload gambar gagal.')}finally{setUploadingMedia(false);event.target.value=''}}}/></label></div>
                <button
                  type="submit"
                  disabled={(!content.trim() && !mediaUrl) || sending || uploadingMedia}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#e7a9c6] px-4 py-2.5 text-xs font-semibold text-[#241d27] transition hover:bg-[#fff0f5] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Kirim Komentar
                </button>
              </div>
            </form>
          ) : (
            <div className="mb-7 rounded-2xl border border-white/[0.08] bg-black/20 p-4 text-sm text-white/55">
              Silakan <a href="/login" className="font-semibold text-[#fff0f5] hover:underline">login</a> untuk ikut berdiskusi.
            </div>
          )}

          {message && (
            <p role="status" className="mb-4 rounded-xl border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 px-3 py-2 text-xs text-[#fff0f5]">
              {message}
            </p>
          )}

          {reportNotice && (
            <div
              role="status"
              className={`mb-4 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                reportNotice.type === 'success'
                  ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200'
                  : 'border-red-400/25 bg-red-400/10 text-red-200'
              }`}
            >
              <span>{reportNotice.message}</span>
              <button
                type="button"
                onClick={() => setReportNotice(null)}
                className="text-[11px] font-medium opacity-75 transition hover:opacity-100"
              >
                Tutup
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-white/40">
              <Loader2 className="h-4 w-4 animate-spin" /> Memuat komentar...
            </div>
          ) : comments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-black/10 px-4 py-10 text-center">
              <MessageCircle className="mx-auto h-7 w-7 text-white/20" />
              <p className="mt-3 text-sm font-medium text-white/55">Belum ada komentar</p>
              <p className="mt-1 text-xs text-white/30">Jadilah yang pertama memulai diskusi.</p>
            </div>
          ) : (
            <div className="space-y-5">
              {comments.map(comment => {
                const liked = !!session?.user?.id && comment.likes.some(item => item.userId === session.user.id)
                const ownComment = session?.user?.id === comment.user.id
                const canReport = !!session?.user?.id && !ownComment
                const isReportingThis = reportingCommentId === comment.id
                const formState = reportForms[comment.id] || createDefaultReportForm()
                const effectiveReasonLength =
                  formState.selectedReason === 'Lainnya'
                    ? formState.customReason.trim().length
                    : formState.selectedReason.trim().length
                const isReasonValid = effectiveReasonLength >= 3 && effectiveReasonLength <= 500

                return (
                  <article key={comment.id} className="rounded-2xl border border-white/[0.07] bg-black/15 p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <div className="relative h-10 w-10 shrink-0">
                        <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-[#e7a9c6]/20 bg-[#e7a9c6]/10 text-sm font-bold text-[#fff0f5]">
                          {comment.user.avatar ? <img src={comment.user.avatar} alt="" className="h-full w-full object-cover" /> : displayName(comment.user).slice(0, 1).toUpperCase()}
                        </div>
                        {comment.user.frames?.[0]?.frame?.image && <img src={comment.user.frames[0].frame.image} alt={comment.user.frames[0].frame.name || 'Avatar frame'} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-sm font-semibold text-white">{displayName(comment.user)}</span>
                          <a href={`/profile/${encodeURIComponent(comment.user.username)}`} className="text-xs text-[#f3c4d0] hover:underline">@{comment.user.username}</a>
                          {Array.from(new Set([
                            comment.user.role,
                            ...(comment.user.userRoles ?? []).map(item => item.role),
                          ].filter((role): role is string => Boolean(role) && role !== 'USER'))).map(role => (
                            <span key={role} className="rounded-full border border-rose-100/15 bg-rose-100/[0.06] px-2 py-0.5 text-[9px] font-semibold text-rose-100/75">{role}</span>
                          ))}
                          <span className="text-[10px] text-white/25">{formatDate(comment.createdAt)}</span>
                        </div>
                        {comment.content && <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-white/75">{comment.content}</p>}
                        {comment.mediaUrl && <a href={comment.mediaUrl} target="_blank" rel="noreferrer" className="mt-3 block max-w-lg overflow-hidden rounded-xl border border-white/10"><img src={comment.mediaUrl} alt="Lampiran komentar" loading="lazy" className="max-h-[420px] w-full object-contain" /></a>}
                        <div className="mt-3 flex flex-wrap items-center gap-4">
                          <button type="button" onClick={() => toggleLike(comment.id)} className={`inline-flex items-center gap-1.5 text-xs transition ${liked ? 'text-pink-300' : 'text-white/40 hover:text-pink-300'}`}>
                            <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} /> {comment.likes.length}
                          </button>
                          {session?.user?.id && (
                            <button type="button" onClick={() => setReplyingTo(replyingTo === comment.id ? null : comment.id)} className="inline-flex items-center gap-1.5 text-xs text-white/40 transition hover:text-[#fff0f5]">
                              <CornerDownRight className="h-4 w-4" /> Balas
                            </button>
                          )}
                          {canReport && (
                            <button
                              type="button"
                              disabled={anyReportSubmitting}
                              onClick={() => openReportForm(comment.id)}
                              className={`inline-flex items-center gap-1.5 text-xs transition disabled:cursor-not-allowed disabled:opacity-40 ${
                                isReportingThis ? 'text-amber-300' : 'text-white/40 hover:text-amber-300'
                              }`}
                            >
                              <Flag className="h-3.5 w-3.5" /> Laporkan
                            </button>
                          )}
                          {(ownComment || canModerate) && (
                            <button type="button" onClick={() => deleteComment(comment.id)} className="inline-flex items-center gap-1.5 text-xs text-white/30 transition hover:text-red-300">
                              <Trash2 className="h-3.5 w-3.5" /> Hapus
                            </button>
                          )}
                        </div>

                        {canReport && isReportingThis && (
                          <form
                            onSubmit={event => submitReport(event, comment.id)}
                            className="mt-4 rounded-2xl border border-[#e7a9c6]/20 bg-[#382c39]/80 p-4"
                          >
                            <div className="mb-3 flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#fff0f5]">
                                Laporkan Komentar
                              </span>
                              <button
                                type="button"
                                disabled={formState.submitting}
                                onClick={() => setReportingCommentId(null)}
                                className="rounded-lg p-1 text-white/45 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
                                aria-label="Tutup form laporan"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <div className="space-y-1.5">
                              {REPORT_REASONS.map(reasonOption => {
                                const checked = formState.selectedReason === reasonOption
                                return (
                                  <label
                                    key={reasonOption}
                                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition ${
                                      checked
                                        ? 'border-[#e7a9c6]/40 bg-[#e7a9c6]/15 text-white'
                                        : 'border-white/[0.07] bg-black/20 text-white/70 hover:border-white/15 hover:text-white'
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name={`report-reason-${comment.id}`}
                                      value={reasonOption}
                                      checked={checked}
                                      disabled={formState.submitting}
                                      onChange={() =>
                                        updateReportForm(comment.id, {
                                          selectedReason: reasonOption,
                                          error: '',
                                        })
                                      }
                                      className="accent-[#e7a9c6]"
                                    />
                                    <span>{reasonOption}</span>
                                  </label>
                                )
                              })}
                            </div>

                            {formState.selectedReason === 'Lainnya' && (
                              <div className="mt-3">
                                <label
                                  htmlFor={`custom-reason-${comment.id}`}
                                  className="mb-1.5 block text-[11px] font-medium text-white/70"
                                >
                                  Alasan tambahan (3–500 karakter)
                                </label>
                                <textarea
                                  id={`custom-reason-${comment.id}`}
                                  value={formState.customReason}
                                  disabled={formState.submitting}
                                  onChange={event =>
                                    updateReportForm(comment.id, {
                                      customReason: event.target.value,
                                      error: '',
                                    })
                                  }
                                  maxLength={500}
                                  rows={2}
                                  placeholder="Jelaskan alasan laporan secara singkat..."
                                  className="w-full resize-y rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white outline-none transition placeholder:text-white/25 focus:border-[#e7a9c6]/50 disabled:opacity-50"
                                />
                                <div className="mt-1 flex justify-end">
                                  <span className="text-[10px] text-white/35">
                                    {formState.customReason.trim().length}/500
                                  </span>
                                </div>
                              </div>
                            )}

                            {formState.error && (
                              <p className="mt-2.5 rounded-xl border border-red-400/20 bg-red-400/10 px-3 py-2 text-[11px] text-red-200">
                                {formState.error}
                              </p>
                            )}

                            <div className="mt-3 flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={formState.submitting}
                                onClick={() => setReportingCommentId(null)}
                                className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/65 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                Batal
                              </button>
                              <button
                                type="submit"
                                disabled={formState.submitting || !isReasonValid}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#e7a9c6] px-3.5 py-2 text-xs font-semibold text-[#241d27] transition hover:bg-[#fff0f5] disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {formState.submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                {formState.submitting ? 'Mengirim...' : 'Kirim Laporan'}
                              </button>
                            </div>
                          </form>
                        )}

                        {replyingTo === comment.id && (
                          <form onSubmit={event => submitReply(event, comment.id)} className="mt-4 flex flex-col gap-2 sm:flex-row">
                            <input
                              value={replyContent[comment.id] || ''}
                              onChange={event => setReplyContent(current => ({ ...current, [comment.id]: event.target.value }))}
                              maxLength={2000}
                              placeholder="Tulis balasan..."
                              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs text-white outline-none placeholder:text-white/25 focus:border-[#e7a9c6]/50"
                            />
                            <button type="submit" disabled={!(replyContent[comment.id] || '').trim() || sending} className="rounded-xl bg-[#e7a9c6]/15 px-4 py-2.5 text-xs font-semibold text-[#fff0f5] hover:bg-[#e7a9c6]/25 disabled:opacity-40">Balas</button>
                          </form>
                        )}

                        {comment.replies?.length > 0 && (
                          <div className="mt-4 space-y-3 border-l border-[#e7a9c6]/20 pl-3 sm:pl-4">
                            {comment.replies.map(reply => (
                              <div key={reply.id} className="flex items-start gap-2.5">
                                <div className="relative h-7 w-7 shrink-0">
                                  <div className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-white/[0.07] text-[10px] font-bold text-white/60">
                                    {reply.user.avatar ? <img src={reply.user.avatar} alt="" className="h-full w-full object-cover" /> : displayName(reply.user).slice(0, 1).toUpperCase()}
                                  </div>
                                  {reply.user.frames?.[0]?.frame?.image && <img src={reply.user.frames[0].frame.image} alt={reply.user.frames[0].frame.name || 'Avatar frame'} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <span className="text-xs font-semibold text-white/85">{displayName(reply.user)}</span>
                                    <a href={`/profile/${encodeURIComponent(reply.user.username)}`} className="text-[11px] text-[#f3c4d0] hover:underline">@{reply.user.username}</a>
                                    <span className="text-[10px] text-white/25">{formatDate(reply.createdAt)}</span>
                                  </div>
                                  <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-white/65">{reply.content}</p>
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
        </div>
      </div>
    </section>
  )
}
