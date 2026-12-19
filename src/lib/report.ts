import type { SQLiteDatabase } from 'expo-sqlite'

import {
  listDebts,
  listHarvested,
  listPlantingResults,
  listPlots,
  listSupplies,
  listTransactions,
  type Debt,
  type Harvested,
  type PlantingResult,
} from '../db/repository.ts'
import { debtName, hectaresOf, summarizeAccounts, sumDebts, type Summary } from './accounts.ts'
import { formatQuantity } from './budget.ts'
import { spendingName } from './catalog.ts'
import { formatMoney, formatNumber, LONG_MONTHS, NBSP, plainDate } from './format.ts'
import { cropKey, templateFor } from './templates.ts'

export type Report = {
  /** Who it belongs to, or empty. */
  owner: string
  /** "Año 2026" or "De 2025 a 2026" */
  period: string
  today: string
  summary: Summary
  results: PlantingResult[]
  harvested: Harvested[]
  debts: Debt[]
  /** What was paid for what is still in the store. */
  stored: number
  plots: number
  /** `null` if the area of some plot is unknown. */
  hectares: number | null
}

/** Everything the document says. A `null` year takes all of them. Debts and the store are as of today. */
export async function readReport(
  db: SQLiteDatabase,
  { year, owner, today }: { year: string | null, owner: string, today: string }
): Promise<Report> {
  const transactions = await listTransactions(db)
  const years = transactions.map((transaction) => transaction.year).sort()
  const [first, last] = [years[0], years[years.length - 1]]
  const plots = await listPlots(db)
  const areas = plots.map(hectaresOf)
  return {
    owner: owner.trim(),
    period: year || first === last ? `Año ${year ?? first}` : `De ${first} a ${last}`,
    today,
    summary: summarizeAccounts(transactions, year),
    results: await listPlantingResults(db, year),
    harvested: await listHarvested(db, null, year),
    debts: await listDebts(db),
    stored: (await listSupplies(db)).reduce((sum, { value }) => sum + Math.max(0, value), 0),
    plots: plots.length,
    hectares: areas.includes(null) ? null : areas.reduce<number>((sum, area) => sum + area!, 0),
  }
}

