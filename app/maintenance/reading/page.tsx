
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { BookOpen, Compass, MessageCircle, Wrench } from 'lucide-react'
import { ROUTES } from '@/lib/routes'
import { getReadingMaintenance } from '@/lib/maintenance/reading'
import { withRuntimePrisma } from '@/lib/db/cloudflare'

export const dynamic = 'force-dynamic'

export default async function ReadingMaintenancePage() {
  return withRuntimePrisma(async (db) => {
  let settings

  try {
    settings = await getReadingMaintenance(db)
  } catch {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-5 py-12">
        <section className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-center">
          <Wrench className="mx-auto mb-4 text-amber-300" size={30} />
          <h1 className="text-xl font-semibold text-white">
            Status pembacaan belum tersedia
          </h1>
          <p className="mt-2 text-sm leading-6 text-white/60">
            Kami belum dapat memeriksa status layanan membaca. Silakan coba
            kembali beberapa saat lagi.
          </p>
          <Link
            href={ROUTES.home}
            className="mt-6 inline-flex rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-black"
          >
            Kembali ke Home
          </Link>
        </section>
      </main>
    )
  }

  if (!settings.enabled) {
    redirect(ROUTES.home)
  }

  const estimatedEnd = settings.estimatedEndAt
    ? new Date(settings.estimatedEndAt)
    : null

  const validEstimatedEnd =
    estimatedEnd && !Number.isNaN(estimatedEnd.getTime())

  return (
    <main className="flex min-h-[70vh] items-center justify-center px-5 py-12">
      <section className="w-full max-w-md text-center">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-300/20 bg-amber-300/10">
          <BookOpen size={30} className="text-amber-200" />
        </div>

        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-200/80">
          Ellaria Reading Maintenance
        </p>

        <h1 className="mt-3 text-2xl font-bold text-white">
          Sedang dalam Pemeliharaan
        </h1>

        <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-white/60">
          {settings.message}
        </p>

        {validEstimatedEnd && (
          <div className="mx-auto mt-6 max-w-xs rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3">
            <p className="text-xs text-white/45">
              Perkiraan layanan kembali
            </p>
            <p className="mt-1 text-sm font-semibold text-white">
              {estimatedEnd.toLocaleString('id-ID', {
                dateStyle: 'long',
                timeStyle: 'short',
              })}
            </p>
          </div>
        )}

        <p className="mt-6 text-xs leading-5 text-white/40">
          Untuk sementara, fitur membaca komik, manga, manhwa, dan novel
          tidak tersedia. Fitur sosial Ellaria tetap dapat digunakan
          selama layanan terkait beroperasi normal.
        </p>

        <div className="mt-7 flex items-center justify-center gap-3">
          <Link
            href={ROUTES.discover}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-black"
          >
            <Compass size={16} />
            Discover
          </Link>
          <Link
            href={ROUTES.chat}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-sm font-medium text-white"
          >
            <MessageCircle size={16} />
            Chat
          </Link>
        </div>
      </section>
    </main>
  )
  })
}
    
