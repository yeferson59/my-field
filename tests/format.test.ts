import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  daysBetween,
  formatMoney,
  formatNumber,
  longDate,
  parseISODate,
  parseMoney,
  parseNumber,
  plainDate,
  shortDate,
  toISODate,
} from '../src/lib/format.ts'

test('the date is local, also at night', () => {
  assert.equal(toISODate(new Date(2026, 11, 18, 23, 30)), '2026-12-18')
  assert.equal(toISODate(parseISODate('2026-03-01')), '2026-03-01')
})

test('counts days and names them', () => {
  assert.equal(daysBetween('2026-02-27', '2026-03-02'), 3)
  assert.equal(shortDate('2026-12-18', '2026-12-18'), 'Hoy')
  assert.equal(shortDate('2026-12-17', '2026-12-18'), 'Ayer')
  assert.equal(shortDate('2026-11-05', '2026-12-18'), '5 nov')
  assert.equal(shortDate('2025-11-05', '2026-12-18'), '5 nov 2025')
})

test('parses money as people write it', () => {
  const cases: [string, number | null][] = [
    ['120000', 120000],
    ['120.000', 120000],
    ['120,000', 120000],
    ['$ 1.250.000', 1250000],
    ['1.250,50', 1250.5],
    ['1,250.50', 1250.5],
    ['120,5', 120.5],
    ['0', 0],
    ['', null],
    ['abc', null],
    ['1.25.000', null],
    ['-5', null],
    ['1.250.50', null],
  ]
  for (const [text, expected] of cases) assert.equal(parseMoney(text), expected, text)
  for (const n of [0, 5000, 120000, 1250.5, 99.99]) assert.equal(parseMoney(formatMoney(n)), n) // stays the same when editing
})

test('parses measurements with a decimal point or comma', () => {
  const cases: [string, number | null][] = [
    ['2,5', 2.5],
    ['2.5', 2.5],
    ['1.500', 1.5],
    ['20', 20],
    ['.5', 0.5],
    ['', null],
    ['2,5,1', null],
    ['x', null],
  ]
  for (const [text, expected] of cases) assert.equal(parseNumber(text), expected, text)
})

test('shows thousands with a point', () => {
  assert.equal(formatMoney(1250000), '$\u00a01.250.000')
  assert.equal(formatMoney(1250.5), '$\u00a01.250,5')
  assert.equal(formatNumber(2.5), '2,5')
  assert.equal(formatNumber(0), '0')
})

test('the date can go inside a sentence', () => {
  assert.equal(plainDate('2026-12-18', '2026-12-18'), '18 dic')
  assert.equal(plainDate('2027-03-20', '2026-12-18'), '20 mar 2027')
  assert.equal(longDate('2026-12-18'), 'Viernes 18 de diciembre')
})
