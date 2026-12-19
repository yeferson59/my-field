import { DateField } from '@/components/date-field'
import { Field, Label, Options } from '@/components/ui'
import { parseOwed } from '@/lib/accounts'
import { addDays, formatMoney, toISODate } from '@/lib/format'

const DUE_OPTIONS = [
  { id: 'none', name: 'Sin fecha' },
  { id: 'date', name: 'Con fecha' },
] as const

/**
 * What is still unpaid and, if something is, when it should be paid. `paid` says who already paid the
 * rest: "Ya te pagaron" or "Ya pagaste".
 */
export function OwedField({
  label,
  paid,
  value,
  total,
  due,
  onChange,
}: {
  label: string
  paid: string
  value: string
  total: number | null
  due: string | null
  onChange: (changes: { owed?: string, due?: string | null }) => void
}) {
  const { owed, error } = parseOwed(value, total)
  return (
    <>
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
        onChangeText={(text) => onChange({ owed: text })}
      />
      {owed !== null ? (
        <Label text="¿Para cuándo quedó el pago?">
          <Options
            options={DUE_OPTIONS}
            value={due ? 'date' : 'none'}
            onChange={(option) =>
              onChange({ due: option === 'none' ? null : (due ?? addDays(toISODate(new Date()), 30)) })
            }
          />
        </Label>
      ) : null}
      {owed !== null && due ? (
        <DateField
          future
          label="Fecha de pago"
          value={due}
          onChange={(date) => onChange({ due: date })}
        />
      ) : null}
    </>
  )
}
