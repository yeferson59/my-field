import { Stack, useLocalSearchParams } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useState } from 'react'
import { View } from 'react-native'

import { AppText, Button, Field, Label, Ledger, Options, Sheet } from '@/components/ui'
import { listTransactions, readSetting, saveSetting, type Transaction } from '@/db/repository'
import { useQuery } from '@/hooks/use-query'
import { summarizeAccounts } from '@/lib/accounts'
import { showAlert } from '@/lib/dialogs'
import { formatMoney, toISODate } from '@/lib/format'
import { readReport } from '@/lib/report'
import { shareReport } from '@/lib/report-file'

const OWNER = 'report_owner'
const ALL = 'all'

const load = async (db: SQLiteDatabase) => ({
  transactions: await listTransactions(db),
  owner: (await readSetting(db, OWNER)) ?? '',
})

export default function ReportScreen() {
  const { data } = useQuery(load)
  return (
    <>
      <Stack.Screen options={{ title: 'Compartir las cuentas' }} />
      {!data ? null : data.transactions.length === 0 ? (
        <Sheet>
          <AppText>Todavía no hay cuentas. Anota lo que gastas y lo que vendes.</AppText>
        </Sheet>
      ) : (
        <Form transactions={data.transactions} savedOwner={data.owner} />
      )}
    </>
  )
}

function Form({ transactions, savedOwner }: { transactions: Transaction[], savedOwner: string }) {
  const db = useSQLiteContext()
  const params = useLocalSearchParams<{ year?: string }>()
  const years = [...new Set(transactions.map((transaction) => transaction.year))].sort().reverse()
  const [selected, setSelected] = useState(params.year ?? years[0])
  const [owner, setOwner] = useState(savedOwner)
  const [busy, setBusy] = useState(false)
  const year = selected === ALL ? null : selected
  const { sold, spent } = summarizeAccounts(transactions, year)

  const create = async () => {
    setBusy(true)
    try {
      await saveSetting(db, OWNER, owner.trim())
      const report = await readReport(db, { year, owner, today: toISODate(new Date()) })
      await shareReport(report, ['cuentas-de-la-finca', year].filter(Boolean).join('-'))
    } catch (error) {
      showAlert('No se pudo crear el PDF', error instanceof Error ? error.message : String(error))
    }
    setBusy(false)
  }

  return (
    <Sheet>
      <AppText>
        Crea un PDF para enviarlo por WhatsApp, guardarlo o imprimirlo. Lleva lo vendido, lo gastado y
        lo que dejó cada siembra.
      </AppText>
      {years.length > 1 ? (
        <Label text="¿De qué año?">
          <Options
            options={[...years.map((y) => ({ id: y, name: y })), { id: ALL, name: 'Todos' }]}
            value={selected}
            onChange={setSelected}
          />
        </Label>
      ) : null}
      <View style={{ gap: 6 }}>
        <Ledger name="Vendido" value={formatMoney(sold)} />
        <Ledger name="Gastado" value={formatMoney(spent)} />
        <Ledger
          total
          name={sold >= spent ? 'Ganancia' : 'Pérdida'}
          value={formatMoney(Math.abs(sold - spent))}
        />
      </View>
      <Field
        label="Nombre tuyo o de la finca (opcional)"
        placeholder="Finca La Esperanza"
        value={owner}
        help="Sale como título del documento."
        onChangeText={setOwner}
      />
      <AppText v="muted">
        También muestra lo que falta por cobrar y por pagar, con nombres. Revísalo antes de enviarlo.
      </AppText>
      <Button
        title={busy ? 'Creando…' : 'Crear PDF'}
        disabled={busy}
        onPress={() => void create()}
      />
    </Sheet>
  )
}
