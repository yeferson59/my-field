import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback } from 'react'
import { View } from 'react-native'

import { ActivityIcon } from '@/components/icon'
import { AppText, Button, Ledger, LedgerRow, Row, Section, Sheet } from '@/components/ui'
import {
  deleteSupply,
  getSupply,
  listMovements,
  type Movement,
  type Supply,
} from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { formatQuantity } from '@/lib/budget'
import { singularUnit } from '@/lib/catalog'
import { askConfirmation, showAlert } from '@/lib/dialogs'
import { formatMoney, shortDate } from '@/lib/format'

export default function SupplyScreen() {
  const router = useRouter()
  const db = useSQLiteContext()
  const { id } = useLocalSearchParams<{ id: string }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => ({
      supply: await getSupply(db, id),
      movements: await listMovements(db, id),
    }),
    [id]
  )
  const { data } = useQuery(load)
  const title = <Stack.Screen options={{ title: 'Bodega' }} />
  if (!data) return title
  const { supply, movements } = data
  if (!supply) {
    return (
      <>
        {title}
        <Sheet>
          <AppText>Este insumo ya no está en la bodega.</AppText>
        </Sheet>
      </>
    )
  }

  const { name, type, unit, stock, value } = supply
  const remove = async () => {
    const detail =
      'Lo que ya usaste conserva su costo en cada siembra. Se borran sus compras, lo que debas de ellas y lo que quedaba. Si se dañó, mejor anótalo como dañado, para que cuente como gasto.'
    if (!(await askConfirmation(`¿Eliminar ${name} de la bodega?`, detail, 'Eliminar'))) return
    try {
      await deleteSupply(db, id)
      router.back()
    } catch (error) {
      showAlert('No se pudo eliminar', error instanceof Error ? error.message : String(error))
    }
  }
  return (
    <>
      {title}
      <Sheet>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <ActivityIcon type={type} size={56} />
          <AppText v="title" style={{ flex: 1 }}>
            {name}
          </AppText>
        </View>
        <View style={{ gap: 6 }}>
          <Ledger
            total
            name={stock < 0 ? 'Faltan por anotar' : 'Te queda'}
            value={formatQuantity(Math.abs(stock), unit)}
          />
          {stock > 0 ? (
            <>
              <Ledger name="Te costó" value={formatMoney(value)} />
              <Ledger
                name={`Cada ${singularUnit(unit)}`}
                value={formatMoney(Math.round(value / stock))}
              />
            </>
          ) : null}
          {stock < 0 ? (
            <AppText v="muted">
              Usaste más de lo que compraste. Anota la compra que falta o corrige lo usado.
            </AppText>
          ) : null}
        </View>
        {stock > 0 ? (
          <View style={{ gap: 12 }}>
            <Button
              title="Usar en una siembra"
              onPress={() => router.push({ pathname: '/activity', params: { supplyId: id } })}
            />
            <Row>
              <Button
                flex={1}
                type="secondary"
                title="Anotar compra"
                onPress={() => router.push({ pathname: '/stock-entry', params: { supplyId: id } })}
              />
              <Button
                flex={1}
                type="secondary"
                title="Se dañó"
                onPress={() =>
                  router.push({
                    pathname: '/stock-entry',
                    params: { supplyId: id, kind: 'loss' },
                  })
                }
              />
            </Row>
          </View>
        ) : (
          <Button
            title="Anotar compra"
            onPress={() => router.push({ pathname: '/stock-entry', params: { supplyId: id } })}
          />
        )}
        {movements.length > 0 ? (
          <Section title="Entradas y salidas">
            <View>
              {movements.map((movement, i) => (
                <MovementRow
                  key={`${movement.kind}-${movement.id}`}
                  movement={movement}
                  supply={supply}
                  first={i === 0}
                />
              ))}
            </View>
            <AppText v="muted">
              Primero se gasta lo que compraste primero, al precio que pagaste por eso.
            </AppText>
          </Section>
        ) : null}
        <View style={{ gap: 12 }}>
          <Button
            type="secondary"
            title="Cambiar nombre"
            onPress={() => router.push({ pathname: '/supply-form', params: { id } })}
          />
          <Button type="danger" title="Eliminar de la bodega" onPress={() => void remove()} />
        </View>
      </Sheet>
    </>
  )
}

function MovementRow({
  movement,
  supply,
  first,
}: {
  movement: Movement
  supply: Supply
  first: boolean
}) {
  const router = useRouter()
  const { kind, id, date, quantity, cost, detail, crop, plot_name } = movement
  const name = {
    purchase: 'Compraste',
    loss: 'Se dañó o perdió',
    use: `${crop} en ${plot_name}`,
  }[kind]
  const path: Href =
    kind === 'use'
      ? { pathname: '/activity', params: { id } }
      : { pathname: '/stock-entry', params: { id } }
  return (
    <LedgerRow first={first} onPress={() => router.push(path)}>
      <Ledger
        name={name}
        value={`${kind === 'purchase' ? '+' : '−'}${formatQuantity(quantity, supply.unit)}`}
      />
      <AppText v="muted">
        {[shortDate(date), formatMoney(cost), detail].filter(Boolean).join(', ')}
      </AppText>
    </LedgerRow>
  )
}
