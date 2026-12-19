import DateTimePicker from '@react-native-community/datetimepicker'
import { useState } from 'react'
import { Platform, View } from 'react-native'

import { Button, Label } from '@/components/ui'
import { parseISODate, shortDate, toISODate } from '@/lib/format'
import { useTheme } from '@/lib/theme'

type Props = {
  label: string
  value: string
  onChange: (iso: string) => void
  /** Reminders look forward. What is already done looks back. */
  future?: boolean
}

export function DateField({ label, value, onChange, future = false }: Props) {
  const theme = useTheme()
  const [open, setOpen] = useState(false)
  const isIphone = Platform.OS === 'ios'

  return (
    <Label text={label}>
      {isIphone ? null : (
        <Button type="secondary" title={shortDate(value)} onPress={() => setOpen(true)} />
      )}
      {isIphone || open ? (
        <View style={{ alignItems: 'flex-start' }}>
          <DateTimePicker
            value={parseISODate(value)}
            mode="date"
            display={isIphone ? 'compact' : 'default'}
            // An overdue reminder keeps its date until it is changed.
            {...(future
              ? { minimumDate: value < toISODate(new Date()) ? undefined : new Date() }
              : { maximumDate: new Date() })}
            {...(isIphone ? { locale: 'es', accentColor: theme.leaf } : {})}
            onValueChange={(_, date) => {
              setOpen(false)
              onChange(toISODate(date))
            }}
            onDismiss={() => setOpen(false)}
          />
        </View>
      ) : null}
    </Label>
  )
}
