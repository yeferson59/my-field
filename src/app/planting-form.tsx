import { randomUUID } from 'expo-crypto'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite'
import { useCallback, useState } from 'react'
import { View } from 'react-native'

import { DateField } from '@/components/date-field'
import { CropIcon } from '@/components/icon'
import { AppText, Button, Checkbox, Field, Label, Options, Sheet, TileGrid } from '@/components/ui'
import {
  getPlanting,
  listOwnHarvests,
  listPlots,
  savePlanting,
  type OwnHarvest,
  type Planting,
  type PlotSummary,
} from '@/db/repository'
import { useForm } from '@/hooks/use-form'
import { useQuery } from '@/hooks/use-query'
import { temperatureAtElevation } from '@/lib/climate'
import { showAlert } from '@/lib/dialogs'
import { durationInClimate, ownDuration } from '@/lib/duration'
import { addDays, daysBetween, shortDate, toISODate } from '@/lib/format'
import { rateCrop, type Suitability } from '@/lib/suitability'
import { harvestTime, suggestedTasks, templateFor, TEMPLATES } from '@/lib/templates'
import { useTheme } from '@/lib/theme'

const OTHER = 'other'
const CROP_OPTIONS = [
  ...TEMPLATES.map((template) => ({ id: template.id, name: template.name })),
  { id: OTHER, name: 'Otro cultivo' },
].map((o) => ({ ...o, icon: <CropIcon crop={o.name} size={48} /> }))

export default function PlantingFormScreen() {
  const router = useRouter()
  const { id, plotId, planned, plant } = useLocalSearchParams<{
    id?: string
    plotId?: string
    /** Set to create a plan instead of something already planted. */
    planned?: string
    /** Set, with the `id` of a plan, to record that it was planted. */
    plant?: string
  }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => ({
      plots: await listPlots(db),
      planting: id ? await getPlanting(db, id) : null,
      harvests: await listOwnHarvests(db),
    }),
    [id]
  )
  const { data } = useQuery(load)
  const isPlan = !plant && !!(id ? data?.planting?.planned : planned)
  const [editTitle, newTitle] = isPlan
    ? ['Editar plan', 'Planear siembra']
    : ['Editar siembra', 'Nueva siembra']
  return (
    <>
      <Stack.Screen
        options={{ title: plant ? 'Registrar siembra' : id ? editTitle : newTitle }}
      />
      {!data ? null : data.plots.length === 0 ? (
        <Sheet>
          <AppText>Primero crea el lote donde vas a sembrar.</AppText>
          <Button title="Crear lote" onPress={() => router.push('/plot-form')} />
        </Sheet>
      ) : (
        <Form
          {...data}
          plotId={plotId ?? null}
          isPlan={isPlan}
        />
      )}
    </>
  )
}

const SUITABILITY: Record<Suitability, string> = {
  good: 'Se da bien',
  fair: 'Se puede dar',
  poor: 'No conviene',
}

const meanOf = (plot: PlotSummary | undefined) =>
  plot && temperatureAtElevation(plot.elevation, plot.region)?.mean

/** "La última vez, tu maíz tardó 280 días en La loma." */
function describeOwn(
  crop: string,
  { days: [min, max], plots: ids, times }: NonNullable<ReturnType<typeof ownDuration>>,
  plot: PlotSummary,
  plots: PlotSummary[]
): string {
  const name = crop.trim().toLowerCase()
  const other = ids.includes(plot.id) ? null : plots.find((plot) => plot.id === ids[0])?.name
  const where = !other
    ? `en ${plot.name}`
    : ids.length === 1
      ? `en ${other}, que tiene un clima parecido`
      : 'en lotes de clima parecido'
  return times === 1
    ? `La última vez, tu ${name} tardó ${min} días ${where}.`
    : `Tus ${times} cosechas de ${name} ${where} tardaron ${min === max ? min : `de ${min} a ${max}`} días.`
}

