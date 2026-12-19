import { Stack, useLocalSearchParams } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback } from 'react'

import { AppText, Button, Field, Label, Options, Sheet } from '@/components/ui'
import {
  getPlanting,
  listHarvested,
  listPlantings,
  listPlots,
  listPrices,
  saveExpectedHarvest,
  type PlantingSummary,
  type Price,
} from '@/db/repository'
import { useForm } from '@/hooks/use-form'
import { useQuery } from '@/hooks/use-query'
import { compareHarvests } from '@/lib/accounts'
import { formatQuantity, lastPrice, ownYield, type OwnYield } from '@/lib/budget'
import { activityTypeFor, singularUnit } from '@/lib/catalog'
import { showAlert } from '@/lib/dialogs'
import { formatMoney, formatNumber, parseMoney, parseNumber, plainDate } from '@/lib/format'

const UNITS = activityTypeFor('harvest').units.map((u) => ({ id: u as string, name: u }))

export default function ExpectedHarvestScreen() {
  const { plantingId } = useLocalSearchParams<{ plantingId: string }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => {
      const planting = await getPlanting(db, plantingId)
      const plots = await listPlots(db)
      const harvests = compareHarvests(await listPlantings(db), plots, await listHarvested(db))
      return {
        planting,
        prices: await listPrices(db),
        own:
          planting &&
          ownYield(
            harvests,
            planting,
            plots.find((plot) => plot.id === planting.plot_id)
          ),
      }
    },
    [plantingId]
  )
  const { data } = useQuery(load)
  return (
    <>
      <Stack.Screen options={{ title: 'Cosecha esperada' }} />
      {!data ? null : data.planting ? (
        <Form planting={data.planting} own={data.own} prices={data.prices} />
      ) : (
        <Sheet>
          <AppText>Esta siembra ya no existe.</AppText>
        </Sheet>
      )}
    </>
  )
}

/** "Tu maíz dio 2.000 kg por hectárea en El bajo. En La loma serían unos 3.000 kg." */
function describeOwn(crop: string, { quantity, unit, plot_name, here }: OwnYield, plot: string) {
  if (here !== null && plot_name === plot) {
    return `La última vez, tu ${crop} dio unos ${formatQuantity(here, unit)} en ${plot}.`
  }
  const there = `Tu ${crop} dio ${formatQuantity(quantity, unit)} por hectárea en ${plot_name}.`
  return here === null ? there : `${there} En ${plot} serían unos ${formatQuantity(here, unit)}.`
}

function Form({
  planting,
  own,
  prices,
}: {
  planting: PlantingSummary
  own: OwnYield | null
  prices: Price[]
}) {
  const db = useSQLiteContext()
  const {
    values: v,
    update,
    submit,
    saving,
  } = useForm({
    quantity:
      planting.expected_quantity !== null
        ? String(planting.expected_quantity).replace('.', ',')
        : '',
    unit: planting.expected_unit ?? own?.unit ?? UNITS[0].id,
    price: planting.expected_price !== null ? formatNumber(planting.expected_price) : '',
  })
  const quantity = parseNumber(v.quantity)
  const price = parseMoney(v.price)
  const unitName = singularUnit(v.unit)
  const paid = lastPrice(prices, planting.crop, v.unit)
  const crop = planting.crop.trim().toLowerCase()

  const save = () =>
    submit(async () => {
      if (v.quantity.trim() && !quantity) {
        showAlert('Revisa la cantidad', 'Escribe solo el número, por ejemplo 30.')
        return false
      }
      if (v.price.trim() && !price) {
        showAlert('Revisa el precio', 'Escribe solo el valor, por ejemplo 90.000.')
        return false
      }
      await saveExpectedHarvest(db, planting.id, {
        expected_quantity: quantity,
        expected_unit: quantity === null && price === null ? null : v.unit,
        expected_price: price,
      })
    })

  return (
    <Sheet>
      <AppText v="subtitle">
        {planting.crop} en {planting.plot_name}
      </AppText>
      <Label text="¿En qué lo vas a vender?">
        <Options options={UNITS} value={v.unit} onChange={(unit) => update({ unit })} />
      </Label>
      <Field
        label="¿Cuánto esperas cosechar?"
        keyboardType="decimal-pad"
        value={v.quantity}
        help={
          own
            ? describeOwn(crop, own, planting.plot_name)
            : `En ${v.unit}. Es mejor calcular por lo bajo.`
        }
        onChangeText={(next) => update({ quantity: next })}
      />
      {own?.here && own.unit && quantity !== own.here ? (
        <Button
          type="secondary"
          title={`Usar ${formatQuantity(own.here, own.unit)}`}
          onPress={() => update({ quantity: String(own.here), unit: own.unit ?? v.unit })}
        />
      ) : null}
      <Field
        label={`¿A cuánto esperas vender cada ${unitName}?`}
        keyboardType="decimal-pad"
        value={v.price}
        help={[
          quantity && price ? `${formatMoney(quantity * price)} en total.` : null,
          paid
            ? `La última vez te pagaron ${formatMoney(Math.round(paid.price))} por ${unitName}, el ${plainDate(paid.date)}.`
            : null,
        ]
          .filter(Boolean)
          .join(' ')}
        onChangeText={(next) => update({ price: next })}
      />
      <AppText v="muted">
        Si todavía no sabes el precio, déjalo vacío: con la cantidad y los gastos verás a cuánto
        tienes que vender para no perder.
      </AppText>
      <Button title="Guardar" disabled={saving} onPress={() => void save()} />
    </Sheet>
  )
}
