'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock3,
  Cloud,
  Code2,
  Database,
  ExternalLink,
  GitBranch,
  Globe2,
  HardDrive,
  Layers3,
  LockKeyhole,
  Menu,
  RefreshCw,
  Rocket,
  Server,
  Settings2,
  ShieldCheck,
  X,
} from 'lucide-react'

type Service = {
  status: 'connected' | 'not_configured' | 'error'
  count: number | null
  items: Array<Record<string, unknown>>
  error?: string
}

type Overview = {
  success: boolean
  configured: boolean
  message?: string
  checkedAt?: string
  totals?: { workers: number | null; pages: number | null; buckets: number | null; hyperdrive: number | null }
  services?: {
    workers: Service
    pages: Service
    r2: Service
    hyperdrive: Service
  }
  error?: string
}

const navigation = [
  { label: 'Overview', icon: Layers3, active: true, phase: 'Aktif' },
  { label: 'Projects', icon: Boxes, phase: 'Tahap 3' },
  { label: 'Deployments', icon: Rocket, phase: 'Tahap 4' },
  { label: 'GitHub Integration', icon: GitBranch, phase: 'Tahap 3' },
  { label: 'Domains & DNS', icon: Globe2, phase: 'Tahap 5' },
  { label: 'Environment Variables', icon: LockKeyhole, phase: 'Tahap 4' },
  { label: 'Build Logs', icon: Code2, phase: 'Tahap 4' },
  { label: 'Runtime Logs', icon: Activity, phase: 'Tahap 5' },
  { label: 'Analytics', icon: Activity, phase: 'Tahap 6' },
  { label: 'Performance', icon: Clock3, phase: 'Tahap 6' },
  { label: 'Database', icon: Database, phase: 'Tahap 5' },
  { label: 'Storage', icon: HardDrive, phase: 'Tahap 5' },
  { label: 'Server Management', icon: Server, phase: 'Tahap 5' },
  { label: 'Security', icon: ShieldCheck, phase: 'Tahap 6' },
  { label: 'Team', icon: Boxes, phase: 'Tahap 6' },
  { label: 'Settings', icon: Settings2, phase: 'Tahap 2' },
]

