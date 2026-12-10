'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Search, X, ChevronDown, Check, Star, BookOpen, Languages, User, Users, Eye } from 'lucide-react'

type SearchType = 'all' | 'series' | 'translator' | 'creator' | 'user' | 'community'
type SeriesItem = { id: string; title: string; slug: string; cover: string | null; type: string; status: string; label: string; rating: number; views: number; readingCount: number; is18Plus: boolean; isPremium: boolean; genres: { id: string; name: string; slug: string }[] }
type UserItem = { id: string; displayName: string | null; username: string; avatar: string | null; role: string; level: number }
type TranslatorItem = { id: string; userId: string; displayName: string | null; bio: string | null; languages: string[]; user: { displayName: string | null; username: string; avatar: string | null } }
type CreatorItem = { id: string; userId: string; displayName: string | null; bio: string | null; user: { displayName: string | null; username: string; avatar: string | null } }
type CommunityItem = { id: string; name: string; description: string | null; type: string; avatar: string | null }
type GenreItem = { id: string; name: string; slug: string; description: string | null }
type SearchResponse = { success: boolean; message?: string; data: { results: unknown[]; series: SeriesItem[]; users: UserItem[]; translators: TranslatorItem[]; creators: CreatorItem[]; communities: CommunityItem[]; genres: GenreItem[]; pagination: { page: number; limit: number; total: number; pages: number } } }

const tabs: { value: SearchType; label: string; icon: typeof Search }[] = [
  { value: 'all', label: 'Semua', icon: Search }, { value: 'series', label: 'Series', icon: BookOpen },
  { value: 'translator', label: 'Translator', icon: Languages }, { value: 'creator', label: 'Creator', icon: User },
  { value: 'user', label: 'User', icon: Users }, { value: 'community', label: 'Community', icon: Users },
]
const typeOptions = [{ value: '', label: 'Semua Tipe' }, { value: 'MANGA', label: 'Manga' }, { value: 'MANHWA', label: 'Manhwa' }, { value: 'MANHUA', label: 'Manhua' }, { value: 'NOVEL', label: 'Novel' }, { value: 'ONE_SHOT', label: 'One Shot' }]
const statusOptions = [{ value: '', label: 'Semua Status' }, { value: 'ONGOING', label: 'Ongoing' }, { value: 'COMPLETED', label: 'Completed' }, { value: 'HIATUS', label: 'Hiatus' }]
const sortOptions = [{ value: 'latest', label: 'Terbaru' }, { value: 'popular', label: 'Terpopuler' }, { value: 'rating', label: 'Rating' }, { value: 'a-z', label: 'A - Z' }, { value: 'z-a', label: 'Z - A' }]

