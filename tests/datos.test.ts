import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { MIGRACIONES, prepararBase } from '../src/db/esquema.ts';
import * as repo from '../src/db/repositorio.ts';
import { compararCosechas, resumirCuentas } from '../src/lib/cuentas.ts';
import { avisoEspera, motivoEspera } from '../src/lib/siembra.ts';
import { abrir } from './base.ts';

const lote = { id: 'l1', nombre: 'La loma', area: 1.5, unidad_area: 'ha' as const, lat: null, lon: null, altura: null, contorno: null, region: null, notas: null };
const siembra = { id: 's1', lote_id: 'l1', cultivo: 'Maíz', variedad: null, fecha_siembra: '2026-11-01', fecha_fin: null, dias_cosecha: null, notas: null };
const actividad = { id: 'a1', siembra_id: 's1', tipo: 'abono', fecha: '2026-12-01', detalle: 'Urea', cantidad: 2, unidad: 'bultos', costo: 180000, dias_espera: null, notas: null };

async function conDatos() {
  const db = abrir();
  await prepararBase(db);
  await repo.guardarLote(db, lote);
  await repo.guardarSiembra(db, siembra);
  await repo.guardarActividad(db, actividad, [{ id: 'f1', archivo: 'f1.jpg' }]);
  return db;
}

