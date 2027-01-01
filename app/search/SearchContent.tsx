
"use client"

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { Search, X, Check, Star, BookOpen, Languages, User, Users, Eye, ChevronLeft, ChevronRight } from "lucide-react"

type SearchType = "all" | "series" | "translator" | "creator" | "user" | "community"
type Genre = { id: string; name: string; slug: string; description?: string | null }
type SeriesItem = { id: string; title: string; slug: string; cover: string | null; type: string; status: string; label: string; rating: number; views: number; readingCount: number; is18Plus: boolean; isPremium: boolean; genres: Genre[] }
type UserItem = { id: string; displayName: string | null; username: string; avatar: string | null; role: string; level: number }
type TranslatorItem = { id: string; userId: string; displayName: string | null; bio: string | null; languages: string[]; user: { displayName: string | null; username: string; avatar: string | null } }
type CreatorItem = { id: string; userId: string; displayName: string | null; bio: string | null; user: { displayName: string | null; username: string; avatar: string | null } }
type CommunityItem = { id: string; name: string; description: string | null; type: string; avatar: string | null }
type SearchResponse = { success: boolean; message?: string; data: { series: SeriesItem[]; users: UserItem[]; translators: TranslatorItem[]; creators: CreatorItem[]; communities: CommunityItem[]; genres: Genre[]; pagination: { page: number; limit: number; total: number; pages: number } } }

const tabs: { value: SearchType; label: string; icon: typeof Search }[] = [
  { value: "all", label: "Semua", icon: Search },
  { value: "series", label: "Series", icon: BookOpen },
  { value: "translator", label: "Translator", icon: Languages },
  { value: "creator", label: "Creator", icon: User },
  { value: "user", label: "User", icon: Users },
  { value: "community", label: "Community", icon: Users },
]

const typeOptions = [
  { value: "", label: "Semua Tipe" },
  { value: "MANGA", label: "Manga" },
  { value: "MANHWA", label: "Manhwa" },
  { value: "MANHUA", label: "Manhua" },
  { value: "NOVEL", label: "Novel" },
  { value: "ONE_SHOT", label: "One Shot" },
]

const statusOptions = [
  { value: "", label: "Semua Status" },
  { value: "ONGOING", label: "Ongoing" },
  { value: "COMPLETED", label: "Completed" },
  { value: "HIATUS", label: "Hiatus" },
]

const sortOptions = [
  { value: "latest", label: "Terbaru" },
  { value: "popular", label: "Terpopuler" },
  { value: "rating", label: "Rating" },
  { value: "a-z", label: "A - Z" },
  { value: "z-a", label: "Z - A" },
]

function initialType(value: string | null): SearchType {
  return tabs.some(tab => tab.value === value)
    ? value as SearchType
    : "all"
}

function fmt(value: number) {
  return value >= 1e6
    ? `${(value / 1e6).toFixed(1)}M`
    : value >= 1e3
      ? `${(value / 1e3).toFixed(1)}K`
      : String(value)
}

function typeLabel(value: string) {
  return ({
    MANGA: "Manga",
    MANHWA: "Manhwa",
    MANHUA: "Manhua",
    NOVEL: "Novel",
    ONE_SHOT: "One Shot",
  } as Record<string, string>)[value] || value
}

function statusStyle(value: string) {
  if (value === "ONGOING") return "border-emerald-300/20 bg-emerald-300/10 text-emerald-200"
  if (value === "COMPLETED") return "border-rose-300/20 bg-rose-300/10 text-rose-200"
  if (value === "HIATUS") return "border-amber-300/20 bg-amber-300/10 text-amber-200"
  return "border-[#97A7D3]/30 bg-[#F7F9FC] text-[#64718a]"
}