function getInitialType(v: string | null): SearchType {
  return v === 'all' || v === 'series' || v === 'translator' || v === 'creator' || v === 'user' || v === 'community' ? v : 'all'
}
function formatNumber(v: number) { return v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${(v / 1_000).toFixed(1)}K` : String(v) }
function typeLabel(v: string) { return ({ MANGA: 'Manga', MANHWA: 'Manhwa', MANHUA: 'Manhua', NOVEL: 'Novel', ONE_SHOT: 'One Shot' } as Record<string, string>)[v] || v }
function statusLabel(v: string) { return ({ ONGOING: 'Ongoing', COMPLETED: 'Completed', HIATUS: 'Hiatus' } as Record<string, string>)[v] || v }
function statusStyle(v: string) {
  if (v === 'ONGOING') return 'border-emerald-300/20 bg-emerald-300/10 text-emerald-200'
  if (v === 'COMPLETED') return 'border-sky-300/20 bg-sky-300/10 text-sky-200'
  if (v === 'HIATUS') return 'border-amber-300/20 bg-amber-300/10 text-amber-200'
  return 'border-white/10 bg-white/[0.05] text-white/55'
}

export default function SearchContent() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [query, setQuery] = useState(searchParams.get('q') || '')
  const [type, setType] = useState<SearchType>(getInitialType(searchParams.get('type')))
  const [genre, setGenre] = useState<string[]>(searchParams.get('genre') ? searchParams.get('genre')!.split(',').filter(Boolean) : [])
  const [genreSearch, setGenreSearch] = useState('')
  const [status, setStatus] = useState(searchParams.get('status') || '')
  const [contentType, setContentType] = useState(searchParams.get('contentType') || '')
  const [sort, setSort] = useState(searchParams.get('sort') || 'latest')
  const [series, setSeries] = useState<SeriesItem[]>([])
  const [users, setUsers] = useState<UserItem[]>([])
  const [translators, setTranslators] = useState<TranslatorItem[]>([])
  const [creators, setCreators] = useState<CreatorItem[]>([])
  const [communities, setCommunities] = useState<CommunityItem[]>([])
  const [genres, setGenres] = useState<GenreItem[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [genresLoading, setGenresLoading] = useState(true)

  const updateUrl = useCallback((p = 1) => {
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (type !== 'all') params.set('type', type)
    if (genre.length) params.set('genre', genre.join(','))
    if (status) params.set('status', status)
    if (contentType) params.set('contentType', contentType)
    if (sort !== 'latest') params.set('sort', sort)
    if (p > 1) params.set('page', String(p))
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [contentType, genre, pathname, query, router, sort, status, type])

  const fetchGenres = useCallback(async () => {
    try {
      setGenresLoading(true)
      const res = await fetch('/api/search?type=all&limit=1', { cache: 'no-store' })
      const data = await res.json() as SearchResponse
      setGenres(res.ok && data.success ? data.data.genres || [] : [])
    } catch { setGenres([]) } finally { setGenresLoading(false) }
  }, [])

  const performSearch = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ type, page: String(p), limit: '20' })
      if (query.trim()) params.set('q', query.trim())
      if (genre.length) params.set('genre', genre.join(','))
      if (status) params.set('status', status)
      if (contentType) params.set('contentType', contentType)
      if (sort) params.set('sort', sort)
      const res = await fetch(`/api/search?${params.toString()}`, { cache: 'no-store' })
      const data = await res.json() as SearchResponse
      if (!res.ok || !data.success) throw new Error(data.message || 'Search failed')
      setSeries(data.data.series || []); setUsers(data.data.users || [])
      setTranslators(data.data.translators || []); setCreators(data.data.creators || [])
      setCommunities(data.data.communities || [])
      const next = data.data.pagination?.page || p
      setPage(next); setTotalPages(data.data.pagination?.pages || 0); setTotal(data.data.pagination?.total || 0)
      updateUrl(next)
    } catch {
      setSeries([]); setUsers([]); setTranslators([]); setCreators([]); setCommunities([])
      setTotal(0); setTotalPages(0)
    } finally { setLoading(false) }
  }, [contentType, genre, query, sort, status, type, updateUrl])

  useEffect(() => { fetchGenres() }, [fetchGenres])
  useEffect(() => {
    const p = Number(searchParams.get('page') || '1')
    performSearch(Number.isFinite(p) && p > 0 ? p : 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, genre, status, contentType, sort])

  const handleSearch = (e: FormEvent) => { e.preventDefault(); performSearch(1) }
  const handleTabChange = (v: SearchType) => {
    setType(v); setPage(1)
    if (v !== 'series' && v !== 'all') { setGenre([]); setStatus(''); setContentType(''); setSort('latest') }
  }
  const toggleGenre = (slug: string) => setGenre(old => old.includes(slug) ? old.filter(x => x !== slug) : [...old, slug])
  const clearFilters = () => { setGenre([]); setStatus(''); setContentType(''); setSort('latest'); setPage(1) }
  const hasFilters = genre.length > 0 || Boolean(status) || Boolean(contentType) || sort !== 'latest'
  const hasResults = series.length + users.length + translators.length + creators.length + communities.length > 0
  const showSeriesFilters = type === 'series' || type === 'all'

  return (
    <main className="min-h-screen">
      <div className="mx-auto w-full max-w-7xl px-3 pb-28 pt-5 sm:px-6 sm:pb-16 sm:pt-8 lg:px-8">
        <section className="mb-5 sm:mb-8">
          <div className="mb-2 flex items-center gap-3"><div className="h-7 w-1 rounded-full bg-violet-300 sm:h-8" /><h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Pencarian</h1></div>
          <p className="max-w-2xl pl-4 text-sm leading-6 text-white/45 sm:text-base">Cari manga, manhwa, manhua, novel, translator, creator, user, atau community di Ellaria.</p>
        </section>

        <form onSubmit={handleSearch} className="mb-6 flex flex-col gap-2.5 sm:mb-7 sm:flex-row">
          <div className="group relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-violet-300/55 group-focus-within:text-violet-300" />
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari komik, author, translator..." className="h-12 w-full rounded-2xl border border-white/10 bg-white/[0.045] pl-12 pr-4 text-sm text-white shadow-[0_8px_32px_rgba(0,0,0,0.18)] outline-none backdrop-blur-2xl transition placeholder:text-white/30 focus:border-violet-300/50 focus:bg-violet-300/[0.07] sm:h-14 sm:pl-14" />
          </div>
          <button type="submit" disabled={loading} className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-violet-300/30 bg-violet-400/15 px-6 text-sm font-semibold text-violet-100 shadow-[0_4px_24px_rgba(167,139,250,0.12)] backdrop-blur-xl transition hover:bg-violet-400/25 disabled:opacity-50 sm:h-14"><Search className="h-4 w-4" />{loading ? 'Mencari...' : 'Cari'}</button>
        </form>

        <section className="mb-5 sm:mb-6">
          <div className="-mx-3 overflow-x-auto px-3 pb-2 scrollbar-none sm:mx-0 sm:px-0">
            <div className="flex min-w-max gap-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.15)] backdrop-blur-2xl sm:gap-2 sm:p-2">
              {tabs.map(tab => { const Icon = tab.icon; const active = type === tab.value; return (
                <button key={tab.value} type="button" onClick={() => handleTabChange(tab.value)} className={`flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-all sm:h-11 sm:gap-2 sm:px-4 sm:text-sm ${active ? 'border border-violet-300/25 bg-violet-400/15 text-violet-200 shadow-[0_0_20px_rgba(167,139,250,0.10)]' : 'border border-transparent text-white/45 hover:border-white/10 hover:bg-white/[0.05] hover:text-white/85'}`}><Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />{tab.label}</button>
              )})}
            </div>
          </div>
        </section>

        {showSeriesFilters && <section className="mb-6 overflow-visible rounded-3xl border border-white/[0.10] bg-white/[0.035] shadow-[0_12px_40px_rgba(0,0,0,0.20)] backdrop-blur-2xl sm:mb-7">
          <div className="p-3 sm:p-4">
            <div className="flex flex-wrap items-center gap-2">
              <FilterSelect value={contentType} onChange={setContentType} options={typeOptions} />
              <FilterSelect value={status} onChange={setStatus} options={statusOptions} />
              {hasFilters && <button type="button" onClick={clearFilters} className="flex h-10 items-center gap-1.5 rounded-xl border border-rose-300/15 bg-rose-300/[0.06] px-3 text-xs text-rose-200/80 transition hover:border-rose-300/30 hover:bg-rose-300/10 sm:text-sm"><X className="h-4 w-4" />Reset</button>}
              <div className="ml-auto"><FilterSelect value={sort} onChange={setSort} options={sortOptions} /></div>
            </div>
            <div className="mt-4 rounded-2xl border border-white/[0.08] bg-gradient-to-br from-violet-300/[0.07] via-white/[0.025] to-transparent p-3.5 shadow-inner backdrop-blur-xl sm:p-5">
              <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div><div className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-violet-300" /><h3 className="text-sm font-semibold text-white">Jelajahi Genre</h3></div><p className="mt-1 text-xs text-white/40">Pilih satu atau beberapa genre untuk menyaring series.</p></div>
                <span className="w-fit rounded-full border border-violet-300/15 bg-violet-300/[0.07] px-3 py-1 text-xs text-violet-200/75">{genresLoading ? 'Memuat...' : `${genres.length} genre`}</span>
              </div>
              {!genresLoading && genres.length > 0 && <>
                <div className="relative mb-3"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" /><input type="search" value={genreSearch} onChange={e => setGenreSearch(e.target.value)} placeholder="Cari genre..." className="h-10 w-full rounded-xl border border-white/10 bg-black/20 pl-10 pr-3 text-sm text-white outline-none backdrop-blur-xl placeholder:text-white/30 focus:border-violet-300/50 sm:h-11" /></div>
                <div className="max-h-52 overflow-y-auto pr-1"><div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setGenre([])} className={`rounded-full border px-3 py-2 text-[11px] font-semibold transition-all sm:px-3.5 sm:text-xs ${genre.length === 0 ? 'border-violet-200/40 bg-violet-300/20 text-violet-100 shadow-[0_0_18px_rgba(167,139,250,0.12)]' : 'border-white/10 bg-white/[0.035] text-white/55 hover:border-violet-300/30 hover:bg-violet-300/[0.08]'}`}>Semua Genre</button>
                  {genres.filter(g => g.name.toLowerCase().includes(genreSearch.trim().toLowerCase())).map(g => { const active = genre.includes(g.slug); return <button key={g.id} type="button" onClick={() => toggleGenre(g.slug)} className={`rounded-full border px-3 py-2 text-[11px] font-medium transition-all sm:px-3.5 sm:text-xs ${active ? 'border-violet-200/40 bg-violet-300/20 text-violet-100 shadow-[0_0_18px_rgba(167,139,250,0.12)]' : 'border-white/10 bg-white/[0.035] text-white/55 hover:border-violet-300/30 hover:bg-violet-300/[0.08] hover:text-violet-100'}`}>{active && <Check className="mr-1 inline h-3 w-3" />}{g.name}</button> })}
                </div></div>
                {genre.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3"><span className="text-xs text-white/35">Terpilih:</span>{genre.map(slug => <button key={slug} type="button" onClick={() => toggleGenre(slug)} className="inline-flex items-center gap-1.5 rounded-full border border-violet-300/20 bg-violet-300/10 px-3 py-1.5 text-xs font-medium text-violet-100 transition hover:bg-violet-300/20">{genres.find(g => g.slug === slug)?.name || slug}<X className="h-3 w-3" /></button>)}</div>}
              </>}
              {!genresLoading && genres.length === 0 && <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-6 text-center text-sm text-white/40">Genre belum tersedia.</div>}
              {genresLoading && <div className="flex gap-2 overflow-hidden">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-9 w-20 animate-pulse rounded-full bg-white/[0.06]" />)}</div>}
            </div>
          </div>
        </section>}

        {!loading && <div className="mb-4 flex items-center justify-between gap-3"><div className="min-w-0 text-sm text-white/40">{query.trim() ? <>Hasil untuk <span className="font-medium text-white/75">&quot;{query.trim()}&quot;</span>{total > 0 && <span> · {total} hasil</span>}</> : <span>{type === 'series' ? 'Series' : type === 'all' ? 'Pencarian' : tabs.find(t => t.value === type)?.label || 'Hasil'}</span>}</div>{total > 0 && <span className="shrink-0 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-xs text-white/45">{total}</span>}</div>}
        {loading && <div className="rounded-3xl border border-white/[0.10] bg-white/[0.035] py-20 text-center shadow-[0_10px_35px_rgba(0,0,0,0.18)] backdrop-blur-2xl"><div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-[3px] border-violet-300/20 border-t-violet-300" /><p className="text-sm text-white/40">Mencari...</p></div>}
        {!loading && !hasResults && <div className="rounded-3xl border border-white/[0.10] bg-white/[0.035] px-5 py-16 text-center shadow-[0_10px_35px_rgba(0,0,0,0.18)] backdrop-blur-2xl sm:py-20"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-violet-300/10 bg-violet-300/10"><Search className="h-6 w-6 text-violet-200/70" /></div><h2 className="text-base font-semibold text-white sm:text-lg">Tidak ada hasil</h2><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-white/35">Coba gunakan kata kunci lain atau ubah filter pencarian.</p></div>}

        {!loading && <div className="space-y-8 sm:space-y-9">
          {series.length > 0 && <ResultSection title="Series" count={series.length}><div className="grid grid-cols-2 gap-2.5 min-[420px]:gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5 xl:grid-cols-6">{series.map(item => <SeriesCard key={item.id} item={item} />)}</div></ResultSection>}
          {translators.length > 0 && <ResultSection title="Translator" count={translators.length}><div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">{translators.map(item => <PersonCard key={item.id} href={`/profile/${item.user.username}`} avatar={item.user.avatar} name={item.displayName || item.user.username} username={item.displayName ? `@${item.user.username}` : undefined} description={item.bio} meta={item.languages.length ? item.languages.join(' · ') : 'Translator'} />)}</div></ResultSection>}
          {creators.length > 0 && <ResultSection title="Creator" count={creators.length}><div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">{creators.map(item => <PersonCard key={item.id} href={`/profile/${item.user.username}`} avatar={item.user.avatar} name={item.displayName || item.user.username} username={item.displayName ? `@${item.user.username}` : undefined} description={item.bio} meta="Creator" />)}</div></ResultSection>}
          {users.length > 0 && <ResultSection title="User" count={users.length}><div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">{users.map(item => <PersonCard key={item.id} href={`/profile/${item.username}`} avatar={item.avatar} name={item.displayName?.trim() || item.username} username={`@${item.username}`} meta={`Level ${item.level}`} />)}</div></ResultSection>}
          {communities.length > 0 && <ResultSection title="Community" count={communities.length}><div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">{communities.map(item => <CommunityCard key={item.id} item={item} />)}</div></ResultSection>}
          {users.length > 0 && <ResultSection title="User" count={users.length}><div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">{users.map(item => <PersonCard key={item.id} href={`/profile/${item.username}`} avatar={item.avatar} name={item.displayName?.trim() || item.username} username={`@${item.username}`} meta={`Level ${item.level}`} />)}</div></ResultSection>}
          {communities.length > 0 && <ResultSection title="Community" count={communities.length}><div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">{communities.map(item => <CommunityCard key={item.id} item={item} />)}</div></ResultSection>
        </div>}

        {!loading && totalPages > 1 && <div className="mt-8 flex items-center justify-center gap-2 sm:mt-10"><button type="button" disabled={page <= 1} onClick={() => performSearch(page - 1)} className="h-10 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs text-white/60 transition hover:border-violet-300/25 hover:bg-violet-300/[0.07] disabled:cursor-not-allowed disabled:opacity-25 sm:px-4 sm:text-sm">Sebelumnya</button><div className="flex h-10 items-center rounded-xl border border-violet-300/15 bg-violet-300/10 px-4 text-sm font-medium text-violet-200">{page}<span className="mx-1.5 text-violet-200/40">/</span>{totalPages}</div><button type="button" disabled={page >= totalPages} onClick={() => performSearch(page + 1)} className="h-10 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs text-white/60 transition hover:border-violet-300/25 hover:bg-violet-300/[0.07] disabled:cursor-not-allowed disabled:opacity-25 sm:px-4 sm:text-sm">Berikutnya</button></div>}
      </div>
    </main>
  )
}

function FilterSelect({ value, onChange, options }: { value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  const [open, setOpen] = useState(false)
  const selected = options.find(o => o.value === value) || options[0]
  return <div className="relative">
    <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="flex h-10 max-w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-3 text-xs text-white/80 shadow-[0_5px_20px_rgba(0,0,0,0.12)] backdrop-blur-xl transition hover:border-violet-300/30 hover:bg-violet-300/[0.08] sm:gap-3 sm:px-3.5 sm:text-sm"><span className="truncate">{selected.label}</span><ChevronDown className={`h-3.5 w-3.5 shrink-0 text-violet-200/65 transition-transform ${open ? 'rotate-180' : ''}`} /></button>
    {open && <div className="absolute left-0 top-[calc(100%+8px)] z-30 min-w-full overflow-hidden rounded-2xl border border-violet-200/15 bg-[#171326]/95 p-1.5 shadow-[0_16px_45px_rgba(0,0,0,0.45)] backdrop-blur-2xl">{options.map(o => { const active = o.value === value; return <button key={o.value} type="button" onClick={() => { onChange(o.value); setOpen(false) }} className={`flex w-full items-center justify-between gap-5 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-xs transition sm:text-sm ${active ? 'bg-violet-300/15 text-violet-100' : 'text-white/65 hover:bg-white/[0.07] hover:text-white'}`}>{o.label}{active && <Check className="h-4 w-4 text-violet-200" />}</button> })}</div>}
  </div>
}

function ResultSection({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return <section><div className="mb-3 flex items-center gap-3 sm:mb-4"><div className="h-6 w-1 rounded-full bg-violet-300 sm:h-7" /><h2 className="text-lg font-bold text-white sm:text-xl">{title}</h2><span className="rounded-full border border-white/[0.08] bg-white/[0.05] px-2 py-0.5 text-xs text-white/45">{count}</span></div>{children}</section>
}

function SeriesCard({ item }: { item: SeriesItem }) {
  return <Link href={`/series/${item.slug}`} className="group min-w-0">
    <article className="h-full overflow-hidden rounded-2xl border border-white/[0.10] bg-gradient-to-b from-white/[0.055] to-white/[0.025] shadow-[0_8px_26px_rgba(0,0,0,0.20)] backdrop-blur-xl transition duration-300 hover:-translate-y-1 hover:border-violet-300/30 hover:shadow-[0_12px_32px_rgba(167,139,250,0.13)]">
      <div className="relative aspect-[3/4] overflow-hidden bg-white/[0.04]">
        {item.cover ? <img src={item.cover} alt={item.title} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.045]" /> : <div className="flex h-full items-center justify-center"><BookOpen className="h-8 w-8 text-white/15" /></div>}
        <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/75 to-transparent" />
        <span className="absolute left-1.5 top-1.5 rounded-full border border-white/15 bg-black/55 px-2 py-1 text-[9px] font-semibold tracking-wide text-violet-100 shadow-lg backdrop-blur-xl sm:left-2 sm:top-2 sm:text-[10px]">{typeLabel(item.type)}</span>
        {item.isPremium && <span className="absolute right-1.5 top-1.5 rounded-full border border-amber-200/25 bg-amber-300/15 px-2 py-1 text-[9px] font-semibold text-amber-100 backdrop-blur-xl sm:right-2 sm:top-2 sm:text-[10px]">Premium</span>}
        {item.is18Plus && <span className="absolute bottom-2 left-2 rounded-full border border-rose-200/25 bg-rose-400/20 px-2 py-1 text-[9px] font-semibold text-rose-100 backdrop-blur-xl">18+</span>}
      </div>
      <div className="p-2.5 sm:p-3">
        <h3 className="line-clamp-2 min-h-[2.35rem] text-xs font-semibold leading-[1.2rem] text-white transition group-hover:text-violet-200 sm:min-h-[2.5rem] sm:text-sm sm:leading-5">{item.title}</h3>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5"><span className={`inline-flex items-center rounded-full border px-2 py-1 text-[9px] font-semibold sm:px-2.5 sm:text-[10px] ${statusStyle(item.status)}`}>{statusLabel(item.status)}</span><span className="flex shrink-0 items-center gap-1 text-[10px] text-amber-200/80 sm:text-[11px]"><Star className="h-3 w-3 fill-current" />{Number(item.rating || 0).toFixed(1)}</span></div>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[9px] text-white/40 sm:text-[10px]"><span className="flex items-center gap-1"><Eye className="h-3 w-3" />{formatNumber(item.views || 0)}</span>{item.readingCount > 0 && <><span>·</span><span>{formatNumber(item.readingCount)} baca</span></>}</div>
        {item.genres?.length > 0 && <div className="mt-2 flex gap-1 overflow-hidden">{item.genres.slice(0, 2).map(g => <span key={g.id} className="truncate rounded-full border border-violet-300/10 bg-violet-300/[0.07] px-1.5 py-1 text-[8px] font-medium text-violet-100/70 sm:px-2 sm:text-[9px]">{g.name}</span>)}{item.genres.length > 2 && <span className="shrink-0 rounded-full border border-white/[0.06] bg-white/[0.04] px-1.5 py-1 text-[8px] text-white/40 sm:px-2 sm:text-[9px]">+{item.genres.length - 2}</span>}</div>}
      </div>
    </article>
  </Link>
}

function PersonCard({ href, avatar, name, username, description, meta }: { href: string; avatar: string | null; name: string; username?: string; description?: string | null; meta?: string }) {
  return <Link href={href} className="group"><article className="flex min-h-[82px] items-center gap-3 rounded-2xl border border-white/[0.10] bg-white/[0.035] p-3 shadow-[0_8px_25px_rgba(0,0,0,0.15)] backdrop-blur-xl transition duration-300 hover:border-violet-300/30 hover:bg-violet-300/[0.06] sm:min-h-[88px] sm:p-4">
    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-violet-300/10 bg-violet-300/10 sm:h-12 sm:w-12">{avatar ? <img src={avatar} alt={name} loading="lazy" className="h-full w-full object-cover" /> : <User className="h-5 w-5 text-violet-200/70" />}</div>
    <div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold text-white group-hover:text-violet-200">{name}</h3>{username && <p className="mt-0.5 truncate text-xs text-white/35">{username}</p>}{description && <p className="mt-1 line-clamp-1 text-xs text-white/40">{description}</p>}{meta && <p className="mt-1 truncate text-[11px] text-violet-200/65">{meta}</p>}</div>
  </article></Link>
}
function CommunityCard({ item }: { item: CommunityItem }) {
  return <article className="rounded-2xl border border-white/[0.10] bg-white/[0.035] p-3.5 shadow-[0_8px_25px_rgba(0,0,0,0.15)] backdrop-blur-xl transition duration-300 hover:border-violet-300/30 hover:bg-violet-300/[0.06] sm:p-4"><div className="flex items-center gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-violet-300/10 bg-violet-300/10 sm:h-12 sm:w-12">{item.avatar ? <img src={item.avatar} alt={item.name} loading="lazy" className="h-full w-full object-cover" /> : <Users className="h-5 w-5 text-violet-200/70" />}</div><div className="min-w-0"><h3 className="truncate text-sm font-semibold text-white">{item.name}</h3><p className="mt-1 text-xs capitalize text-white/35">{item.type}</p></div></div>{item.description && <p className="mt-3 line-clamp-2 text-xs leading-5 text-white/45">{item.description}</p>}</article>
}
