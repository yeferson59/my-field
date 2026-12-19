import { Stack, useRouter } from 'expo-router'
import { useSQLiteContext } from 'expo-sqlite'
import { Pressable, StyleSheet, View } from 'react-native'

import { ActivityIcon, CropSwatch } from '@/components/icon'
import { AppText, Ledger, LedgerRow, Section, Sheet } from '@/components/ui'
import { listDebts, settleDebt, type Debt } from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { sumDebts } from '@/lib/accounts'
import { spendingName } from '@/lib/catalog'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import { formatMoney, plainDate } from '@/lib/format'
import { useTheme } from '@/lib/theme'

const PATHS = {
  sale: '/sale',
  activity: '/activity',
  expense: '/expense',
  purchase: '/stock-entry',
} as const

/** "Don Luis", or what was sold or bought if there is no name. */
const nameOf = ({ kind, type, detail, crop }: Debt): string =>
  detail ?? (kind === 'sale' ? `Venta de ${crop?.toLowerCase()}` : spendingName(type ?? 'other'))

export default function DebtsScreen() {
  const db = useSQLiteContext()
  const { data, reload } = useQuery(listDebts)
  const title = <Stack.Screen options={{ title: 'Por cobrar y por pagar' }} />
  if (!data) return title

  const settle = async (debt: Debt) => {
    const question = debt.kind === 'sale' ? '¿Ya te pagaron todo?' : '¿Ya pagaste todo?'
    const detail = `${nameOf(debt)}: ${formatMoney(debt.owed)}`
    if (!(await askConfirmation(question, detail, 'Sí, todo'))) return
    try {
      await settleDebt(db, debt)
      await reload()
    } catch (error) {
      showAlert('No se pudo guardar', error instanceof Error ? error.message : String(error))
    }
  }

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
          por pagar. Toca el círculo cuando quede pago.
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
                      onSettle={() => void settle(debt)}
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

function DebtRow({
  debt,
  first,
  onSettle,
}: {
  debt: Debt
  first: boolean
  onSettle: () => void
}) {
  const router = useRouter()
  const theme = useTheme()
  const { kind, id, date, owed, type, crop, plot_name } = debt
  return (
    <LedgerRow first={first}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: PATHS[kind], params: { id } })}
          style={({ pressed }) => [styles.row, { flex: 1 }, pressed && { opacity: 0.55 }]}>
          {kind === 'sale' ? (
            <CropSwatch crop={crop ?? ''} size={44} />
          ) : (
            <ActivityIcon type={type ?? 'other'} />
          )}
          <View style={{ flex: 1 }}>
            <Ledger name={nameOf(debt)} value={formatMoney(owed)} />
            <AppText v="muted">
              Desde el {plainDate(date)}
              {crop
                ? `, ${crop.toLowerCase()} en ${plot_name}`
                : kind === 'purchase'
                  ? ', para la bodega'
                  : ', gasto de la finca'}
            </AppText>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Ya está pago: ${nameOf(debt)}`}
          hitSlop={8}
          onPress={onSettle}
          style={({ pressed }) => [
            styles.circle,
            { borderColor: theme.ink },
            pressed && { backgroundColor: theme.action },
          ]}
        />
      </View>
    </LedgerRow>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  circle: { width: 44, height: 44, borderRadius: 22, borderWidth: 3 },
})
