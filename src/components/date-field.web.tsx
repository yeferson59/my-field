import { Field } from '@/components/ui'

type Props = {
  label: string
  value: string
  onChange: (iso: string) => void
  /** Reminders look forward. What is already done looks back. */
  future?: boolean
}

// The native picker does not exist on web. Typing the date is enough here.
export function DateField({ label, value, onChange }: Props) {
  return (
    <Field
      label={label}
      defaultValue={value}
      onChangeText={(t) => /^\d{4}-\d{2}-\d{2}$/.test(t) && onChange(t)}
    />
  )
}