export default function SearchContent() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [query, setQuery] = useState(searchParams.get("q") || "")
  const [type, setType] = useState<SearchType>(initialType(searchParams.get("type")))
  const [genre, setGenre] = useState<string[]>(searchParams.get("genre")?.split(",").filter(Boolean) || [])
  const [genreSearch, setGenreSearch] = useState("")
  const [status, setStatus] = useState(searchParams.get("status") || "")
  const [contentType, setContentType] = useState(searchParams.get("contentType") || "")
  const [sort, setSort] = useState(searchParams.get("sort") || "latest")

  const [series, setSeries] = useState<SeriesItem[]>([])
  const [users, setUsers] = useState<UserItem[]>([])
  const [translators, setTranslators] = useState<TranslatorItem[]>([])
  const [creators, setCreators] = useState<CreatorItem[]>([])
  const [communities, setCommunities] = useState<CommunityItem[]>([])
  const [genres, setGenres] = useState<Genre[]>([])

  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [genresLoading, setGenresLoading] = useState(true)
  const [error, setError] = useState("")
  const searchRequestRef = useRef(0)

  const updateUrl = useCallback((p = 1) => {
    const params = new URLSearchParams()

    if (query.trim()) params.set("q", query.trim())
    if (type !== "all") params.set("type", type)
    if (genre.length) params.set("genre", genre.join(","))
    if (status) params.set("status", status)
    if (contentType) params.set("contentType", contentType)
    if (sort !== "latest") params.set("sort", sort)
    if (p > 1) params.set("page", String(p))

    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [contentType, genre, pathname, query, router, sort, status, type])

  const fetchGenres = useCallback(async () => {
    try {
      setGenresLoading(true)

      const res = await fetch("/api/search?type=all&limit=1", {
        cache: "no-store",
      })

      const data = await res.json() as SearchResponse

      setGenres(res.ok && data.success ? data.data.genres || [] : [])
    } catch {
      setGenres([])
    } finally {
      setGenresLoading(false)
    }
  }, [])

  const performSearch = useCallback(async (p = 1) => {
    const requestId = ++searchRequestRef.current
    setLoading(true)
    setError("")

    try {
      const params = new URLSearchParams({
        type,
        page: String(p),
        limit: "20",
      })

      if (query.trim()) params.set("q", query.trim())
      if (genre.length) params.set("genre", genre.join(","))
      if (status) params.set("status", status)
      if (contentType) params.set("contentType", contentType)
      if (sort) params.set("sort", sort)

      const res = await fetch(`/api/search?${params.toString()}`, {
        cache: "no-store",
      })

      const data = await res.json() as SearchResponse
      if (requestId !== searchRequestRef.current) return

      if (!res.ok || !data.success) {
        throw new Error(data.message || "Search failed")
      }

      setSeries(data.data.series || [])
      setUsers(data.data.users || [])
      setTranslators(data.data.translators || [])
      setCreators(data.data.creators || [])
      setCommunities(data.data.communities || [])

      const pagination = data.data.pagination

      setPage(pagination?.page || p)
      setTotalPages(pagination?.pages || 0)
      setTotal(pagination?.total || 0)

      updateUrl(pagination?.page || p)
    } catch {
      if (requestId !== searchRequestRef.current) return
      setSeries([])
      setUsers([])
      setTranslators([])
      setCreators([])
      setCommunities([])
      setTotal(0)
      setTotalPages(0)
      setError("Pencarian gagal. Periksa koneksi internet lalu coba lagi.")
    } finally {
      if (requestId === searchRequestRef.current) setLoading(false)
    }
  }, [contentType, genre, query, sort, status, type, updateUrl])

  useEffect(() => {
    void fetchGenres()
  }, [fetchGenres])

  useEffect(() => {
    const p = Number(searchParams.get("page") || "1")

    void performSearch(
      Number.isFinite(p) && p > 0 ? p : 1
    )

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, genre, status, contentType, sort])

  const handleSearch = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    void performSearch(1)
  }

  const changeTab = (next: SearchType) => {
    setType(next)
    setPage(1)

    if (next !== "series" && next !== "all") {
      setGenre([])
      setStatus("")
      setContentType("")
      setSort("latest")
    }
  }

  const toggleGenre = (slug: string) => {
    setGenre(old =>
      old.includes(slug)
        ? old.filter(x => x !== slug)
        : [...old, slug]
    )
  }

  const clearFilters = () => {
    setGenre([])
    setStatus("")
    setContentType("")
    setSort("latest")
    setPage(1)
  }

  const hasFilters =
    genre.length > 0 ||
    Boolean(status) ||
    Boolean(contentType) ||
    sort !== "latest"

  const hasResults =
    series.length +
    users.length +
    translators.length +
    creators.length +
    communities.length > 0

  const showSeriesFilters = type === "series" || type === "all"

  return (
    <main className="min-h-screen">
      <div className="mx-auto w-full max-w-7xl px-3 pb-28 pt-5 sm:px-6 sm:pb-16 sm:pt-8 lg:px-8">

        <header className="mb-5 sm:mb-8">
          <div className="mb-2 flex items-center gap-3">
            <div className="h-7 w-1 rounded-full bg-rose-300 sm:h-8" />
            <h1 className="text-2xl font-bold text-[#34496f] sm:text-3xl">Pencarian</h1>
          </div>

          <p className="pl-4 text-sm leading-6 text-[#748198] sm:text-base">
            Cari manga, manhwa, manhua, novel, translator, creator, user, atau community di Ellaria.
          </p>
        </header>

        <form onSubmit={handleSearch} className="mb-6 flex flex-col gap-2.5 sm:mb-7 sm:flex-row">
          <div className="group relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-rose-300/55" />

            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Cari komik, author, translator..."
              className="h-12 w-full rounded-2xl border border-[#97A7D3]/30 bg-white/[0.045] pl-12 pr-4 text-sm text-[#34496f] outline-none backdrop-blur-2xl placeholder:text-[#8793A7] focus:border-rose-300/50 sm:h-14"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-rose-300/30 bg-rose-400/15 px-6 text-sm font-semibold text-rose-100 backdrop-blur-xl disabled:opacity-50 sm:h-14"
          >
            <Search className="h-4 w-4" />
            {loading ? "Mencari..." : "Cari"}
          </button>
        </form>

        <nav className="mb-5 overflow-x-auto pb-2 sm:mb-6">
          <div className="flex min-w-max gap-1.5 rounded-2xl border border-[#97A7D3]/30 bg-white p-1.5 backdrop-blur-2xl">
            {tabs.map(tab => {
              const Icon = tab.icon
              const active = type === tab.value

              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => changeTab(tab.value)}
                  className={`flex h-10 items-center gap-2 rounded-xl border px-3 text-xs transition sm:h-11 sm:px-4 sm:text-sm ${
                    active
                      ? "border-rose-300/25 bg-rose-400/15 text-rose-200"
                      : "border-transparent text-[#748198] hover:bg-[#F7F9FC]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              )
            })}
          </div>
        </nav>

        {showSeriesFilters && (
          <section className="mb-6 rounded-3xl border border-[#97A7D3]/30 bg-white/[0.035] p-3 backdrop-blur-2xl sm:p-4">
            <div className="flex flex-wrap items-center gap-2">
              <FilterSelect value={contentType} onChange={setContentType} options={typeOptions} />
              <FilterSelect value={status} onChange={setStatus} options={statusOptions} />

              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="flex h-10 items-center gap-1 rounded-xl border border-rose-300/15 bg-rose-300/[0.06] px-3 text-xs text-rose-200"
                >
                  <X className="h-4 w-4" />
                  Reset
                </button>
              )}

              <div className="ml-auto">
                <FilterSelect value={sort} onChange={setSort} options={sortOptions} />
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-[#97A7D3]/30 bg-rose-300/[0.045] p-3.5 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#34496f]">Jelajahi Genre</h3>
                  <p className="mt-1 text-xs text-[#748198]">Pilih satu atau beberapa genre.</p>
                </div>

                <span className="text-xs text-rose-200/70">
                  {genresLoading ? "Memuat..." : `${genres.length} genre`}
                </span>
              </div>

              {!genresLoading && genres.length > 0 && (
                <>
                  <input
                    type="search"
                    value={genreSearch}
                    onChange={e => setGenreSearch(e.target.value)}
                    placeholder="Cari genre..."
                    className="mb-3 h-10 w-full rounded-xl border border-[#97A7D3]/30 bg-[#E7ECF5] px-3 text-sm text-[#34496f] outline-none placeholder:text-[#8793A7] focus:border-rose-300/50"
                  />

                  <div className="flex max-h-52 flex-wrap gap-2 overflow-y-auto">
                    <button
                      type="button"
                      onClick={() => setGenre([])}
                      className={`rounded-full border px-3 py-2 text-xs ${
                        genre.length === 0
                          ? "border-rose-200/40 bg-rose-300/20 text-rose-100"
                          : "border-[#97A7D3]/30 bg-white/[0.035] text-[#64718a]"
                      }`}
                    >
                      Semua Genre
                    </button>

                    {genres
                      .filter(g => g.name.toLowerCase().includes(genreSearch.trim().toLowerCase()))
                      .map(g => {
                        const active = genre.includes(g.slug)

                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => toggleGenre(g.slug)}
                            className={`rounded-full border px-3 py-2 text-xs ${
                              active
                                ? "border-rose-200/40 bg-rose-300/20 text-rose-100"
                                : "border-[#97A7D3]/30 bg-white/[0.035] text-[#64718a]"
                            }`}
                          >
                            {active && <Check className="mr-1 inline h-3 w-3" />}
                            {g.name}
                          </button>
                        )
                      })}
                  </div>

                  {genre.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-[#97A7D3]/25 pt-3">
                      {genre.map(slug => (
                        <button
                          key={slug}
                          type="button"
                          onClick={() => toggleGenre(slug)}
                          className="rounded-full border border-rose-300/20 bg-rose-300/10 px-3 py-1.5 text-xs text-rose-100"
                        >
                          {genres.find(g => g.slug === slug)?.name || slug}
                          {" "}
                          <X className="inline h-3 w-3" />
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}

              {!genresLoading && genres.length === 0 && (
                <p className="py-4 text-center text-sm text-[#748198]">
                  Genre belum tersedia.
                </p>
              )}

              {genresLoading && (
                <p className="py-3 text-xs text-[#748198]">Memuat genre...</p>
              )}
            </div>
          </section>
        )}

        {!loading && !error && (
          <div className="mb-4 flex items-center justify-between text-sm text-[#748198]">
            <span>
              {query.trim()
                ? <>Hasil untuk <b className="text-[#53668e]">&quot;{query.trim()}&quot;</b></>
                : tabs.find(t => t.value === type)?.label}
            </span>

            {total > 0 && <span>{total} hasil</span>}
          </div>
        )}

        {loading && (
          <div className="rounded-3xl border border-[#97A7D3]/30 bg-white/[0.035] py-20 text-center text-sm text-[#64718a]">
            <div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-[3px] border-rose-300/20 border-t-rose-300" />
            Mencari...
          </div>
        )}

        {!loading && error && (
          <div className="rounded-3xl border border-rose-300/20 bg-rose-300/[0.05] px-5 py-10 text-center">
            <p className="text-sm text-rose-200">{error}</p>

            <button
              type="button"
              onClick={() => void performSearch(1)}
              className="mt-4 rounded-xl border border-[#97A7D3]/30 bg-white/10 px-4 py-2 text-sm text-[#34496f]"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {!loading && !error && !hasResults && (
          <div className="rounded-3xl border border-[#97A7D3]/30 bg-white/[0.035] px-5 py-16 text-center">
            <Search className="mx-auto mb-4 h-8 w-8 text-rose-200/70" />
            <h2 className="font-semibold text-[#34496f]">Tidak ada hasil</h2>
            <p className="mt-2 text-sm text-[#748198]">
              Coba kata kunci lain atau ubah filter pencarian.
            </p>
          </div>
        )}

        {!loading && !error && (
          <div className="space-y-8">
            {series.length > 0 && (
              <ResultSection title="Series" count={series.length}>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5 xl:grid-cols-6">
                  {series.map(item => <SeriesCard key={item.id} item={item} />)}
                </div>
              </ResultSection>
            )}

            {translators.length > 0 && (
              <ResultSection title="Translator" count={translators.length}>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {translators.map(item => (
                    <PersonCard
                      key={item.id}
                      href={`/profile/${item.user.username}`}
                      avatar={item.user.avatar}
                      name={item.displayName || item.user.displayName || item.user.username}
                      username={`@${item.user.username}`}
                      description={item.bio}
                      meta={item.languages.length ? item.languages.join(" · ") : "Translator"}
                    />
                  ))}
                </div>
              </ResultSection>
            )}

            {creators.length > 0 && (
              <ResultSection title="Creator" count={creators.length}>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {creators.map(item => (
                    <PersonCard
                      key={item.id}
                      href={`/profile/${item.user.username}`}
                      avatar={item.user.avatar}
                      name={item.displayName || item.user.displayName || item.user.username}
                      username={`@${item.user.username}`}
                      description={item.bio}
                      meta="Creator"
                    />
                  ))}
                </div>
              </ResultSection>
            )}

            {users.length > 0 && (
              <ResultSection title="User" count={users.length}>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {users.map(item => (
                    <PersonCard
                      key={item.id}
                      href={`/profile/${item.username}`}
                      avatar={item.avatar}
                      name={item.displayName?.trim() || item.username}
                      username={`@${item.username}`}
                      meta={`Level ${item.level}`}
                    />
                  ))}
                </div>
              </ResultSection>
            )}

            {communities.length > 0 && (
              <ResultSection title="Community" count={communities.length}>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {communities.map(item => (
                    <CommunityCard key={item.id} item={item} />
                  ))}
                </div>
              </ResultSection>
            )}
          </div>
        )}

        {!loading && !error && totalPages > 1 && (
          <div className="mt-8 flex items-center justify-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => void performSearch(page - 1)}
              className="flex h-10 items-center gap-1 rounded-xl border border-[#97A7D3]/30 bg-[#F7F9FC] px-3 text-xs text-[#64718a] disabled:opacity-25"
            >
              <ChevronLeft className="h-4 w-4" />
              Sebelumnya
            </button>

            <span className="flex h-10 items-center rounded-xl border border-rose-300/15 bg-rose-300/10 px-4 text-sm text-rose-200">
              {page} / {totalPages}
            </span>

            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => void performSearch(page + 1)}
              className="flex h-10 items-center gap-1 rounded-xl border border-[#97A7D3]/30 bg-[#F7F9FC] px-3 text-xs text-[#64718a] disabled:opacity-25"
            >
              Berikutnya
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </main>
  )
}

function FilterSelect({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  const [open, setOpen] = useState(false)
  const selected = options.find(o => o.value === value) || options[0]

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        className="flex h-10 items-center gap-2 rounded-xl border border-[#97A7D3]/30 bg-white/[0.045] px-3 text-xs text-[#53668e] backdrop-blur-xl hover:border-rose-300/30"
      >
        {selected.label}
        <span className={open ? "rotate-180" : ""}>⌄</span>
      </button>

      {open && (
        <div className="absolute left-0 top-[calc(100%+8px)] z-30 min-w-full rounded-2xl border border-rose-200/15 bg-[#FFFFFF]/95 p-1.5 shadow-xl backdrop-blur-2xl">
          {options.map(o => {
            const active = o.value === value

            return (
              <button
                key={o.value}
                type="button"
                onClick={() => {
                  onChange(o.value)
                  setOpen(false)
                }}
                className={`flex w-full items-center justify-between gap-4 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-xs ${
                  active
                    ? "bg-rose-300/15 text-rose-100"
                    : "text-[#34496f]/65 hover:bg-[#E7ECF5]"
                }`}
              >
                {o.label}
                {active && <Check className="h-4 w-4" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function ResultSection({
  title,
  count,
  children,
}: {
  title: string
  count: number
  children: ReactNode
}) {
  return (
    <section>
      <div className="mb-3 flex items-center gap-3">
        <div className="h-6 w-1 rounded-full bg-rose-300" />
        <h2 className="text-lg font-bold text-[#34496f]">{title}</h2>
        <span className="rounded-full border border-[#97A7D3]/30 bg-[#F7F9FC] px-2 py-0.5 text-xs text-[#748198]">
          {count}
        </span>
      </div>
      {children}
    </section>
  )
}

function SeriesCard({ item }: { item: SeriesItem }) {
  return (
    <Link href={`/series/${item.slug}`} className="group min-w-0">
      <article className="h-full overflow-hidden rounded-2xl border border-[#97A7D3]/30 bg-white/[0.035] shadow-lg backdrop-blur-xl transition hover:-translate-y-1 hover:border-rose-300/30">
        <div className="relative aspect-[3/4] overflow-hidden bg-[#F7F9FC]">
          {item.cover ? (
            <img
              src={item.cover}
              alt={item.title}
              loading="lazy"
              className="h-full w-full object-cover transition group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full items-center justify-center">
              <BookOpen className="h-8 w-8 text-[#AAB4C4]" />
            </div>
          )}

          <span className="absolute left-2 top-2 rounded-full border border-white/15 bg-black/55 px-2 py-1 text-[10px] text-rose-100">
            {typeLabel(item.type)}
          </span>

          {item.isPremium && (
            <span className="absolute right-2 top-2 rounded-full bg-amber-300/15 px-2 py-1 text-[10px] text-amber-100">
              Premium
            </span>
          )}

          {item.is18Plus && (
            <span className="absolute bottom-2 left-2 rounded-full bg-rose-400/20 px-2 py-1 text-[10px] text-rose-100">
              18+
            </span>
          )}
        </div>

        <div className="p-3">
          <h3 className="line-clamp-2 min-h-10 text-sm font-semibold text-[#34496f] group-hover:text-rose-200">
            {item.title}
          </h3>

          <div className="mt-2 flex items-center justify-between gap-1">
            <span className={`rounded-full border px-2 py-1 text-[10px] ${statusStyle(item.status)}`}>
              {item.status}
            </span>

            <span className="flex items-center gap-1 text-[11px] text-amber-200">
              <Star className="h-3 w-3 fill-current" />
              {Number(item.rating || 0).toFixed(1)}
            </span>
          </div>

          <div className="mt-2 flex items-center gap-2 text-[10px] text-[#748198]">
            <span className="flex items-center gap-1">
              <Eye className="h-3 w-3" />
              {fmt(item.views || 0)}
            </span>

            {item.readingCount > 0 && (
              <span>· {fmt(item.readingCount)} baca</span>
            )}
          </div>

          {item.genres?.length > 0 && (
            <div className="mt-2 flex gap-1 overflow-hidden">
              {item.genres.slice(0, 2).map(g => (
                <span
                  key={g.id}
                  className="truncate rounded-full bg-rose-300/[0.07] px-2 py-1 text-[9px] text-rose-100/70"
                >
                  {g.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </article>
    </Link>
  )
}

function PersonCard({
  href,
  avatar,
  name,
  username,
  description,
  meta,
}: {
  href: string
  avatar: string | null
  name: string
  username?: string
  description?: string | null
  meta?: string
}) {
  return (
    <Link href={href} className="group">
      <article className="flex min-h-[82px] items-center gap-3 rounded-2xl border border-[#97A7D3]/30 bg-white/[0.035] p-3 backdrop-blur-xl transition hover:border-rose-300/30 hover:bg-rose-300/[0.06]">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-rose-300/10 bg-rose-300/10">
          {avatar ? (
            <img src={avatar} alt={name} loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <User className="h-5 w-5 text-rose-200/70" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-[#34496f] group-hover:text-rose-200">
            {name}
          </h3>

          {username && (
            <p className="mt-0.5 truncate text-xs text-[#8793A7]">{username}</p>
          )}

          {description && (
            <p className="mt-1 line-clamp-1 text-xs text-[#748198]">{description}</p>
          )}

          {meta && (
            <p className="mt-1 truncate text-[11px] text-rose-200/65">{meta}</p>
          )}
        </div>
      </article>
    </Link>
  )
}

function CommunityCard({ item }: { item: CommunityItem }) {
  return (
    <article className="rounded-2xl border border-[#97A7D3]/30 bg-white/[0.035] p-3.5 backdrop-blur-xl transition hover:border-rose-300/30 hover:bg-rose-300/[0.06]">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-rose-300/10 bg-rose-300/10">
          {item.avatar ? (
            <img src={item.avatar} alt={item.name} loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <Users className="h-5 w-5 text-rose-200/70" />
          )}
        </div>

        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-[#34496f]">{item.name}</h3>
          <p className="mt-1 text-xs capitalize text-[#8793A7]">{item.type}</p>
        </div>
      </div>

      {item.description && (
        <p className="mt-3 line-clamp-2 text-xs leading-5 text-[#748198]">
          {item.description}
        </p>
      )}
    </article>
  )
}
