'use client'

import { FormEvent, useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { MessageCircle, Heart, Send, Trash2, CornerDownRight, Loader2 } from 'lucide-react'

type CommentUser = {
  id: string
  displayName?: string | null
  username: string
  avatar?: string | null
  role?: string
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
  createdAt: string
  isSpoiler?: boolean
  user: CommentUser
  likes: { userId: string }[]
  replies: CommentReply[]
}

type CommentsSectionProps = {
  chapterId: string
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

export default function CommentsSection({ chapterId }: CommentsSectionProps) {
  const { data: session, status } = useSession()
  const [comments, setComments] = useState<CommentItem[]>([])
  const [content, setContent] = useState('')
  const [replyContent, setReplyContent] = useState<Record<string, string>>({})
  const [replyingTo, setReplyingTo] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState('')

  const loadComments = useCallback(async () => {
    try {
      const response = await fetch(`/api/comments?chapterId=${encodeURIComponent(chapterId)}`, {
        cache: 'no-store',
      })
      const data = await response.json()
      if (response.ok && data.success) setComments(data.comments || [])
      else setMessage(data.message || 'Komentar gagal dimuat.')
    } catch {
      setMessage('Tidak dapat memuat komentar. Periksa koneksi internet kamu.')
    } finally {
      setLoading(false)
    }
  }, [chapterId])

  useEffect(() => {
    loadComments()
  }, [loadComments])

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = content.trim()
    if (!trimmed || sending) return
    setSending(true)
    setMessage('')
    try {
      const response = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chapterId, content: trimmed }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        setMessage(data.message || 'Komentar gagal dikirim.')
        return
      }
      setContent('')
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
    } catch {
      setMessage('Komentar gagal dihapus. Coba lagi.')
    }
  }

  const canModerate = ['ADMIN', 'FOUNDER', 'MODERATOR'].includes(session?.user?.role || '')

  return (
    <section className="mx-auto w-full max-w-5xl px-4 pb-12 pt-8 sm:px-6">
      <div className="overflow-hidden rounded-3xl border border-white/10 bg-white/[0.035] shadow-[0_16px_60px_rgba(0,0,0,0.22)] backdrop-blur-xl">
        <div className="border-b border-white/[0.08] bg-gradient-to-r from-[#A78BFA]/10 via-transparent to-transparent px-5 py-5 sm:px-7">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#A78BFA]/20 bg-[#A78BFA]/10 text-[#C4B5FD]">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Diskusi Chapter</h2>
              <p className="text-xs text-white/40">{comments.length} komentar</p>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-7">
          {status === 'authenticated' ? (
            <form onSubmit={submitComment} className="mb-7">
              <label htmlFor="chapter-comment" className="mb-2 block text-sm font-medium text-white/75">
                Tulis komentar
              </label>
              <textarea
                id="chapter-comment"
                value={content}
                onChange={event => setContent(event.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="Bagaimana pendapatmu tentang chapter ini?"
                className="w-full resize-y rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/25 focus:border-[#A78BFA]/50 focus:ring-2 focus:ring-[#A78BFA]/10"
              />
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-[11px] text-white/30">{content.length}/2000</span>
                <button
                  type="submit"
                  disabled={!content.trim() || sending}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#A78BFA] px-4 py-2.5 text-xs font-semibold text-[#171023] transition hover:bg-[#C4B5FD] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Kirim Komentar
                </button>
              </div>
            </form>
          ) : (
            <div className="mb-7 rounded-2xl border border-white/[0.08] bg-black/20 p-4 text-sm text-white/55">
              Silakan <a href="/login" className="font-semibold text-[#C4B5FD] hover:underline">login</a> untuk ikut berdiskusi.
            </div>
          )}

          {message && (
            <p role="status" className="mb-4 rounded-xl border border-[#A78BFA]/20 bg-[#A78BFA]/10 px-3 py-2 text-xs text-[#DDD6FE]">
              {message}
            </p>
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
                return (
                  <article key={comment.id} className="rounded-2xl border border-white/[0.07] bg-black/15 p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#A78BFA]/20 bg-[#A78BFA]/10 text-sm font-bold text-[#DDD6FE]">
                        {comment.user.avatar ? (
                          <img src={comment.user.avatar} alt="" className="h-full w-full object-cover" />
                        ) : displayName(comment.user).slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-sm font-semibold text-white">{displayName(comment.user)}</span>
                          <a href={`/profile/${encodeURIComponent(comment.user.username)}`} className="text-xs text-[#B9A6F8] hover:underline">@{comment.user.username}</a>
                          {comment.user.role && comment.user.role !== 'USER' && (
                            <span className="rounded-full border border-[#A78BFA]/20 bg-[#A78BFA]/10 px-2 py-0.5 text-[9px] font-semibold text-[#C4B5FD]">{comment.user.role}</span>
                          )}
                          <span className="text-[10px] text-white/25">{formatDate(comment.createdAt)}</span>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-white/75">{comment.content}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-4">
                          <button type="button" onClick={() => toggleLike(comment.id)} className={`inline-flex items-center gap-1.5 text-xs transition ${liked ? 'text-pink-300' : 'text-white/40 hover:text-pink-300'}`}>
                            <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} /> {comment.likes.length}
                          </button>
                          {session?.user?.id && (
                            <button type="button" onClick={() => setReplyingTo(replyingTo === comment.id ? null : comment.id)} className="inline-flex items-center gap-1.5 text-xs text-white/40 transition hover:text-[#C4B5FD]">
                              <CornerDownRight className="h-4 w-4" /> Balas
                            </button>
                          )}
                          {(ownComment || canModerate) && (
                            <button type="button" onClick={() => deleteComment(comment.id)} className="inline-flex items-center gap-1.5 text-xs text-white/30 transition hover:text-red-300">
                              <Trash2 className="h-3.5 w-3.5" /> Hapus
                            </button>
                          )}
                        </div>

                        {replyingTo === comment.id && (
                          <form onSubmit={event => submitReply(event, comment.id)} className="mt-4 flex flex-col gap-2 sm:flex-row">
                            <input
                              value={replyContent[comment.id] || ''}
                              onChange={event => setReplyContent(current => ({ ...current, [comment.id]: event.target.value }))}
                              maxLength={2000}
                              placeholder="Tulis balasan..."
                              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs text-white outline-none placeholder:text-white/25 focus:border-[#A78BFA]/50"
                            />
                            <button type="submit" disabled={!(replyContent[comment.id] || '').trim() || sending} className="rounded-xl bg-[#A78BFA]/15 px-4 py-2.5 text-xs font-semibold text-[#DDD6FE] hover:bg-[#A78BFA]/25 disabled:opacity-40">Balas</button>
                          </form>
                        )}

                        {comment.replies?.length > 0 && (
                          <div className="mt-4 space-y-3 border-l border-[#A78BFA]/20 pl-3 sm:pl-4">
                            {comment.replies.map(reply => (
                              <div key={reply.id} className="flex items-start gap-2.5">
                                <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/[0.07] text-[10px] font-bold text-white/60">
                                  {reply.user.avatar ? <img src={reply.user.avatar} alt="" className="h-full w-full object-cover" /> : displayName(reply.user).slice(0, 1).toUpperCase()}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <span className="text-xs font-semibold text-white/85">{displayName(reply.user)}</span>
                                    <a href={`/profile/${encodeURIComponent(reply.user.username)}`} className="text-[11px] text-[#B9A6F8] hover:underline">@{reply.user.username}</a>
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
