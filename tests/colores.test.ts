import assert from 'node:assert/strict';
import { test } from 'node:test';

import { claro, colorParcela, fijos, idsParcela, oscuro } from '../src/lib/colores.ts';
import { edadSiembra, faltaCosecha } from '../src/lib/siembra.ts';
import { ANCHO, calcularSurco } from '../src/lib/surco.ts';

const luz = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a: string, b: string) => {
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('todo el texto se puede leer, de día y de noche', () => {
  for (const [nombre, t, noche] of [['día', claro, false], ['noche', oscuro, true]] as const) {
    const pares: [string, string, string, number][] = [
      ['texto', t.tinta, t.fondo, 7], ['texto en cielo', t.tinta, t.cielo, 7], ['campo', t.tinta, t.relleno, 7],
      ['suave', t.suave, t.fondo, 4.5], ['suave en cielo', t.suave, t.cielo, 4.5], ['suave en campo', t.suave, t.relleno, 4.5],
      ['peligro', t.peligro, t.fondo, 4.5], ['peligro en cielo', t.peligro, t.cielo, 4.5], ['elegida', t.fondo, t.tinta, 7],
      ['botón', fijos.sobreAccion, fijos.accion, 7], ['tierra', fijos.sobreTierra, fijos.tierra, 7],
      ['lluvia', t.lluvia, t.fondo, 3], ['lluvia elegida', t.lluviaElegida, t.lluvia, 2],
    ];
    for (const id of idsParcela) {
      pares.push([`parcela ${id}`, t.tinta, colorParcela(id, noche), 5.5]);
      pares.push([`matas ${id}`, t.hoja, colorParcela(id, noche), 3]);
    }
    for (const [que, a, b, minimo] of pares) {
      assert.ok(contraste(a, b) >= minimo, `${nombre}, ${que}: ${contraste(a, b).toFixed(2)} < ${minimo}`);
    }
  }
});

test('el surco muestra matas hasta hoy y semillas en lo que falta', () => {
  const s = calcularSurco({ dias: 60, total: 120, tareas: [40, 60, 90, 90, 300] });
  assert.equal(s.matas.length + s.semillas.length, 16);
  assert.equal(s.matas.length, 8);
  assert.ok(s.matas.every((m, i) => i === 0 || m.alto > s.matas[i - 1].alto));
  assert.ok(Math.max(...s.matas.map((m) => m.x)) < Math.min(...s.semillas));
  assert.equal(s.banderas.length, 2); // ni la atrasada, ni la repetida, ni la de después de la cosecha
  assert.equal(s.banderas[0], ANCHO / 2);
  assert.equal(calcularSurco({ dias: 0, total: 120, tareas: [32, 30, 31, 60] }).banderas.length, 2);
  assert.equal(calcularSurco({ dias: 0, total: 120, tareas: [] }).matas.length, 1);
  assert.ok(calcularSurco({ dias: 2, total: null, tareas: [] }).matas.every((m) => m.alto < 10));
  for (const total of [null, 10]) assert.equal(calcularSurco({ dias: 30, total, tareas: [] }).semillas.length, 0);
});

test('dice la edad y lo que falta para cosechar', () => {
  const s = { fecha_siembra: '2026-12-01', fecha_fin: null, dias_cosecha: 20 };
  assert.equal(edadSiembra(s, '2026-12-01'), 'sembrado hoy');
  assert.equal(edadSiembra(s, '2026-12-02'), '1 día de sembrado');
  assert.equal(faltaCosecha(s, '2026-12-18'), 'Cosecha en 3 días');
  assert.equal(faltaCosecha(s, '2026-12-21'), 'Ya es tiempo de cosecha');
  assert.equal(faltaCosecha({ ...s, dias_cosecha: null }, '2026-12-18'), null);
  assert.equal(edadSiembra({ ...s, fecha_fin: '2026-12-11' }, '2026-12-18'), 'duró 10 días');
  assert.equal(faltaCosecha({ ...s, fecha_fin: '2026-12-11' }, '2026-12-18'), null);
});
