
'use client'

export default function Announcement() {
  const announcementText =
    'Selamat datang di Ellaria. Nikmati manga, manhwa, manhua, novel, dan one shot favoritmu.'

  return (
    <div className="relative overflow-hidden border-y border-violet-300/10 bg-[#130d20]/55 backdrop-blur-xl">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-[#10091c] to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-[#10091c] to-transparent" />

      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
        <span className="z-20 shrink-0 rounded-lg border border-violet-300/20 bg-violet-400/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-violet-200 shadow-[0_0_18px_rgba(167,139,250,0.08)]">
          Info
        </span>

        <div className="relative flex w-full items-center overflow-hidden">
          <div className="animate-ticker flex w-max items-center space-x-12">
            {[0, 1, 2].map((item) => (
              <span
                key={item}
                aria-hidden={item !== 0}
                className="text-xs font-medium text-violet-100/75 sm:text-sm"
              >
                {announcementText}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
