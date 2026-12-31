type AgeRatingBadgeProps = {
  className?: string
}

/**
 * Visual age-rating marker only. Age-restricted access must be enforced
 * independently by server-side eligibility checks.
 */
export default function AgeRatingBadge({ className = '' }: AgeRatingBadgeProps) {
  return (
    <span
      aria-label="Konten untuk usia 18 tahun ke atas"
      title="Konten untuk usia 18 tahun ke atas"
      className={`absolute right-2 top-2 z-10 inline-flex min-h-5 items-center justify-center rounded-md border border-[#52638E]/70 bg-[#263653]/90 px-2 py-1 text-[9px] font-extrabold leading-none tracking-wide text-[#DFE6E9] shadow-[0_2px_8px_rgba(20,27,45,0.28)] backdrop-blur-xl ${className}`}
    >
      18+
    </span>
  )
}
