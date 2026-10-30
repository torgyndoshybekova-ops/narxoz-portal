'use client'

import { useI18n } from '@/lib/i18n/client'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'

function colorForValue(v: number) {
  if (v >= 80) return '#16803D'
  if (v >= 60) return '#B45309'
  return '#B91C2C'
}

function CustomDot(props: { cx?: number; cy?: number; payload?: { value: number } }) {
  const { cx, cy, payload } = props
  if (cx == null || cy == null || !payload) return null
  return <circle cx={cx} cy={cy} r={5} fill={colorForValue(payload.value)} stroke="#fff" strokeWidth={2} />
}

export default function ProgressChart({ data }: { data: { date: string; value: number }[] }) {
  const { t } = useI18n()
  if (data.length < 2) {
    return (
      <div
        className="rounded-md border flex items-center justify-center text-sm text-gray-400"
        style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)', height: 220 }}
      >
        {t('chart.min')}
      </div>
    )
  }

  return (
    <div
      className="rounded-md border p-4"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
    >
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
          <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#8A8681' }} axisLine={false} tickLine={false} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#8A8681' }} axisLine={false} tickLine={false} width={30} />
          <Tooltip
            contentStyle={{ borderRadius: 8, border: '1px solid var(--color-border)', fontSize: 13 }}
            labelStyle={{ color: '#8A8681' }}
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke="var(--color-primary)"
            strokeWidth={2}
            dot={<CustomDot />}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
