import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { MIGRACIONES, prepararBase } from '../src/db/esquema.ts';
import * as repo from '../src/db/repositorio.ts';
import { abrir } from './base.ts';

const lote = { id: 'l1', nombre: 'La loma', area: 1.5, unidad_area: 'ha' as const, lat: null, lon: null, altura: null, contorno: null, region: null, notas: null };
const siembra = { id: 's1', lote_id: 'l1', cultivo: 'Maíz', variedad: null, fecha_siembra: '2026-11-01', fecha_fin: null, dias_cosecha: null, notas: null };
const actividad = { id: 'a1', siembra_id: 's1', tipo: 'abono', fecha: '2026-12-01', detalle: 'Urea', cantidad: 2, unidad: 'bultos', costo: 180000, notas: null };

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
  assert.deepEqual((await repo.totalCosechado(db, 's1')).map((c) => [c.unidad, c.cantidad]), [['bultos', 2], ['kg', 100]]);
});
