import { Stack } from 'expo-router'
import { View } from 'react-native'

import { DebtRow } from '@/components/rows'
import { AppText, Ledger, Section, Sheet } from '@/components/ui'
import { listDebts } from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { sumDebts } from '@/lib/accounts'
import { formatMoney } from '@/lib/format'

export default function DebtsScreen() {
  const { data, reload } = useQuery(listDebts)
  const title = <Stack.Screen options={{ title: 'Por cobrar y por pagar' }} />
  if (!data) return title

  const { toCollect, toPay } = sumDebts(data)
  const groups = [
    {
      title: 'Te deben',
      total: toCollect,
      debts: data.filter((debt) => debt.kind === 'sale'),
      empty: 'Nadie te debe.',
      partial: 'Si te pagaron solo una parte, toca el renglón y cambia lo que falta.',
    },
    {
      title: 'Debes',
      total: toPay,
      debts: data.filter((debt) => debt.kind !== 'sale'),
      empty: 'No debes nada.',
      partial: 'Si pagaste solo una parte, toca el renglón y cambia lo que falta.',
    },
  ]
  return (
    <>
      {title}
      <Sheet>
        <AppText>
          Aquí aparece lo fiado. Se anota en cada venta, gasto o compra, en la casilla de lo que falta
          por pagar. Si le pones fecha, ese día aparece en Inicio y en los avisos del teléfono. Toca el
          círculo cuando quede pago.
        </AppText>
        {groups.map(({ title: name, total, debts, empty, partial }) => (
          <Section key={name} title={name}>
            {debts.length > 0 ? (
              <>
                <Ledger total name="En total" value={formatMoney(total)} />
                <View>
                  {debts.map((debt, i) => (
                    <DebtRow
                      key={`${debt.kind}-${debt.id}`}
                      debt={debt}
                      first={i === 0}
                      onSettled={reload}
                    />
                  ))}
                </View>
                <AppText v="muted">{partial}</AppText>
              </>
            ) : (
              <AppText>{empty}</AppText>
            )}
          </Section>
        ))}
      </Sheet>
    </>
  )
}
