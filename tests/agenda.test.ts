import assert from 'node:assert/strict';
import { test } from 'node:test';

import { avisosPorDia } from '../src/lib/agenda.ts';
import { TIPOS } from '../src/lib/catalogo.ts';
import { PLANTILLAS, plantillaDe, tareasSugeridas, tiempoCosecha } from '../src/lib/plantillas.ts';

const t = (titulo: string, fecha: string) =>
  ({ id: titulo, siembra_id: 's', titulo, tipo: 'riego', fecha, dia: null, cada_dias: null, cultivo: 'Maíz', lote_nombre: 'La loma' });

test('un aviso por día, a las 6, sin los que ya pasaron', () => {
  const avisos = avisosPorDia(
    [t('Regar', '2026-12-20'), t('Viejo', '2026-12-10'), t('Hoy', '2026-12-18'), t('Abonar', '2026-12-19'), t('Podar', '2026-12-20'), t('Ver', '2026-12-20')],
    new Date(2026, 11, 18, 9)
  );
  assert.deepEqual(avisos, [
    { cuando: new Date(2026, 11, 19, 6), cuerpo: 'Abonar · Maíz, La loma' },
    { cuando: new Date(2026, 11, 20, 6), cuerpo: 'Regar · Maíz, La loma y 2 tareas más' },
  ]);
  assert.equal(avisosPorDia([t('Hoy', '2026-12-18')], new Date(2026, 11, 18, 5)).length, 1);
});

test('no pasa el máximo de avisos del iPhone', () => {
  const muchas = Array.from({ length: 90 }, (_, i) => t(`T${i}`, `2027-0${1 + Math.floor(i / 28)}-${String((i % 28) + 1).padStart(2, '0')}`));
  assert.equal(avisosPorDia(muchas, new Date(2026, 11, 18)).length, 60);
});

test('las plantillas son coherentes', () => {
  const tipos = TIPOS.map((x) => x.id as string);
  assert.equal(new Set(PLANTILLAS.map((p) => p.id)).size, PLANTILLAS.length);
  for (const p of PLANTILLAS) {
    const tareas = tareasSugeridas(p, p.cosecha[0]);
    assert.ok(p.cosecha[0] > 0 && p.cosecha[0] <= p.cosecha[1], p.id);
    assert.ok(p.fuente, p.id);
    assert.equal(new Set(tareas.map((x) => x.titulo)).size, tareas.length, `${p.id}: títulos repetidos`);
    for (const x of tareas) assert.ok(tipos.includes(x.tipo) && x.dia > 0, `${p.id}: ${x.titulo}`);
    assert.deepEqual(tareas.map((x) => x.dia), tareas.map((x) => x.dia).sort((a, b) => a - b));
  }
  assert.deepEqual(tareasSugeridas(null, null), []);
  const revisar = (dia: number) => tareasSugeridas(PLANTILLAS[0], null, dia).find((x) => x.cada)!.dia;
  assert.deepEqual([0, 15, 16, 28, 30, 31].map(revisar), [15, 15, 30, 30, 30, 45]); // nunca en el pasado
  assert.equal(tiempoCosecha([120, 150]), 'de 120 a 150 días');
  assert.equal(tiempoCosecha([540, 540]), 'cerca de 18 meses');
});

test('reconoce el cultivo por su nombre para ponerle su dibujo', () => {
  for (const p of PLANTILLAS) assert.equal(plantillaDe(p.nombre)?.id, p.id);
  assert.equal(plantillaDe('  MAIZ amarillo ')?.id, 'maiz');
  assert.equal(plantillaDe('Papaya'), null);
  assert.equal(plantillaDe('Otro cultivo'), null);
});
