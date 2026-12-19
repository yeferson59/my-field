import { Field } from '@/components/ui'
import { parseOwed } from '@/lib/accounts'
import { formatMoney } from '@/lib/format'

/** What is still unpaid. `paid` says who already paid the rest: "Ya te pagaron" or "Ya pagaste". */
export function OwedField({
  label,
  paid,
  value,
  total,
  onChange,
}: {
  label: string
  paid: string
  value: string
  total: number | null
  onChange: (text: string) => void
}) {
  const { owed, error } = parseOwed(value, total)
  return (
    <Field
      label={label}
      keyboardType="decimal-pad"
      value={value}
      help={
        error ??
        (owed !== null && total !== null
          ? `${paid} ${formatMoney(total - owed)}.`
          : 'Déjalo vacío si ya está todo pagado.')
      }
      onChangeText={onChange}
    />
  )
}