function Form({
  plots,
  planting,
  harvests,
  plotId,
  isPlan,
}: {
  plots: PlotSummary[]
  planting: Planting | null
  harvests: OwnHarvest[]
  /** Preselected when opened from a plot. */
  plotId: string | null
  /** Whether it will still be a plan when saved. */
  isPlan: boolean
}) {
  const db = useSQLiteContext()
  const theme = useTheme()
  const [id] = useState(() => planting?.id ?? randomUUID())
  // A plan that has just been planted: only now does it need a real date and reminders.
  const isPlanting = !!planting?.planned && !isPlan
  const {
    values: v,
    update,
    submit,
    saving,
  } = useForm({
    templateId: isPlanting ? (templateFor(planting.crop)?.id ?? OTHER) : (null as string | null),
    plotId: planting?.plot_id ?? plotId ?? (plots.length === 1 ? plots[0].id : null),
    crop: planting?.crop ?? '',
    variety: planting?.variety ?? '',
    date: planting && !isPlanting ? planting.planted_on : toISODate(new Date()),
    /** `null` until the person changes it: use the days for that crop in that plot. */
    daysToHarvest: planting ? String(planting.days_to_harvest ?? '') : null,
    /** Titles of the reminders the person unchecked. */
    removed: [] as string[],
    notes: planting?.notes ?? '',
  })

  const template = TEMPLATES.find((template) => template.id === v.templateId) ?? null
  const plot = plots.find((plot) => plot.id === v.plotId)
  const mean = meanOf(plot)
  const knownTemplate = template ?? templateFor(v.crop)
  const forPlot =
    knownTemplate && mean !== undefined ? durationInClimate(knownTemplate.name, mean) : null
  const thisPlanting = { id, crop: v.crop, variety: v.variety }
  // One degree is roughly the error of the estimated temperature.
  const similarPlots = plots.filter(
    (other) =>
      other !== plot && mean !== undefined && Math.abs((meanOf(other) ?? Infinity) - mean) <= 1
  )
  const own =
    plot &&
    (ownDuration(harvests, thisPlanting, [plot.id]) ??
      ownDuration(
        harvests,
        thisPlanting,
        similarPlots.map((plot) => plot.id)
      ))
  const usual = own?.days ?? forPlot?.days ?? knownTemplate?.harvest
  const proposed = usual ? String(usual[0]) : ''
  const text = (v.daysToHarvest ?? (template || own ? proposed : '')).trim()
  const days = /^\d{1,4}$/.test(text) && Number(text) > 0 ? Number(text) : null
  const today = toISODate(new Date())
  // Not suggested when editing: they already exist and are changed from the planting screen.
  // Nor in a plan: they are counted from the day it is really planted.
  const suggested = isPlan || (planting && !isPlanting)
    ? []
    : suggestedTasks(template, days, daysBetween(v.date, today)).map((task) => ({
        ...task,
        date: addDays(v.date, task.day),
      }))
  const isIncluded = (t: (typeof suggested)[number]) =>
    t.date >= today && !v.removed.includes(t.title)

  // Once it is planted, the advice comes too late.
  const advice =
    (planting && !planting.planned) || mean === undefined ? null : rateCrop(v.crop, mean)

  const byClimate = forPlot && `${harvestTime(forPlot.days)}${forPlot.orMore ? ' o más' : ''}`
  const harvestHelp = own
    ? `${describeOwn(v.crop, own, plot, plots)}${byClimate ? ` Por el clima se calcula ${byClimate}.` : ''}`
    : plot && byClimate
      ? `En ${plot.name}, a unos ${mean} °C, suele tardar ${byClimate}. Cambia con la variedad.`
      : knownTemplate
        ? `Suele tardar ${harvestTime(knownTemplate.harvest)}.${
            plot && mean === undefined
              ? ' En clima frío tarda más: anota la altura y la región del lote para calcularlo.'
              : ''
          }`
        : undefined

  const choose = (templateId: string) => {
    const chosen = TEMPLATES.find((template) => template.id === templateId) ?? null
    // Replace the name only if another template set it, not if the person typed it.
    const automatic = !v.crop.trim() || v.crop === template?.name
    update({
      templateId,
      crop: automatic ? (chosen?.name ?? '') : v.crop,
      daysToHarvest: null,
      removed: [],
    })
  }

  const save = () =>
    submit(async () => {
      if (!v.crop.trim()) {
        showAlert('Falta el cultivo', 'Elige uno de la lista o escribe su nombre.')
        return false
      }
      if (!v.plotId) {
        showAlert('Falta el lote', isPlan ? 'Elige dónde vas a sembrar.' : 'Elige dónde sembraste.')
        return false
      }
      if (text && days === null) {
        showAlert('Revisa los días hasta la cosecha', 'Escribe solo el número, por ejemplo 120.')
        return false
      }
      if (planting?.ended_on && v.date > planting.ended_on) {
        showAlert('Revisa la fecha', 'La siembra no puede empezar después de haber terminado.')
        return false
      }
      await savePlanting(
        db,
        {
          id,
          plot_id: v.plotId,
          crop: v.crop.trim(),
          variety: v.variety.trim() || null,
          planted_on: v.date,
          ended_on: planting?.ended_on ?? null,
          days_to_harvest: days,
          planned: isPlan ? 1 : 0,
          notes: v.notes.trim() || null,
        },
        suggested.filter(isIncluded).map((t) => ({
          id: randomUUID(),
          planting_id: id,
          title: t.title,
          type: t.type,
          date: t.date,
          day: t.day,
          every_days: t.every ?? null,
        }))
      )
      // A new plan opens right away, because what follows is its budget.
    }, isPlan && !planting ? { pathname: '/planting/[id]', params: { id } } : undefined)

  return (
    <Sheet>
      {planting ? null : (
        <Label text="¿Qué vas a sembrar?">
          <TileGrid
            options={CROP_OPTIONS.map((o) => ({ ...o, color: theme.parcel(o.name) }))}
            value={v.templateId}
            onChange={choose}
          />
        </Label>
      )}
      {planting || v.templateId ? (
        <>
          <Field
            label="Cultivo"
            placeholder="Nombre del cultivo"
            value={v.crop}
            onChangeText={(crop) => update({ crop })}
          />
          <Field
            label="Variedad (opcional)"
            value={v.variety}
            onChangeText={(variety) => update({ variety })}
          />
          <Label text="Lote">
            <Options
              options={plots}
              value={v.plotId}
              onChange={(selected) => update({ plotId: selected })}
            />
            {plot && advice ? (
              <View accessibilityLiveRegion="polite" style={{ paddingTop: 4 }}>
                <AppText
                  v="strong"
                  style={advice.suitability === 'poor' && { color: theme.danger }}>
                  {SUITABILITY[advice.suitability]} en {plot.name}
                </AppText>
                <AppText v="muted">
                  Prefiere {advice.prefers} y allí hace unos {mean} °C.
                  {advice.note ? ` ${advice.note}` : ''}
                </AppText>
              </View>
            ) : null}
          </Label>
          <DateField
            future={isPlan}
            label={
              isPlan
                ? '¿Cuándo piensas sembrar?'
                : template?.start === 'transplant'
                  ? 'Fecha de trasplante'
                  : 'Fecha de siembra'
            }
            value={v.date}
            onChange={(date) => update({ date })}
          />
          <Field
            label="Días hasta la cosecha (opcional)"
            keyboardType="number-pad"
            value={v.daysToHarvest ?? text}
            help={harvestHelp}
            onChangeText={(daysToHarvest) => update({ daysToHarvest })}
          />
          {(own || forPlot) &&
          v.daysToHarvest !== null &&
          text !== proposed &&
          !planting?.ended_on ? (
            <Button
              type="secondary"
              title={`Usar ${proposed} días`}
              onPress={() => update({ daysToHarvest: proposed })}
            />
          ) : null}
          {suggested.length > 0 ? (
            <Label text="Recordatorios">
              <AppText v="muted">
                Son fechas aproximadas: cambian con la variedad, el clima y el suelo. Después puedes
                modificar cada una.
                {template && usual && usual[0] > template.harvest[1]
                  ? ' Solo se ajusta la cosecha: como allí el cultivo crece más despacio, lo demás también puede tocar más tarde.'
                  : ''}
              </AppText>
              {suggested.map((t) => (
                <Checkbox
                  key={`${t.day}-${t.title}`}
                  text={t.title}
                  detail={
                    t.date < today
                      ? `Ya pasó (día ${t.day})`
                      : `${shortDate(t.date)}, día ${t.day}${t.every ? ` y luego cada ${t.every} días` : ''}`
                  }
                  checked={isIncluded(t)}
                  disabled={t.date < today}
                  onChange={(checked) =>
                    update({
                      removed: checked
                        ? v.removed.filter((x) => x !== t.title)
                        : [...v.removed, t.title],
                    })
                  }
                />
              ))}
              {template ? (
                <AppText v="muted">
                  Basado en: {template.source}.
                  {forPlot && !own
                    ? ` Días hasta la cosecha según el clima: ${forPlot.source}.`
                    : ''}
                </AppText>
              ) : null}
            </Label>
          ) : null}
          <Field
            label="Notas (opcional)"
            multiline
            value={v.notes}
            onChangeText={(notes) => update({ notes })}
          />
          <Button
            title={isPlan ? 'Guardar plan' : 'Guardar siembra'}
            disabled={saving}
            onPress={() => void save()}
          />
        </>
      ) : null}
    </Sheet>
  )
}