test('los datos siguen ahí al cerrar y volver a abrir la app', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'campo-'));
  try {
    const ruta = join(dir, 'campo.db');
    const uno = abrir(ruta);
    await prepararBase(uno);
    await repo.guardarLote(uno, lote);
    uno.cerrar();

    const dos = abrir(ruta);
    await prepararBase(dos); // no debe repetir migraciones ni borrar nada
    assert.equal((await repo.listarLotes(dos))[0].nombre, 'La loma');
    assert.equal((await dos.getFirstAsync('PRAGMA user_version')).user_version, MIGRACIONES.length);
    dos.cerrar();
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('guardar dos veces no duplica', async () => {
  const db = await conDatos();
  await repo.guardarActividad(db, { ...actividad, costo: 200000 }, [{ id: 'f1', archivo: 'f1.jpg' }]);
  const lista = await repo.listarActividades(db);
  assert.equal(lista.length, 1);
  assert.equal(lista[0].costo, 200000);
  assert.equal(lista[0].num_fotos, 1);
});

test('el costo de la siembra suma sus actividades y descuenta las eliminadas', async () => {
  const db = await conDatos();
  await repo.guardarActividad(db, { ...actividad, id: 'a2', costo: 50000 }, []);
  await repo.guardarActividad(db, { ...actividad, id: 'a3', costo: null }, []);
  assert.equal((await repo.obtenerSiembra(db, 's1'))!.costo_total, 230000);
  await repo.eliminarActividad(db, 'a2');
  const s = (await repo.obtenerSiembra(db, 's1'))!;
  assert.equal(s.costo_total, 180000);
  assert.equal(s.num_actividades, 2);
});

test('quitar una foto al editar deja solo las demás', async () => {
  const db = await conDatos();
  await repo.guardarActividad(db, actividad, [{ id: 'f2', archivo: 'f2.jpg' }]);
  assert.deepEqual((await repo.obtenerActividad(db, 'a1'))!.fotos.map((f) => f.id), ['f2']);
});

test('si falla a mitad, no queda media actividad', async () => {
  const db = await conDatos();
  await assert.rejects(
    repo.guardarActividad(db, { ...actividad, id: 'a9' }, [{ id: 'f9', archivo: null as any }])
  );
  assert.equal(await repo.obtenerActividad(db, 'a9'), null);
});

test('un lote con siembras no se puede eliminar; vacío sí', async () => {
  const db = await conDatos();
  assert.equal(await repo.eliminarLote(db, 'l1'), false);
  await repo.eliminarSiembra(db, 's1');
  assert.equal((await repo.listarActividades(db)).length, 0);
  assert.equal(await repo.eliminarLote(db, 'l1'), true);
  assert.equal((await repo.listarLotes(db)).length, 0);
});

test('una siembra terminada deja de contar como activa y se puede reactivar', async () => {
  const db = await conDatos();
  await repo.guardarSiembra(db, { ...siembra, id: 's2', fecha_siembra: '2026-01-01' });
  await repo.cambiarFinSiembra(db, 's1', '2026-12-10');
  assert.equal((await repo.listarLotes(db))[0].siembras_activas, 1);
  assert.deepEqual((await repo.listarSiembras(db)).map((s) => s.id), ['s2', 's1']);
  await repo.cambiarFinSiembra(db, 's1', null);
  assert.equal((await repo.listarLotes(db))[0].siembras_activas, 2);
});

test('filtra por siembra y limita', async () => {
  const db = await conDatos();
  await repo.guardarSiembra(db, { ...siembra, id: 's2' });
  await repo.guardarActividad(db, { ...actividad, id: 'b1', siembra_id: 's2' }, []);
  assert.deepEqual((await repo.listarActividades(db, { siembraId: 's2' })).map((a) => a.id), ['b1']);
  assert.equal((await repo.listarActividades(db, { limite: 1 })).length, 1);
});

const tarea = (id: string, extra = {}) => ({
  id, siembra_id: 's1', titulo: 'Abonar', tipo: 'abono', fecha: '2026-11-21', dia: 20, cada_dias: null, ...extra,
});
const pendientes = async (db: any) =>
  (await repo.listarTareas(db)).map((t) => [t.id, t.fecha]);

test('al cambiar la fecha de siembra se mueven solo los recordatorios que dependen de ella', async () => {
  const db = await conDatos();
  await repo.guardarSiembra(db, siembra, [
    tarea('t1'),
    tarea('t2', { dia: null, fecha: '2026-11-25' }),
    tarea('t3', { tipo: 'cosecha', dia: 120, fecha: '2027-03-01' }),
  ]);
  await repo.guardarSiembra(db, { ...siembra, fecha_siembra: '2026-11-11', dias_cosecha: 100 });
  assert.deepEqual(await pendientes(db), [['t2', '2026-11-25'], ['t1', '2026-12-01'], ['t3', '2027-02-19']]);
});

test('un recordatorio repetido crea el siguiente una sola vez', async () => {
  const db = await conDatos();
  await repo.guardarTarea(db, tarea('t1', { cada_dias: 3 }));
  await repo.completarTarea(db, { id: 't1', siguienteId: 't2' }, '2026-11-23');
  await repo.completarTarea(db, { id: 't1', siguienteId: 't9' }, '2026-11-24');
  assert.deepEqual(await pendientes(db), [['t2', '2026-11-26']]);
  assert.equal((await repo.obtenerTarea(db, 't2'))!.cada_dias, 3);
});

test('registrar la actividad marca hecho su recordatorio', async () => {
  const db = await conDatos();
  await repo.guardarTarea(db, tarea('t1'));
  await repo.guardarActividad(db, { ...actividad, id: 'a5' }, [], { id: 't1', siguienteId: 't2' });
  assert.deepEqual(await pendientes(db), []);
});

test('una siembra terminada no deja recordatorios pendientes', async () => {
  const db = await conDatos();
  await repo.guardarTarea(db, tarea('t1'));
  await repo.cambiarFinSiembra(db, 's1', '2026-12-10');
  assert.deepEqual(await pendientes(db), []);
  await repo.cambiarFinSiembra(db, 's1', null);
  assert.equal((await pendientes(db)).length, 1);
});

test('suma ventas y cosecha por siembra', async () => {
  const db = await conDatos();
  const venta = { id: 'v1', siembra_id: 's1', fecha: '2026-12-01', cantidad: 100, unidad: 'kg', valor: 300000, comprador: null, notas: null };
  await repo.guardarVenta(db, venta);
  await repo.guardarVenta(db, { ...venta, id: 'v2', valor: 50000 });
  assert.equal((await repo.obtenerSiembra(db, 's1'))!.venta_total, 350000);
  await repo.eliminarVenta(db, 'v2');
  const s = (await repo.obtenerSiembra(db, 's1'))!;
  assert.deepEqual([s.venta_total, s.costo_total], [300000, 180000]); // una suma no infla a la otra
  for (const [id, cantidad, unidad] of [['c1', 40, 'kg'], ['c2', 60, 'kg'], ['c3', 2, 'bultos']] as const)
    await repo.guardarActividad(db, { ...actividad, id, tipo: 'cosecha', cantidad, unidad }, []);
  assert.deepEqual((await repo.listarCosechado(db, 's1')).map((c) => [c.unidad, c.cantidad]), [['bultos', 2], ['kg', 100]]);
});

test('después de fumigar avisa desde cuándo se puede cosechar', async () => {
  const db = await conDatos();
  const fumigar = { ...actividad, tipo: 'fumigacion', detalle: 'Caldo', dias_espera: 14, fecha: '2026-12-10' };
  await repo.guardarActividad(db, { ...fumigar, id: 'f1' }, []);
  await repo.guardarActividad(db, { ...fumigar, id: 'f2', detalle: 'Azufre', dias_espera: 3, fecha: '2026-12-15' }, []);
  await repo.guardarActividad(db, { ...fumigar, id: 'f3', dias_espera: 0, fecha: '2026-12-20' }, []);
  // Manda la que más obliga a esperar, aunque no sea la última.
  assert.deepEqual({ ...(await repo.esperaCosecha(db, 's1', '2026-12-16')) }, { fecha: '2026-12-10', dias: 14, detalle: 'Caldo', desde: '2026-12-24' });
  assert.equal(await repo.esperaCosecha(db, 's1', '2026-12-24'), null); // ese día ya se puede
  assert.equal(await repo.esperaCosecha(db, 's1', '2026-12-09'), null); // cosecha anterior a fumigar
  assert.equal(await repo.esperaCosecha(db, 'otra', '2026-12-16'), null);
  const s = (await repo.obtenerSiembra(db, 's1'))!;
  assert.equal(s.cosechar_desde, '2026-12-24');
  assert.equal(avisoEspera(s, '2026-12-23'), 'No coseches antes del 24 dic');
  assert.equal(avisoEspera(s, '2026-12-24'), null);
  assert.equal(avisoEspera({ ...s, fecha_fin: '2026-12-12' }, '2026-12-13'), null);
  assert.equal(
    motivoEspera((await repo.esperaCosecha(db, 's1', '2026-12-16'))!, '2026-12-16'),
    'Fumigaste con Caldo el 10 dic y hay que esperar 14 días.'
  );
  await repo.eliminarActividad(db, 'f1');
  assert.equal((await repo.obtenerSiembra(db, 's1'))!.cosechar_desde, '2026-12-18');
});

test('las cuentas suman por año y por tipo, sin lo eliminado', async () => {
  const db = await conDatos(); // abono de 180.000 en 2026
  await repo.guardarActividad(db, { ...actividad, id: 'a2', fecha: '2025-06-01', costo: 20000 }, []);
  await repo.guardarActividad(db, { ...actividad, id: 'a3', tipo: 'riego', costo: 300000 }, []);
  await repo.guardarActividad(db, { ...actividad, id: 'a4', costo: 999 }, []);
  await repo.eliminarActividad(db, 'a4');
  const venta = { id: 'v1', siembra_id: 's1', fecha: '2026-12-02', cantidad: null, unidad: null, valor: 700000, comprador: null, notas: null };
  await repo.guardarVenta(db, venta);
  const movimientos = await repo.listarMovimientos(db);
  assert.deepEqual(resumirCuentas(movimientos, '2026'), {
    vendido: 700000, gastado: 480000, gastos: [{ tipo: 'riego', valor: 300000 }, { tipo: 'abono', valor: 180000 }],
  });
  assert.deepEqual(resumirCuentas(movimientos, null).gastos[1], { tipo: 'abono', valor: 200000 });
  assert.deepEqual(resumirCuentas(movimientos, '2025'), { vendido: 0, gastado: 20000, gastos: [{ tipo: 'abono', valor: 20000 }] });
});

test('compara el rendimiento por hectárea solo cuando se puede saber', async () => {
  const db = abrir();
  await prepararBase(db);
  await repo.guardarLote(db, lote); // 1,5 ha
  await repo.guardarLote(db, { ...lote, id: 'l2', nombre: 'El bajo', area: 5000, unidad_area: 'm²' as const });
  await repo.guardarLote(db, { ...lote, id: 'l3', nombre: 'Sin medir', area: null });
  const sembrar = (id: string, lote_id: string, desde: string, hasta: string | null, cultivo = 'Maíz') =>
    repo.guardarSiembra(db, { ...siembra, id, lote_id, cultivo, fecha_siembra: desde, fecha_fin: hasta });
  const cosechar = (siembra_id: string, cantidad: number, unidad = 'kg') =>
    repo.guardarActividad(db, { ...actividad, id: `${siembra_id}${unidad}`, siembra_id, tipo: 'cosecha', cantidad, unidad, costo: null }, []);
  await sembrar('a', 'l1', '2026-01-01', '2026-05-01'); await cosechar('a', 3000); // 2.000 kg/ha
  await sembrar('b', 'l2', '2026-01-01', '2026-05-01', 'maíz amarillo'); await cosechar('b', 1500); // 3.000 kg/ha
  await sembrar('c', 'l3', '2026-01-01', null); await cosechar('c', 900); // sin área
  await sembrar('d', 'l1', '2026-05-01', '2026-09-01', 'Ahuyama'); await cosechar('d', 750); // empezó al terminar la otra
  await sembrar('e', 'l2', '2026-06-01', null, 'Yuca'); await cosechar('e', 100); // comparte lote con la siguiente
  await sembrar('f', 'l2', '2026-07-01', null, 'Fríjol'); await cosechar('f', 100); await cosechar('f', 2, 'bultos');
  await sembrar('g', 'l1', '2026-10-01', null, 'Café'); // sin cosecha ni ventas: no sale
  const grupos = compararCosechas(await repo.listarSiembras(db), await repo.listarLotes(db), await repo.listarCosechado(db));
  assert.deepEqual(
    grupos.map((g) => [g.cultivo, g.resultados.map((r) => [r.siembra.id, r.porHectarea?.cantidad ?? null])]),
    [['Ahuyama', [['d', 500]]], ['Fríjol', [['f', null]]], ['Maíz', [['b', 3000], ['a', 2000], ['c', null]]], ['Yuca', [['e', null]]]]
  );
});

test('guarda la lluvia medida y la borra con el lote', async () => {
  const db = abrir();
  await prepararBase(db);
  await repo.guardarLote(db, lote);
  await repo.guardarLote(db, { ...lote, id: 'l2', nombre: 'El bajo' });
  const medida = { id: 'm1', lote_id: 'l1', fecha: '2026-12-10', mm: 12.5 };
  await repo.guardarLluvia(db, medida);
  await repo.guardarLluvia(db, { ...medida, mm: 15 }); // corregirla no la duplica
  await repo.guardarLluvia(db, { ...medida, id: 'm2', fecha: '2026-12-12', mm: 0 });
  await repo.guardarLluvia(db, { ...medida, id: 'm3', lote_id: 'l2', fecha: '2026-12-11' });
  assert.deepEqual((await repo.listarLluvias(db, { loteId: 'l1' })).map((m) => [m.id, m.mm, m.lote_nombre]), [['m2', 0, 'La loma'], ['m1', 15, 'La loma']]);
  assert.deepEqual((await repo.listarLluvias(db, { limite: 1 })).map((m) => m.id), ['m2']);
  await repo.eliminarLluvia(db, 'm2');
  assert.equal(await repo.obtenerLluvia(db, 'm2'), null);
  assert.equal(await repo.eliminarLote(db, 'l1'), true);
  assert.deepEqual((await repo.listarLluvias(db)).map((m) => m.id), ['m3']);
});

test('un lote con siembras no se borra, y su lluvia tampoco', async () => {
  const db = await conDatos();
  await repo.guardarLluvia(db, { id: 'm1', lote_id: 'l1', fecha: '2026-12-10', mm: 3 });
  assert.equal(await repo.eliminarLote(db, 'l1'), false);
  assert.equal((await repo.listarLluvias(db)).length, 1);
});

test('guarda el pronóstico de cada zona y recuerda el último', async () => {
  const db = await conDatos();
  assert.equal(await repo.leerPronostico(db), null);
  const dia = { fecha: '2026-12-18', mm: 3, probabilidad: 80, cuando: null };
  await repo.guardarPronostico(db, '5.0,-75.6', { guardado: '2026-12-18T10:00:00.000Z', dias: [dia] });
  await repo.guardarPronostico(db, '4.7,-74.1', { guardado: '2026-12-17T10:00:00.000Z', dias: [] });
  assert.equal((await repo.leerPronostico(db, '4.7,-74.1'))!.guardado, '2026-12-17T10:00:00.000Z');
  assert.deepEqual((await repo.leerPronostico(db))!.dias, [dia]);
  assert.equal(await repo.leerPronostico(db, '1.0,-70.0'), null);
});

test('sabe cuánto tardó cada siembra hasta su primera cosecha', async () => {
  const db = await conDatos(); // s1 se sembró el 2026-11-01 y no se ha cosechado
  assert.deepEqual(await repo.listarCosechasPropias(db), []);
  await repo.guardarSiembra(db, { ...siembra, id: 's2', variedad: 'ICA V-305', fecha_siembra: '2026-01-10', fecha_fin: '2026-10-20' });
  const cosecha = { ...actividad, siembra_id: 's2', tipo: 'cosecha', cantidad: null };
  await repo.guardarActividad(db, { ...cosecha, id: 'c2', fecha: '2026-10-17' }, []);
  await repo.guardarActividad(db, { ...cosecha, id: 'c1', fecha: '2026-10-10' }, []);
  await repo.guardarActividad(db, { ...cosecha, id: 'c0', fecha: '2026-03-01' }, []);
  await repo.eliminarActividad(db, 'c0');
  assert.deepEqual((await repo.listarCosechasPropias(db)).map((c) => ({ ...c })), [{ siembra_id: 's2', lote_id: 'l1', cultivo: 'Maíz', variedad: 'ICA V-305', dias: 273 }]);
  await repo.eliminarSiembra(db, 's2');
  assert.deepEqual(await repo.listarCosechasPropias(db), []);
});