const ESCAPED: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
/** What the person wrote must appear as it is, never run as part of the document. */
const escape = (text: string): string => text.replace(/[&<>"']/g, (char) => ESCAPED[char])

/** The sign goes first, so that a loss is clear without color. */
const signed = (value: number): string =>
  value < 0 ? `<span class="loss">−${formatMoney(-value)}</span>` : formatMoney(value)

const row = (cells: string[], tag = 'td', kind = ''): string =>
  `<tr class="${kind}">${cells.map((cell) => `<${tag}>${cell}</${tag}>`).join('')}</tr>`

const section = (title: string, content: string): string =>
  `<section><h2>${title}</h2>${content}</section>`

function longDay(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return `${day} de ${LONG_MONTHS[month - 1]} de ${year}`
}

// Always with the year: the document may be read long after.
const day = (iso: string): string => plainDate(iso, '').replaceAll(' ', NBSP)

function plantingsTable({ results, harvested }: Report): string {
  // The harvest goes second. Without any, the column would only take up space.
  const columns = (cells: string[]) =>
    harvested.length > 0 ? cells : cells.filter((_, i) => i !== 1)
  const crops = new Map<string, { name: string, results: PlantingResult[] }>()
  for (const result of results) {
    const key = cropKey(result.crop)
    const group = crops.get(key) ?? {
      name: templateFor(result.crop)?.name ?? result.crop.trim(),
      results: [],
    }
    group.results.push(result)
    crops.set(key, group)
  }
  const totals = (name: string, list: PlantingResult[], kind: string) => {
    const sold = list.reduce((sum, result) => sum + result.sold, 0)
    const spent = list.reduce((sum, result) => sum + result.spent, 0)
    const cells = [escape(name), '', formatMoney(sold), formatMoney(spent), signed(sold - spent)]
    return row(columns(cells), 'td', kind)
  }
  const groups = [...crops.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const rows = groups.flatMap(({ name, results: list }) => [
    ...list.map((result) => {
      const title = [result.crop.trim(), result.variety].filter(Boolean).join(' ')
      const when = result.planned ? 'por sembrar' : day(result.planted_on)
      const cells = [
        `${escape(title)}<small>${escape(result.plot_name)}, ${when}</small>`,
        harvested
          .filter((harvest) => harvest.planting_id === result.id)
          .map((harvest) => escape(formatQuantity(harvest.quantity, harvest.unit)))
          .join('<br>'),
        formatMoney(result.sold),
        formatMoney(result.spent),
        signed(result.sold - result.spent),
      ]
      return row(columns(cells))
    }),
    ...(list.length > 1 ? [totals(`Total ${name.toLowerCase()}`, list, 'subtotal')] : []),
  ])
  return `<table class="plantings">
    <thead>${row(columns(['Siembra', 'Cosecha', 'Vendido', 'Gastado', 'Ganancia']), 'th')}</thead>
    <tbody>${rows.join('')}${totals('Total', results, 'total')}</tbody>
  </table>`
}

function debtsTable(debts: Debt[], total: number, today: string): string {
  const rows = debts.map((debt) => {
    const due = debt.due_on
      ? `${day(debt.due_on)}${debt.due_on < today ? '<small>Vencido</small>' : ''}`
      : 'Sin fecha'
    return row([escape(debtName(debt)), day(debt.date), due, formatMoney(debt.owed)])
  })
  return `<table class="debts">
    <thead>${row(['Detalle', 'Desde', 'Para cuándo', 'Falta'], 'th')}</thead>
    <tbody>${rows.join('')}${row(['Total', '', '', formatMoney(total)], 'td', 'total')}</tbody>
  </table>`
}

const STYLE = `
  :root { color-scheme: light }
  * { box-sizing: border-box }
  body { margin: 0; color: #0F3D2E; font: 11.5px/1.4 -apple-system, Roboto, Helvetica, Arial, sans-serif }
  header { border-bottom: 2px solid #0F3D2E; padding-bottom: 8px; margin-bottom: 14px }
  h1 { font-size: 23px; line-height: 1.2; margin: 0 0 2px }
  h2 { font-size: 14px; margin: 0 0 2px; break-after: avoid; page-break-after: avoid }
  p { margin: 0 }
  section { margin-bottom: 16px }
  table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums }
  tr { break-inside: avoid; page-break-inside: avoid }
  th, td { text-align: right; vertical-align: top; padding: 4px 0 4px 12px; border-bottom: 1px solid #C3D7DF }
  th:first-child, td:first-child { text-align: left; padding-left: 0; overflow-wrap: anywhere }
  th { font-size: 11px; color: #36584A }
  td { white-space: nowrap }
  td:first-child { white-space: normal }
  small { display: block; font-size: 10px; color: #36584A }
  .subtotal td { font-weight: 600 }
  .total td { font-weight: 700; border-top: 2px solid #0F3D2E; border-bottom: 0 }
  .result td { font-size: 16px }
  .loss { color: #A8201A }
  footer { font-size: 10px; color: #36584A; border-top: 1px solid #C3D7DF; padding-top: 8px; break-inside: avoid; page-break-inside: avoid }
  footer p + p { margin-top: 2px }
`

/** The document as a web page, which the phone turns into a PDF. `pageStyle` is extra CSS. */
export function reportHtml(report: Report, pageStyle = ''): string {
  const { owner, period, today, summary, results, debts, stored, plots, hectares } = report
  const { sold, spent, farm, expenses } = summary
  const balance = sold - spent
  const { toCollect, toPay } = sumDebts(debts)
  const land = [
    `${plots} ${plots === 1 ? 'lote' : 'lotes'}`,
    hectares && hectares >= 0.01
      ? `${formatNumber(hectares)} ${hectares === 1 ? 'hectárea' : 'hectáreas'}`
      : null,
  ].filter(Boolean)
  const ledger = (rows: [string, string][], kind = '') =>
    rows.map((cells) => row(cells, 'td', kind)).join('')

  const sections = [
    section(
      'Resumen',
      `<table>${ledger([
        ['Vendido', formatMoney(sold)],
        ['Gastado en siembras', formatMoney(spent - farm)],
        ...(farm > 0 ? ([['Gastos de la finca', formatMoney(farm)]] as [string, string][]) : []),
      ])}${ledger([[balance < 0 ? 'Pérdida' : 'Ganancia', signed(balance)]], 'total result')}</table>`
    ),
    results.length > 0 ? section('Siembras', plantingsTable(report)) : '',
    expenses.length > 0
      ? section(
          'En qué se gastó',
          `<table>${ledger(
            expenses.map(({ type, value }) => [escape(spendingName(type)), formatMoney(value)])
          )}${ledger([['Total', formatMoney(spent)]], 'total')}</table>`
        )
      : '',
    toCollect > 0
      ? section(
          `Por cobrar al ${longDay(today)}`,
          debtsTable(debts.filter((debt) => debt.kind === 'sale'), toCollect, today)
        )
      : '',
    toPay > 0
      ? section(
          `Por pagar al ${longDay(today)}`,
          debtsTable(debts.filter((debt) => debt.kind !== 'sale'), toPay, today)
        )
      : '',
    stored > 0
      ? section(
          'En la bodega',
          `<p>Abono, semilla y otros insumos comprados y sin usar: <b>${formatMoney(stored)}</b>. No están contados como gasto.</p>`
        )
      : '',
  ]
  const notes = [
    debts.length > 0
      ? 'Las ventas y los gastos cuentan completos desde el día en que se hicieron, aunque falte cobrar o pagar una parte.'
      : '',
    `Cuentas anotadas por quien maneja la finca en la app Mi Campo. No están certificadas. Documento creado el ${longDay(today)}.`,
  ]
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cuentas, ${escape(period)}</title>
<style>${STYLE}${pageStyle}</style>
</head>
<body>
<header>
<h1>${escape(owner || 'Cuentas de la finca')}</h1>
<p>${owner ? 'Cuentas de la finca. ' : ''}${escape(period)}. ${land.join(', ')}.</p>
</header>
${sections.join('\n')}
<footer>${notes
    .filter(Boolean)
    .map((note) => `<p>${note}</p>`)
    .join('')}</footer>
</body>
</html>`
}
