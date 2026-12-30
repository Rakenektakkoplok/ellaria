'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'

export default function SeriesSynopsis({ description }: { description: string }) {
  const paragraphRef = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [canExpand, setCanExpand] = useState(false)

  useEffect(() => {
    const node = paragraphRef.current
    if (node) setCanExpand(node.scrollHeight > node.clientHeight + 2)
  }, [description])

  return (
    <div>
      <p ref={paragraphRef} className={`whitespace-pre-line break-words text-[11px] leading-5 text-[#B8CDE2] ${expanded ? '' : 'line-clamp-4'}`}>
        {description}
      </p>
      {canExpand && (
        <button type="button" onClick={() => setExpanded((value) => !value)} className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#B8CDE2] hover:text-white">
          {expanded ? 'Tampilkan lebih sedikit' : 'Lihat selengkapnya'}
          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      )}
    </div>
  )
}
