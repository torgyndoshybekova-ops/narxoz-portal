'use client'

export default function AutoSubmitSelect({
  name,
  defaultValue,
  options,
}: {
  name: string
  defaultValue: string
  options: { value: string; label: string }[]
}) {
  return (
    <select
      name={name}
      defaultValue={defaultValue}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
      className="text-sm border rounded-md px-2 py-1.5 focus:outline-none focus:ring-2 bg-white"
      style={{
        borderColor: 'var(--color-border)',
        ['--tw-ring-color' as string]: 'var(--color-primary)',
      }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}
