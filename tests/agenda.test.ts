import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { Debt } from '../src/db/repository.ts'
import { dailyNotices } from '../src/lib/agenda.ts'
import { ACTIVITY_TYPES } from '../src/lib/catalog.ts'
import { harvestTime, suggestedTasks, templateFor, TEMPLATES } from '../src/lib/templates.ts'

const t = (title: string, date: string) => ({
  id: title,
  planting_id: 's',
  title,
  type: 'irrigation',
  date,
  day: null,
  every_days: null,
  crop: 'Maíz',
  plot_name: 'La loma',
})

const debt = (detail: string | null, due_on: string | null, extra = {}): Debt => ({
  kind: 'sale', id: String(detail), date: '2026-12-01', owed: 500000, due_on, type: null, detail, crop: 'Maíz', plot_name: 'La loma', ...extra,
})

test('what is owed joins the notice of its day, without amounts', () => {
  const notices = dailyNotices(
    [t('Regar', '2026-12-20')],
    [
      debt('Don Luis', '2026-12-20'),
      debt('Urea', '2026-12-20', { kind: 'purchase', type: 'fertilizer', crop: null }),
      debt(null, '2026-12-19'),
      debt('Sin fecha', null),
      debt('Vencido', '2026-12-10'),
    ],
    new Date(2026, 11, 18, 9)
  )
  assert.deepEqual(notices.map(({ title, body }) => [title, body]), [
    ['Cuentas para hoy', 'Cobrar: venta de maíz'],
    ['Hoy toca en tu campo', 'Regar · Maíz, La loma. Cobrar a Don Luis y 1 cuenta más'],
  ])
  assert.ok(notices.every(({ body }) => !body.includes('$') && !body.includes('500')))
})

test('one notice per day, at 6, without past ones', () => {
  const notices = dailyNotices(
    [
      t('Regar', '2026-12-20'),
      t('Viejo', '2026-12-10'),
      t('Hoy', '2026-12-18'),
      t('Abonar', '2026-12-19'),
      t('Podar', '2026-12-20'),
      t('Ver', '2026-12-20'),
    ],
    [],
    new Date(2026, 11, 18, 9)
  )
  assert.deepEqual(notices, [
    { when: new Date(2026, 11, 19, 6), title: 'Hoy toca en tu campo', body: 'Abonar · Maíz, La loma' },
    { when: new Date(2026, 11, 20, 6), title: 'Hoy toca en tu campo', body: 'Regar · Maíz, La loma y 2 tareas más' },
  ])
  assert.equal(dailyNotices([t('Hoy', '2026-12-18')], [], new Date(2026, 11, 18, 5)).length, 1)
})

test('stays within the iPhone notification limit', () => {
  const many = Array.from({ length: 90 }, (_, i) => t(`T${i}`, `2027-0${1 + Math.floor(i / 28)}-${String((i % 28) + 1).padStart(2, '0')}`))
  assert.equal(dailyNotices(many, [], new Date(2026, 11, 18)).length, 60)
})

test('templates are consistent', () => {
  const types = ACTIVITY_TYPES.map((x) => x.id as string)
  assert.equal(new Set(TEMPLATES.map((template) => template.id)).size, TEMPLATES.length)
  for (const template of TEMPLATES) {
    const tasks = suggestedTasks(template, template.harvest[0])
    assert.ok(template.harvest[0] > 0 && template.harvest[0] <= template.harvest[1], template.id)
    assert.ok(template.source, template.id)
    assert.equal(new Set(tasks.map((task) => task.title)).size, tasks.length, `${template.id}: títulos repetidos`)
    for (const task of tasks) assert.ok(types.includes(task.type) && task.day > 0, `${template.id}: ${task.title}`)
    assert.deepEqual(
      tasks.map((task) => task.day),
      tasks.map((task) => task.day).sort((a, b) => a - b)
    )
  }
  assert.deepEqual(suggestedTasks(null, null), [])
  const pestCheck = (day: number) => suggestedTasks(TEMPLATES[0], null, day).find((task) => task.every)!.day
  assert.deepEqual([0, 15, 16, 28, 30, 31].map(pestCheck), [15, 15, 30, 30, 30, 45]) // never in the past
  assert.equal(harvestTime([120, 150]), 'de 120 a 150 días')
  assert.equal(harvestTime([540, 540]), 'cerca de 18 meses')
})

test('recognizes the crop by its name to show its drawing', () => {
  for (const template of TEMPLATES) assert.equal(templateFor(template.name)?.id, template.id)
  assert.equal(templateFor('  MAIZ amarillo ')?.id, 'maize')
  assert.equal(templateFor('Papaya'), null)
  assert.equal(templateFor('Otro cultivo'), null)
})
