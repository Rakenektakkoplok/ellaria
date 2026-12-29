
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Heart,
  MessageCircle,
  Send,
  ArrowLeft,
  Bookmark,
  Pencil,
  Trash2,
  X,
  Check,
  RefreshCw,
  ImagePlus,
} from 'lucide-react'
import ReportButton from '../report-button'
import ShareButton from '../share-button'

type User = {
  id: string
  username: string
  displayName: string | null
  avatar: string | null
}

type Comment = {
  id: string
  content: string
  createdAt: string
  isLiked: boolean
  isOwner: boolean
  _count: {
    likes: number
    replies?: number
  }
  user: User
  replies?: Comment[]
  media?: Array<{ id: string; url: string; type: string; altText?: string | null }>
  mentions?: Array<{ mentionedUser: User }>
  myReaction?: string | null
  reactionCounts?: Record<string, number>
}

type Post = {
  id: string
  content: string | null
  mediaUrls: string[]
  createdAt: string
  isLiked: boolean
  isBookmarked: boolean
  isOwner: boolean
  _count: {
    likes: number
    comments: number
  }
  user: User
}

function formatDate(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return ''

  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function Avatar({
  user,
  size = 'normal',
}: {
  user: User
  size?: 'normal' | 'small'
}) {
  const dimension = size === 'small' ? 'h-9 w-9' : 'h-11 w-11'

  return (
    <Link
      href={`/profile/${user.username}`}
      className="block shrink-0"
      aria-label={`Profil ${user.username}`}
    >
      {user.avatar ? (
        <img
          src={user.avatar}
          alt=""
          loading="lazy"
          className={`${dimension} rounded-full border border-white/10 object-cover`}
        />
      ) : (
        <div
          className={`flex ${dimension} items-center justify-center rounded-full border border-[#f3dce8]/10 bg-[#e7a9c6]/[0.09] font-semibold text-[#f3dce8]`}
        >
          {(user.displayName || user.username)
            .charAt(0)
            .toUpperCase()}
        </div>
      )}
    </Link>
  )
}

export default function PostDetailPage() {
  const params = useParams()
  const router = useRouter()
  const postId = params.id as string

  const [post, setPost] = useState<Post | null>(null)
  const [comments, setComments] = useState<Comment[]>([])
  const [commentsCursor, setCommentsCursor] = useState<string | null>(null)
  const [commentsHasMore, setCommentsHasMore] = useState(false)
  const [loadingMoreComments, setLoadingMoreComments] = useState(false)
  const [content, setContent] = useState('')
  const [mentionUsers, setMentionUsers] = useState<User[]>([])
  const [selectedMentions, setSelectedMentions] = useState<string[]>([])
  const [replyTo, setReplyTo] = useState<Comment | null>(null)
  const [commentImages, setCommentImages] = useState<Array<{ file: File; preview: string }>>([])
  const commentImageInputRef = useRef<HTMLInputElement>(null)
  const mentionRequestRef = useRef(0)

  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [busyAction, setBusyAction] = useState('')

  const [editing, setEditing] = useState(false)
  const [editContent, setEditContent] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const [editingCommentId, setEditingCommentId] = useState<string | null>(null)
  const [editingCommentContent, setEditingCommentContent] = useState('')
  const [savingComment, setSavingComment] = useState(false)
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const [postRes, commentRes] = await Promise.all([
        fetch(`/api/posts/${postId}`, { cache: 'no-store' }),
        fetch(`/api/posts/${postId}/comments?limit=30`, { cache: 'no-store' }),
      ])

      const [postData, commentData] = await Promise.all([
        postRes.json(),
        commentRes.json(),
      ])

      if (!postRes.ok || !postData.success) {
        throw new Error(postData.message || 'Postingan tidak tersedia')
      }

      if (!commentRes.ok || !commentData.success) {
        throw new Error(commentData.message || 'Gagal memuat komentar')
      }

      setPost(postData.post)
      setComments(commentData.comments || [])
      setCommentsCursor(commentData.nextCursor || null)
      setCommentsHasMore(Boolean(commentData.hasMore))
      setEditContent(postData.post.content || '')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Terjadi kesalahan'
      )
    } finally {
      setLoading(false)
    }
  }, [postId])

  useEffect(() => {
    loadData()
  }, [loadData])

  async function loadMoreComments() {
    if (!commentsCursor || loadingMoreComments) return
    setLoadingMoreComments(true)
    try {
      const response = await fetch(`/api/posts/${postId}/comments?limit=30&cursor=${encodeURIComponent(commentsCursor)}`, { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || 'Gagal memuat komentar')
      setComments(current => [...(data.comments || []), ...current])
      setCommentsCursor(data.nextCursor || null)
      setCommentsHasMore(Boolean(data.hasMore))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat komentar')
    } finally {
      setLoadingMoreComments(false)
    }
  }

  async function uploadCommentImage(file: File): Promise<string> {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Gagal membaca gambar.'))
      reader.onerror = () => reject(new Error('Gagal membaca gambar.'))
      reader.readAsDataURL(file)
    })
    const response = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: base64, fileName: file.name, mimeType: file.type, folder: 'comments' }),
    })
    const data = await response.json()
    if (!response.ok || !data.success || !data.data?.url) throw new Error(data.message || 'Gagal mengunggah gambar komentar.')
    return data.data.url
  }

  function addCommentImages(files: FileList | null) {
    if (!files) return
    const available = 4 - commentImages.length
    const next: Array<{ file: File; preview: string }> = []
    for (const file of Array.from(files).slice(0, available)) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024) {
        setError('Komentar menerima gambar JPEG, PNG, atau WebP maksimal 3 MB.')
        continue
      }
      next.push({ file, preview: URL.createObjectURL(file) })
    }
    setCommentImages(current => [...current, ...next])
  }

  function removeCommentImage(index: number) {
    setCommentImages(current => {
      const target = current[index]
      if (target) URL.revokeObjectURL(target.preview)
      return current.filter((_, itemIndex) => itemIndex !== index)
    })
  }

  async function findMentionUsers(value: string) {
    const requestId = ++mentionRequestRef.current
    const match = value.match(/(?:^|\\s)@([a-zA-Z0-9_]{1,30})$/)
    if (!match?.[1]) { setMentionUsers([]); return }
    try {
      const response = await fetch(`/api/search?type=user&q=${encodeURIComponent(match[1])}&limit=6`, { cache: 'no-store' })
      const data = await response.json()
      if (requestId !== mentionRequestRef.current) return
      setMentionUsers(response.ok && data.success ? (data.data?.users || []) : [])
    } catch {
      if (requestId === mentionRequestRef.current) setMentionUsers([])
    }
  }

  function chooseMention(user: User) {
    setContent(value => value.replace(/@[a-zA-Z0-9_]{1,30}$/, `@${user.username} `))
    setSelectedMentions(value => value.includes(user.id) ? value : [...value, user.id])
    setMentionUsers([])
  }

  async function submitComment() {
    if ((!content.trim() && commentImages.length === 0) || sending) return

    setSending(true)
    setError('')

    try {
      const mediaUrls: string[] = []
      for (const image of commentImages) mediaUrls.push(await uploadCommentImage(image.file))

      const response = await fetch(`/api/posts/${postId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: content.trim(),
          parentId: replyTo?.id || null,
          media: mediaUrls.map(url => ({ type: 'IMAGE', url })),
          mentions: selectedMentions,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal mengirim komentar')
      }

      setContent('')
      setSelectedMentions([])
      setMentionUsers([])
      setReplyTo(null)
      commentImages.forEach(image => URL.revokeObjectURL(image.preview))
      setCommentImages([])
      await loadData()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Terjadi kesalahan'
      )
    } finally {
      setSending(false)
    }
  }

  async function saveEdit() {
    if (!post || savingEdit) return

    setSavingEdit(true)
    setError('')

    try {
      const response = await fetch(`/api/posts/${postId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: editContent }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal mengedit postingan')
      }

      setEditing(false)
      await loadData()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengedit postingan'
      )
    } finally {
      setSavingEdit(false)
    }
  }

  async function deletePost() {
    if (!post || deleting) return

    if (
      !window.confirm(
        'Yakin ingin menghapus postingan ini? Tindakan ini tidak dapat dibatalkan.'
      )
    ) {
      return
    }

    setDeleting(true)
    setError('')

    try {
      const response = await fetch(`/api/posts/${postId}`, {
        method: 'DELETE',
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal menghapus postingan')
      }

      router.replace('/discover/posts')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghapus postingan'
      )
      setDeleting(false)
    }
  }

  async function saveCommentEdit(commentId: string) {
    if (!editingCommentContent.trim() || savingComment) return

    setSavingComment(true)
    setError('')

    try {
      const response = await fetch(
        `/api/posts/comments/${commentId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: editingCommentContent.trim(),
          }),
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal mengedit komentar')
      }

      setEditingCommentId(null)
      setEditingCommentContent('')
      await loadData()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengedit komentar'
      )
    } finally {
      setSavingComment(false)
    }
  }

  async function deleteComment(commentId: string) {
    if (deletingCommentId) return

    if (!window.confirm('Yakin ingin menghapus komentar ini?')) return

    setDeletingCommentId(commentId)
    setError('')

    try {
      const response = await fetch(
        `/api/posts/comments/${commentId}`,
        { method: 'DELETE' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal menghapus komentar')
      }

      if (replyTo?.id === commentId) setReplyTo(null)
      if (editingCommentId === commentId) {
        setEditingCommentId(null)
        setEditingCommentContent('')
      }

      await loadData()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghapus komentar'
      )
    } finally {
      setDeletingCommentId(null)
    }
  }

  async function togglePostLike() {
    if (!post || busyAction) return

    const liked = post.isLiked
    setBusyAction('post-like')

    try {
      const response = await fetch(`/api/posts/${postId}/like`, {
        method: liked ? 'DELETE' : 'POST',
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal memperbarui suka')
      }

      setPost((current) =>
        current
          ? {
              ...current,
              isLiked: !liked,
              _count: {
                ...current._count,
                likes: Math.max(
                  0,
                  current._count.likes + (liked ? -1 : 1)
                ),
              },
            }
          : current
      )
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memperbarui suka'
      )
    } finally {
      setBusyAction('')
    }
  }

  async function toggleBookmark() {
    if (!post || busyAction) return

    const bookmarked = post.isBookmarked
    setBusyAction('bookmark')

    try {
      const response = await fetch(
        `/api/posts/${postId}/bookmark`,
        { method: bookmarked ? 'DELETE' : 'POST' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal memperbarui bookmark')
      }

      setPost((current) =>
        current
          ? { ...current, isBookmarked: !bookmarked }
          : current
      )
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memperbarui bookmark'
      )
    } finally {
      setBusyAction('')
    }
  }

  async function toggleCommentLike(commentId: string, liked: boolean) {
    if (busyAction) return

    setBusyAction(`comment-${commentId}`)

    try {
      const response = await fetch(
        `/api/posts/comments/${commentId}/like`,
        { method: liked ? 'DELETE' : 'POST' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Gagal memperbarui suka komentar')
      }

      await loadData()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memperbarui suka komentar'
      )
    } finally {
      setBusyAction('')
    }
  }

  async function toggleCommentReaction(commentId: string, reaction: string | null) {
    if (busyAction) return
    setBusyAction(`reaction-${commentId}`)
    try {
      const response = await fetch(`/api/posts/comments/${commentId}/reaction`, { method: reaction ? 'POST' : 'DELETE', headers: { 'Content-Type': 'application/json' }, ...(reaction ? { body: JSON.stringify({ reaction }) } : {}) })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || 'Gagal memperbarui reaksi')
      await loadData()
    } catch (err) { setError(err instanceof Error ? err.message : 'Gagal memperbarui reaksi') }
    finally { setBusyAction('') }
  }

  function renderComment(comment: Comment, isReply = false) {
    const isEditingThis = editingCommentId === comment.id
    const isDeletingThis = deletingCommentId === comment.id

    return (
      <div
        key={comment.id}
        className={isReply ? 'ml-5 mt-3 sm:ml-10' : 'mt-5'}
      >
        <div className="flex items-start gap-3">
          <Avatar user={comment.user} size="small" />

          <div className="min-w-0 flex-1">
            <div className="rounded-xl border border-white/[0.07] bg-[#211923]/35 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`/profile/${comment.user.username}`}
                  className="truncate text-xs font-semibold hover:text-[#f3dce8]"
                >
                  {comment.user.displayName || comment.user.username}
                </Link>

                <span className="text-[10px] text-white/30">
                  {formatDate(comment.createdAt)}
                </span>
              </div>

              {isEditingThis ? (
                <div className="mt-2">
                  <textarea
                    value={editingCommentContent}
                    onChange={(event) =>
                      setEditingCommentContent(event.target.value)
                    }
                    maxLength={2000}
                    rows={3}
                    className="w-full resize-y rounded-xl border border-white/10 bg-[#211923] p-2 text-sm leading-6 outline-none focus:border-[#e7a9c6]/50"
                  />

                  <div className="mt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCommentId(null)
                        setEditingCommentContent('')
                      }}
                      disabled={savingComment}
                      className="rounded-lg px-3 py-2 text-xs text-white/60 hover:bg-white/10"
                    >
                      Batal
                    </button>

                    <button
                      type="button"
                      onClick={() => saveCommentEdit(comment.id)}
                      disabled={
                        !editingCommentContent.trim() || savingComment
                      }
                      className="flex items-center gap-1 rounded-lg bg-[#e7a9c6] px-3 py-2 text-xs font-semibold text-[#211923] disabled:opacity-40"
                    >
                      <Check size={13} />
                      {savingComment ? 'Menyimpan...' : 'Simpan'}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-white/75">
                  {comment.content}
                </p>
              )}

              {comment.media && comment.media.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {comment.media.map((item) => (
                    <a key={item.id} href={item.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-white/10 bg-black/20">
                      <img src={item.url} alt={item.altText || 'Media komentar'} loading="lazy" className="max-h-64 w-full object-contain" />
                    </a>
                  ))}
                </div>
              )}

              {comment.mentions && comment.mentions.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {comment.mentions.map(({ mentionedUser }) => (
                    <Link key={mentionedUser.id} href={`/profile/${mentionedUser.username}`} className="rounded-full border border-[#f3dce8]/10 bg-[#f3dce8]/[0.06] px-2 py-1 text-[10px] text-[#f3dce8]">@{mentionedUser.username}</Link>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2 px-2 text-xs text-white/45">
              {(['LIKE', 'LOVE', 'LAUGH', 'WOW', 'SAD', 'SUPPORT'] as const).map((reaction) => {
                const symbols: Record<string, string> = { LIKE: '👍', LOVE: '❤️', LAUGH: '😂', WOW: '😮', SAD: '😢', SUPPORT: '🤝' }
                const active = comment.myReaction === reaction
                const count = comment.reactionCounts?.[reaction] || 0
                return <button key={reaction} type="button" title={reaction} disabled={busyAction === `reaction-${comment.id}`} onClick={() => toggleCommentReaction(comment.id, active ? null : reaction)} className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 transition ${active ? 'border-[#f3dce8]/30 bg-[#f3dce8]/10 text-[#fff7fa]' : 'border-white/[0.06] hover:bg-white/[0.06]'}`}><span>{symbols[reaction]}</span>{count > 0 && <span>{count}</span>}</button>
              })}
              <button type="button" disabled={busyAction === `comment-${comment.id}`} onClick={() => toggleCommentLike(comment.id, comment.isLiked)} className="inline-flex items-center gap-1 hover:text-pink-200"><Heart size={13} fill={comment.isLiked ? 'currentColor' : 'none'} />{comment._count.likes}</button>

              <button
                type="button"
                onClick={() => setReplyTo(comment)}
                className="transition hover:text-[#f3dce8]"
              >
                Balas
              </button>

              {!comment.isOwner && !isEditingThis && (
                <ReportButton
                  targetType="POST_COMMENT"
                  targetId={comment.id}
                />
              )}

              {comment.isOwner && !isEditingThis && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCommentId(comment.id)
                      setEditingCommentContent(comment.content)
                    }}
                    className="inline-flex items-center gap-1 transition hover:text-[#e7a9c6]"
                  >
                    <Pencil size={12} />
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => deleteComment(comment.id)}
                    disabled={isDeletingThis}
                    className="inline-flex items-center gap-1 transition hover:text-red-300 disabled:opacity-40"
                  >
                    <Trash2 size={12} />
                    {isDeletingThis ? 'Menghapus...' : 'Hapus'}
                  </button>
                </>
              )}
            </div>

            {comment.replies?.map((reply) =>
              renderComment(reply, true)
            )}
          </div>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#211923] px-4 pb-24 pt-6 text-white">
        <div className="mx-auto max-w-2xl animate-pulse space-y-4">
          <div className="h-8 w-32 rounded-lg bg-white/[0.06]" />
          <div className="rounded-2xl border border-white/[0.08] bg-[#4b3042] p-4">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-full bg-white/[0.07]" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-28 rounded bg-white/[0.07]" />
                <div className="h-2.5 w-20 rounded bg-white/[0.05]" />
              </div>
            </div>
            <div className="mt-5 h-3 w-full rounded bg-white/[0.06]" />
            <div className="mt-2 h-3 w-3/4 rounded bg-white/[0.06]" />
            <div className="mt-5 h-40 rounded-xl bg-white/[0.04]" />
          </div>
        </div>
      </main>
    )
  }

  if (!post) {
    return (
      <main className="min-h-screen bg-[#211923] px-4 pb-24 pt-6 text-white">
        <div className="mx-auto max-w-2xl rounded-2xl border border-white/[0.08] bg-[#4b3042] px-5 py-16 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.04]">
            <MessageCircle size={24} className="text-[#f3dce8]/60" />
          </div>

          <h1 className="font-semibold">Postingan tidak tersedia</h1>

          <p className="mt-2 text-xs text-white/45">
            {error || 'Postingan mungkin sudah dihapus atau tidak dapat diakses.'}
          </p>

          <Link
            href="/discover/posts"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#e7a9c6] px-4 py-2.5 text-xs font-semibold text-[#211923]"
          >
            <ArrowLeft size={14} />
            Kembali ke Posts
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#211923] px-4 pb-28 pt-6 text-white sm:px-6">
      <div className="mx-auto max-w-2xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <Link
            href="/discover/posts"
            className="inline-flex items-center gap-2 text-sm text-white/55 transition hover:text-[#f3dce8]"
          >
            <ArrowLeft size={17} />
            Kembali ke Posts
          </Link>

          <button
            type="button"
            onClick={loadData}
            className="rounded-xl border border-white/[0.08] bg-white/[0.035] p-2 text-white/50 transition hover:text-[#f3dce8]"
            aria-label="Muat ulang"
          >
            <RefreshCw size={16} />
          </button>
        </div>

        {error && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-300/15 bg-red-300/[0.07] p-3 text-xs text-red-200">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError('')}
              className="shrink-0"
              aria-label="Tutup pesan"
            >
              <X size={15} />
            </button>
          </div>
        )}

        <article className="overflow-hidden rounded-2xl border border-[#e7a9c6]/15 bg-[#302331]/95 shadow-[0_8px_28px_rgba(0,0,0,0.14)]">
          <div className="flex items-center gap-3 border-b border-white/[0.06] bg-[#211923]/25 px-4 py-4 sm:px-5">
            <Avatar user={post.user} />

            <div className="min-w-0 flex-1">
              <Link
                href={`/profile/${post.user.username}`}
                className="block truncate font-[Cambria] text-base font-semibold transition hover:text-[#f3dce8]"
              >
                {post.user.displayName || post.user.username}
              </Link>

              <p className="mt-0.5 truncate text-[11px] text-white/40">
                @{post.user.username}
                {formatDate(post.createdAt) && (
                  <> · {formatDate(post.createdAt)}</>
                )}
              </p>
            </div>

            {!post.isOwner && (
              <ReportButton targetType="POST" targetId={post.id} />
            )}

            {post.isOwner && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditContent(post.content || '')
                    setEditing((value) => !value)
                  }}
                  disabled={deleting || savingEdit}
                  aria-label="Edit postingan"
                  className="rounded-xl p-2 text-white/55 transition hover:bg-white/10 hover:text-[#e7a9c6] disabled:opacity-40"
                >
                  {editing ? <X size={18} /> : <Pencil size={18} />}
                </button>

                <button
                  type="button"
                  onClick={deletePost}
                  disabled={deleting || savingEdit}
                  aria-label="Hapus postingan"
                  className="rounded-xl p-2 text-white/55 transition hover:bg-red-400/10 hover:text-red-300 disabled:opacity-40"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            )}
          </div>

          {editing ? (
            <div className="px-4 pb-4">
              <textarea
                value={editContent}
                onChange={(event) => setEditContent(event.target.value)}
                maxLength={5000}
                rows={5}
                placeholder="Tulis sesuatu..."
                className="w-full resize-y rounded-xl border border-white/10 bg-[#211923] p-3 text-sm leading-7 outline-none focus:border-[#e7a9c6]/50"
              />

              <div className="mt-2 flex items-center justify-between">
                <span className="text-xs text-white/35">
                  {editContent.length}/5000
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(false)
                      setEditContent(post.content || '')
                    }}
                    disabled={savingEdit}
                    className="rounded-xl px-3 py-2 text-xs text-white/60 hover:bg-white/10"
                  >
                    Batal
                  </button>

                  <button
                    type="button"
                    onClick={saveEdit}
                    disabled={savingEdit}
                    className="flex items-center gap-2 rounded-xl bg-[#e7a9c6] px-4 py-2 text-xs font-semibold text-[#211923] disabled:opacity-40"
                  >
                    <Check size={14} />
                    {savingEdit ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            post.content && (
              <p className="whitespace-pre-wrap break-words px-4 pb-5 font-[Times_New_Roman,serif] text-[15px] leading-7 text-white/85 sm:px-5">
                {post.content}
              </p>
            )
          )}

          {post.mediaUrls.length > 0 && (
            <div
              className={`grid gap-1.5 bg-[#211923]/35 ${
                post.mediaUrls.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {post.mediaUrls.map((url, index) => (
                <img
                  key={`${post.id}-${index}`}
                  src={url}
                  alt={`Media postingan ${index + 1}`}
                  loading="lazy"
                  className={`w-full bg-black/20 object-contain ${
                    post.mediaUrls.length === 1
                      ? 'max-h-[600px]'
                      : 'aspect-square max-h-80'
                  }`}
                />
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-5 border-t border-white/[0.07] bg-[#211923]/20 px-4 py-4 sm:px-5">
            <button
              type="button"
              onClick={togglePostLike}
              disabled={busyAction === 'post-like'}
              className={`flex items-center gap-2 text-sm transition disabled:opacity-40 ${
                post.isLiked
                  ? 'text-pink-300'
                  : 'text-white/55 hover:text-pink-200'
              }`}
            >
              <Heart
                size={19}
                fill={post.isLiked ? 'currentColor' : 'none'}
              />
              {post._count.likes}
            </button>

            <span className="flex items-center gap-2 text-sm text-white/55">
              <MessageCircle size={19} />
              {post._count.comments}
            </span>

            <ShareButton
              postId={post.id}
              postContent={post.content}
            />

            <button
              type="button"
              onClick={toggleBookmark}
              disabled={busyAction === 'bookmark'}
              aria-label={
                post.isBookmarked
                  ? 'Hapus bookmark'
                  : 'Simpan postingan'
              }
              className={`ml-auto transition disabled:opacity-40 ${
                post.isBookmarked
                  ? 'text-[#e7a9c6]'
                  : 'text-white/55 hover:text-[#f3dce8]'
              }`}
            >
              <Bookmark
                size={19}
                fill={post.isBookmarked ? 'currentColor' : 'none'}
              />
            </button>
          </div>
        </article>

        <section className="mt-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-[Cambria] text-lg font-semibold text-[#f6d9e7]">Komentar</h2>
              <p className="mt-1 text-xs text-white/40">
                {post._count.comments} komentar dan balasan
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#e7a9c6]/15 bg-[#302331]/85 p-3 sm:p-4">
            {replyTo && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-[#f3dce8]/10 bg-[#f3dce8]/[0.055] px-3 py-2 text-xs text-[#f3dce8]">
                <span className="truncate">
                  Membalas @{replyTo.user.username}
                </span>

                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="shrink-0 text-white/50 hover:text-white"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            <textarea
              value={content}
              onChange={(event) => { setContent(event.target.value); void findMentionUsers(event.target.value) }}
              placeholder={
                replyTo ? 'Tulis balasan...' : 'Tulis komentar...'
              }
              maxLength={2000}
              rows={3}
              className="w-full resize-none rounded-xl border border-white/[0.06] bg-[#211923]/70 p-3 text-sm leading-6 outline-none placeholder:text-white/30 focus:border-[#e7a9c6]/30"
            />

            {mentionUsers.length > 0 && (
              <div className="mb-2 overflow-hidden rounded-xl border border-[#f3dce8]/10 bg-[#211923]">
                {mentionUsers.map(user => <button key={user.id} type="button" onClick={() => chooseMention(user)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-white/[0.06]">{user.avatar ? <img src={user.avatar} alt="" className="h-7 w-7 rounded-full object-cover" /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#f3dce8]/10">{user.username[0]?.toUpperCase()}</span>}<span><b>{user.displayName || user.username}</b><span className="block text-white/40">@{user.username}</span></span></button>)}
              </div>
            )}

            {commentImages.length > 0 && (
              <div className="mt-3 grid grid-cols-4 gap-2">
                {commentImages.map((image, index) => (
                  <div key={`${image.file.name}-${index}`} className="relative aspect-square overflow-hidden rounded-lg bg-black/20">
                    <img src={image.preview} alt="Pratinjau media komentar" className="h-full w-full object-cover" />
                    <button type="button" onClick={() => removeCommentImage(index)} disabled={sending} aria-label="Hapus gambar" className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white"><X size={12} /></button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-[10px] text-white/35">{content.length}/2000</span>
                <button type="button" onClick={() => commentImageInputRef.current?.click()} disabled={sending || commentImages.length >= 4} className="inline-flex items-center gap-1.5 text-[11px] text-[#f3dce8]/75 transition hover:text-[#fff7fa] disabled:opacity-40"><ImagePlus size={14} /> Foto {commentImages.length}/4</button>
                <input ref={commentImageInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={event => { addCommentImages(event.target.files); event.target.value = '' }} />
              </div>

              <button
                type="button"
                onClick={submitComment}
                disabled={(!content.trim() && commentImages.length === 0) || sending}
                className="flex items-center gap-2 rounded-xl bg-[#e7a9c6] px-4 py-2.5 text-xs font-semibold text-[#211923] transition hover:bg-[#f3dce8] disabled:opacity-40"
              >
                <Send size={14} />
                {sending ? 'Mengirim...' : 'Kirim'}
              </button>
            </div>
          </div>

          {comments.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-5 py-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.04]">
                <MessageCircle size={21} className="text-[#f3dce8]/60" />
              </div>

              <p className="text-sm font-medium text-white/75">
                Belum ada komentar
              </p>

              <p className="mt-1 text-xs text-white/40">
                Jadilah yang pertama memulai percakapan.
              </p>
            </div>
          ) : (
            <div className="mt-5">
              {comments.map((comment) => renderComment(comment))}
              {commentsHasMore && (
                <button type="button" onClick={loadMoreComments} disabled={loadingMoreComments} className="mt-3 w-full rounded-xl border border-white/10 bg-white/[0.035] px-4 py-3 text-xs font-medium text-[#f3dce8] transition hover:bg-white/[0.07] disabled:opacity-50">
                  {loadingMoreComments ? 'Memuat komentar...' : 'Muat komentar sebelumnya'}
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
