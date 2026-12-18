import assert from 'node:assert/strict';
import { test } from 'node:test';

import { aFechaISO, desdeFechaISO, diasEntre, dinero, fechaCorta, fechaLarga, fechaSola, leerDinero, leerNumero, numero } from '../src/lib/formato.ts';

test('la fecha es la local, también de noche', () => {
  assert.equal(aFechaISO(new Date(2026, 11, 18, 23, 30)), '2026-12-18');
  assert.equal(aFechaISO(desdeFechaISO('2026-03-01')), '2026-03-01');
});

test('cuenta días y los nombra', () => {
  assert.equal(diasEntre('2026-02-27', '2026-03-02'), 3);
  assert.equal(fechaCorta('2026-12-18', '2026-12-18'), 'Hoy');
  assert.equal(fechaCorta('2026-12-17', '2026-12-18'), 'Ayer');
  assert.equal(fechaCorta('2026-11-05', '2026-12-18'), '5 nov');
  assert.equal(fechaCorta('2025-11-05', '2026-12-18'), '5 nov 2025');
});

test('lee dinero como se escribe en el campo', () => {
  const casos: [string, number | null][] = [
    ['120000', 120000], ['120.000', 120000], ['120,000', 120000], ['$ 1.250.000', 1250000],
    ['1.250,50', 1250.5], ['1,250.50', 1250.5], ['120,5', 120.5], ['0', 0],
    ['', null], ['abc', null], ['1.25.000', null], ['-5', null], ['1.250.50', null],
  ];
  for (const [texto, esperado] of casos) assert.equal(leerDinero(texto), esperado, texto);
  for (const n of [0, 5000, 120000, 1250.5, 99.99]) assert.equal(leerDinero(dinero(n)), n); // al editar vuelve igual
});

test('lee medidas con punto o coma decimal', () => {
  const casos: [string, number | null][] = [
    ['2,5', 2.5], ['2.5', 2.5], ['1.500', 1.5], ['20', 20], ['.5', 0.5], ['', null], ['2,5,1', null], ['x', null],
  ];
  for (const [texto, esperado] of casos) assert.equal(leerNumero(texto), esperado, texto);
});

test('muestra miles con punto', () => {
  assert.equal(dinero(1250000), '$\u00a01.250.000');
  assert.equal(dinero(1250.5), '$\u00a01.250,5');
  assert.equal(numero(2.5), '2,5');
  assert.equal(numero(0), '0');
});

test('la fecha se puede poner dentro de una frase', () => {
  assert.equal(fechaSola('2026-12-18', '2026-12-18'), '18 dic');
  assert.equal(fechaSola('2027-03-20', '2026-12-18'), '20 mar 2027');
  assert.equal(fechaLarga('2026-12-18'), 'Viernes 18 de diciembre');
});