function StatusPill({ status }: { status: Service['status'] }) {
  const styles = {
    connected: 'border-emerald-300/20 bg-emerald-300/10 text-emerald-200',
    not_configured: 'border-amber-200/20 bg-amber-200/10 text-amber-100',
    error: 'border-rose-300/20 bg-rose-300/10 text-rose-200',
  }
  const labels = {
    connected: 'Terhubung',
    not_configured: 'Belum dikonfigurasi',
    error: 'Perlu diperiksa',
  }
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-semibold ${styles[status]}`}>{labels[status]}</span>
}

function ServiceCard({ title, detail, icon: Icon, service }: {
  title: string
  detail: string
  icon: typeof Cloud
  service?: Service
}) {
  const status = service?.status ?? 'not_configured'
  return (
    <article className="rounded-2xl border border-sky-100/10 bg-[#1d3044]/80 p-4 shadow-[0_8px_28px_rgba(0,0,0,.12)]">
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-100/10 bg-sky-100/[0.07] text-sky-100"><Icon size={19} /></span>
        <StatusPill status={status} />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-white">{title}</h3>
      <p className="mt-1 text-xs leading-5 text-slate-400">{detail}</p>
      <div className="mt-4 flex items-end justify-between border-t border-white/[0.07] pt-3">
        <span className="text-[10px] uppercase tracking-[0.14em] text-slate-500">Resources</span>
        <span className="text-xl font-semibold tabular-nums text-slate-100">{service?.count ?? '—'}</span>
      </div>
      {service?.error && <p className="mt-2 break-words text-[11px] text-rose-200/80">{service.error}</p>}
    </article>
  )
}

export default function CloudOverviewPage() {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const loadOverview = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true)
    else setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/cloud/overview', { cache: 'no-store' })
      const data = await response.json() as Overview
      if (!response.ok || !data.success) {
        throw new Error(data.error === 'FORBIDDEN' ? 'Akses dashboard tidak diizinkan.' : data.error === 'UNAUTHORIZED' ? 'Sesi login berakhir. Silakan login kembali.' : 'Gagal mengambil status infrastruktur.')
      }
      setOverview(data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Terjadi kesalahan saat memuat dashboard.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => { void loadOverview() }, [loadOverview])

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-[68px] items-center justify-between border-b border-white/[0.08] px-5">
        <a href="/cloud" className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-200 text-[#122235]"><Cloud size={20} /></span>
          <span><span className="block text-sm font-bold tracking-wide text-white">ELLARIA CLOUD</span><span className="block text-[10px] text-slate-400">Hosting control plane</span></span>
        </a>
        <button type="button" onClick={() => setMobileMenuOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 lg:hidden" aria-label="Tutup menu"><X size={18} /></button>
      </div>
      <div className="px-4 pt-5">
        <p className="px-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-slate-500">Workspace</p>
        <div className="mt-2 flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.035] p-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-200/10 text-sky-100"><Boxes size={16} /></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-white">Personal workspace</span><span className="block text-[10px] text-slate-500">Founder access</span></span>
          <ChevronRight size={14} className="text-slate-500" />
        </div>
      </div>
      <nav aria-label="Cloud dashboard" className="mt-5 flex-1 space-y-1 overflow-y-auto px-3 pb-5">
        {navigation.map((item) => {
          const Icon = item.icon
          return (
            <div key={item.label} className={item.active ? 'flex items-center gap-3 rounded-xl border border-sky-200/15 bg-sky-200/[0.09] px-3 py-2.5 text-sky-100' : 'flex items-center gap-3 rounded-xl px-3 py-2.5 text-slate-400'}>
              <Icon size={16} />
              <span className="min-w-0 flex-1 text-xs font-medium">{item.label}</span>
              {item.active ? <span className="h-1.5 w-1.5 rounded-full bg-sky-200" /> : <span className="text-[9px] text-slate-600">{item.phase}</span>}
            </div>
          )
        })}
      </nav>
      <div className="border-t border-white/[0.08] p-4">
        <div className="rounded-xl border border-sky-100/10 bg-sky-100/[0.04] p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200"><ShieldCheck size={15} className="text-sky-200" /> Production protection</div>
          <p className="mt-1.5 text-[10px] leading-4 text-slate-500">Ellaria Production tetap berjalan di Vercel selama tahap pengembangan.</p>
        </div>
        <a href="https://ellaria-nine.vercel.app/" target="_blank" rel="noreferrer" className="mt-3 flex items-center justify-between px-2 text-[10px] text-slate-500 hover:text-sky-100">Buka Ellaria Production <ExternalLink size={12} /></a>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#111f2e] text-white">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[258px] border-r border-white/[0.08] bg-[#17283a] lg:block">{sidebar}</aside>
      {mobileMenuOpen && <div className="fixed inset-0 z-[60] bg-black/60 lg:hidden" onClick={() => setMobileMenuOpen(false)}><aside className="h-full w-[min(86vw,300px)] border-r border-white/10 bg-[#17283a]" onClick={(event) => event.stopPropagation()}>{sidebar}</aside></div>}

      <div className="min-h-screen lg:pl-[258px]">
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-white/[0.08] bg-[#142437]/90 px-4 backdrop-blur-xl sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => setMobileMenuOpen(true)} className="rounded-lg border border-white/10 p-2 text-slate-300 lg:hidden" aria-label="Buka menu"><Menu size={18} /></button>
            <div className="min-w-0"><p className="text-[10px] text-slate-500">Workspace / Overview</p><h1 className="truncate text-sm font-semibold text-white sm:text-base">Infrastructure overview</h1></div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-300/15 bg-emerald-300/[0.07] px-3 py-1.5 text-[10px] text-emerald-200 sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> Development mode</span>
            <button type="button" onClick={() => void loadOverview(true)} disabled={loading || refreshing} className="flex h-9 items-center gap-2 rounded-xl border border-sky-100/15 bg-sky-100/[0.06] px-3 text-xs font-medium text-sky-100 transition hover:bg-sky-100/10 disabled:opacity-50"><RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /><span className="hidden sm:inline">Refresh</span></button>
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-7 sm:py-8">
          <section className="relative overflow-hidden rounded-3xl border border-sky-100/10 bg-[linear-gradient(120deg,rgba(52,87,120,.42),rgba(28,47,67,.78)_55%,rgba(21,36,53,.9))] p-5 sm:p-7">
            <div className="pointer-events-none absolute -right-12 -top-24 h-64 w-64 rounded-full bg-sky-300/[0.07] blur-3xl" />
            <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <div className="inline-flex items-center gap-2 rounded-full border border-sky-100/15 bg-sky-100/[0.06] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-100"><Cloud size={13} /> Cloud control plane</div>
                <h2 className="mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl">Your infrastructure, <span className="text-sky-200">one place.</span></h2>
                <p className="mt-2 max-w-xl text-xs leading-6 text-slate-300 sm:text-sm">Pantau resource Cloudflare yang sudah terhubung. Deployment dan perpindahan hosting tetap terkunci sampai engine serta mekanisme rollback lolos pengujian.</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#102033]/50 px-4 py-3 md:min-w-[190px]">
                <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500">Environment</p>
                <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-white"><span className="h-2 w-2 rounded-full bg-amber-300" /> Development</p>
                <p className="mt-1 text-[10px] text-slate-500">Production migration locked</p>
              </div>
            </div>
          </section>

          {error && <div role="alert" className="mt-5 flex items-start gap-3 rounded-2xl border border-rose-300/20 bg-rose-300/[0.07] p-4 text-sm text-rose-100"><AlertCircle size={17} className="mt-0.5 shrink-0" /><div><p className="font-semibold">Dashboard tidak dapat dimuat</p><p className="mt-1 text-xs text-rose-100/70">{error}</p><button type="button" onClick={() => void loadOverview()} className="mt-3 text-xs font-semibold underline underline-offset-4">Coba lagi</button></div></div>}

          {!error && !loading && overview && !overview.configured && <div className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-200/20 bg-amber-200/[0.06] p-4"><AlertCircle size={17} className="mt-0.5 shrink-0 text-amber-200" /><div><p className="text-sm font-semibold text-amber-100">Cloudflare API belum dikonfigurasi</p><p className="mt-1 text-xs leading-5 text-amber-100/70">Dashboard sudah terhubung ke backend dan akses Founder sudah diperiksa. Tambahkan CLOUDFLARE_API_TOKEN dan CLOUDFLARE_ACCOUNT_ID sebagai environment variables server untuk membaca resource aktual. Nilai rahasia tidak boleh dimasukkan ke kode atau frontend.</p></div></div>}

          <div className="mt-7 flex items-end justify-between gap-3"><div><h2 className="text-sm font-semibold text-white">Connected services</h2><p className="mt-1 text-[11px] text-slate-500">Status diambil langsung dari Cloudflare API.</p></div>{overview?.checkedAt && <p className="text-[10px] text-slate-500">Checked {new Date(overview.checkedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</p>}</div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <ServiceCard title="Workers" detail="Serverless runtime dan edge functions." icon={Cloud} service={overview?.services?.workers} />
            <ServiceCard title="Pages" detail="Static sites dan dashboard hosting." icon={Globe2} service={overview?.services?.pages} />
            <ServiceCard title="R2 Storage" detail="Object storage untuk media dan asset." icon={HardDrive} service={overview?.services?.r2} />
            <ServiceCard title="Hyperdrive" detail="Koneksi database ke PostgreSQL Neon." icon={Database} service={overview?.services?.hyperdrive} />
          </div>

          <section className="mt-7 grid gap-4 xl:grid-cols-[1.3fr_.7fr]">
            <div className="rounded-2xl border border-white/[0.08] bg-[#1a2c40] p-4 sm:p-5">
              <div className="flex items-center justify-between"><div><h2 className="text-sm font-semibold text-white">Infrastructure resources</h2><p className="mt-1 text-[11px] text-slate-500">Resource yang dapat dibaca dari akun Cloudflare.</p></div><Boxes size={18} className="text-sky-200" /></div>
              <div className="mt-4 divide-y divide-white/[0.07]">
                {[
                  { name: 'Workers', count: overview?.totals?.workers, icon: Cloud },
                  { name: 'Pages projects', count: overview?.totals?.pages, icon: Globe2 },
                  { name: 'R2 buckets', count: overview?.totals?.buckets, icon: HardDrive },
                  { name: 'Hyperdrive configs', count: overview?.totals?.hyperdrive, icon: Database },
                ].map((item) => { const Icon = item.icon; return <div key={item.name} className="flex items-center gap-3 py-3"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.04] text-slate-300"><Icon size={15} /></span><span className="flex-1 text-xs text-slate-300">{item.name}</span><span className="text-sm font-semibold tabular-nums text-white">{loading ? '…' : item.count ?? '—'}</span></div> })}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#1a2c40] p-4 sm:p-5">
              <div className="flex items-center gap-2"><ShieldCheck size={17} className="text-sky-200" /><h2 className="text-sm font-semibold text-white">Deployment safeguards</h2></div>
              <div className="mt-4 space-y-3">
                {[
                  'Production Vercel tidak diubah',
                  'Database Production tidak disentuh',
                  'Secret hanya dibaca di server',
                  'Deployment engine belum diaktifkan',
                ].map((label) => <div key={label} className="flex items-start gap-2.5 text-xs text-slate-300"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-300" /><span>{label}</span></div>)}
              </div>
              <div className="mt-5 rounded-xl border border-sky-100/10 bg-sky-100/[0.04] p-3"><div className="flex items-center gap-2 text-[11px] font-semibold text-sky-100"><CircleHelp size={14} /> Safe by default</div><p className="mt-1 text-[10px] leading-4 text-slate-400">Dashboard ini hanya membaca status layanan. Tombol deploy, rollback, dan perubahan DNS belum tersedia pada tahap ini.</p></div>
            </div>
          </section>

          <div className="mt-7 flex flex-col justify-between gap-2 border-t border-white/[0.07] pt-4 text-[10px] text-slate-600 sm:flex-row"><span>Ellaria Cloud · Infrastructure Control Plane</span><span>Last refresh: {overview?.checkedAt ? new Date(overview.checkedAt).toLocaleString('id-ID') : loading ? 'Loading…' : 'Belum tersedia'}</span></div>
        </main>
      </div>
    </div>
  )
}
