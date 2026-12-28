'use client'

import { Users, User, Book, FileText, Eye, CreditCard, Inbox, AlertTriangle } from 'lucide-react'

const iconMap = {
  Users,
  User,
  Book,
  FileText,
  Eye,
  CreditCard,
  Inbox,
  AlertTriangle,
}

interface StatsCardProps {
  stats: Array<{
    label: string
    value: number
    icon: keyof typeof iconMap
  }>
}

export function StatsCards({ stats }: StatsCardProps) {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-4">
      {stats.map((stat) => {
        const Icon = iconMap[stat.icon]
        return (
          <div key={stat.label} className="glass-card rounded-xl border border-rose-200/10 bg-[#241d27]/75 p-3 sm:p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] text-white/50">{stat.label}</p>
                <p className="mt-1 text-xl font-bold tabular-nums sm:text-2xl">
                  {stat.value.toLocaleString()}
                </p>
              </div>
              <div className="rounded-lg border border-rose-200/15 bg-rose-200/10 p-2">
                <Icon className="w-5 h-5 text-rose-100" />
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
