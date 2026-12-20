import type { ReactNode } from 'react'
import { X } from 'lucide-react'

export default function GroupDialogShell({ title, subtitle, onClose, children, footer }: {
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section role="dialog" aria-modal="true" className="max-h-[90dvh] w-full max-w-lg overflow-hidden rounded-t-3xl border border-sky-100/15 bg-[#111d2d] shadow-2xl sm:rounded-3xl">
        <header className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="min-w-0"><h2 className="text-base font-semibold text-white">{title}</h2>{subtitle && <p className="mt-0.5 text-xs text-white/45">{subtitle}</p>}</div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-xl p-2 text-white/60 hover:bg-white/10"><X size={18} /></button>
        </header>
        <div className="max-h-[68dvh] overflow-y-auto p-4">{children}</div>
        {footer && <footer className="border-t border-white/[0.08] p-4">{footer}</footer>}
      </section>
    </div>
  )
}
