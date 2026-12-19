import { Stack, useRouter } from 'expo-router'
import { View } from 'react-native'

import { ActivityIcon } from '@/components/icon'
import { AppText, Button, Ledger, LedgerRow, Section, Sheet } from '@/components/ui'
import { listSupplies, type SupplySummary } from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { formatQuantity } from '@/lib/budget'
import { formatMoney } from '@/lib/format'
import { useTheme } from '@/lib/theme'

export default function StoreScreen() {
  const router = useRouter()
  const { data } = useQuery(listSupplies)
  const title = <Stack.Screen options={{ title: 'Bodega' }} />
  if (!data) return title

  const value = data.reduce((sum, supply) => sum + Math.max(0, supply.value), 0)
  return (
    <>
      {title}
      <Sheet>
        <AppText>
          {data.length > 0
            ? 'Lo que compraste y todavía no has usado. Cuando lo uses en una siembra, se descuenta de aquí y se le carga su costo.'
            : 'Anota aquí el abono, la semilla o el veneno que compras para varios lotes. Cuando lo uses en una siembra, se descuenta y se le carga solo lo que gastó.'}
        </AppText>
        <Button title="Anotar compra" onPress={() => router.push('/stock-entry')} />
        {data.length > 0 ? (
          <Section title="Lo que tienes">
            {value > 0 ? <Ledger total name="Vale" value={formatMoney(value)} /> : null}
            <View>
              {data.map((supply, i) => (
                <SupplyRow key={supply.id} supply={supply} first={i === 0} />
              ))}
            </View>
          </Section>
        ) : null}
      </Sheet>
    </>
  )
}

function SupplyRow({ supply, first }: { supply: SupplySummary, first: boolean }) {
  const router = useRouter()
  const theme = useTheme()
  const { id, name, type, unit, stock, value } = supply
  return (
    <LedgerRow
      first={first}
      onPress={() => router.push({ pathname: '/supply/[id]', params: { id } })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <ActivityIcon type={type} />
        <View style={{ flex: 1 }}>
          <Ledger name={name} value={stock === 0 ? 'Se acabó' : formatQuantity(stock, unit)} />
          {stock > 0 ? (
            <AppText v="muted">
              {value > 0 ? `Te costó ${formatMoney(value)}` : 'No te costó plata'}
            </AppText>
          ) : null}
          {stock < 0 ? (
            <AppText v="muted" style={{ color: theme.danger }}>
              Usaste más de lo que compraste. Revisa sus compras.
            </AppText>
          ) : null}
        </View>
      </View>
    </LedgerRow>
  )
}
