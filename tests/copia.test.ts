import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';

import { fusionarCopia, leerCopia, validarCopia } from '../src/db/copia.ts';
import { migrar, MIGRACIONES, prepararBase } from '../src/db/esquema.ts';
import * as repo from '../src/db/repositorio.ts';
import { abrirPaquete, empaquetar } from '../src/lib/paquete.ts';
import { abrir } from './base.ts';

const FOTO = '0b8f3c1e-5a52-4b1d-9c55-1f2e3d4c5b6a.jpg';
const FOTO2 = '1b8f3c1e-5a52-4b1d-9c55-1f2e3d4c5b6a.jpg';
const VIEJO = '2026-01-01T00:00:00.000Z';

async function nueva(): Promise<any> {
  const db = abrir();
  await prepararBase(db);
  return db;
}
/** Base como la dejó la primera versión de la app, con datos. */
async function version1(): Promise<any> {
  const db = abrir();
  await migrar(db, 1);
  await db.execAsync(`
    INSERT INTO lotes (id, nombre, creado_en, actualizado_en) VALUES ('l1', 'La loma', '${VIEJO}', '${VIEJO}');
    INSERT INTO siembras (id, lote_id, cultivo, fecha_siembra, creado_en, actualizado_en) VALUES ('s1', 'l1', 'Maíz', '2026-01-01', '${VIEJO}', '${VIEJO}');
    INSERT INTO actividades (id, siembra_id, tipo, fecha, costo, creado_en, actualizado_en) VALUES ('a1', 's1', 'abono', '2026-01-20', 5000, '${VIEJO}', '${VIEJO}');
    INSERT INTO fotos (id, actividad_id, archivo, creado_en) VALUES ('f1', 'a1', '${FOTO}', '${VIEJO}');`);
  return db;
}
const origenDe = (b: Uint8Array) => ({
  tamano: b.length,
  leer: async (desde: number, largo: number) => b.slice(desde, desde + largo),
});
async function empacar(db: any, fotos: Record<string, Uint8Array> = {}) {
  const trozos: Uint8Array[] = [];
  const r = await empaquetar(await leerCopia(db), async (n) => fotos[n] ?? null, async (t) => void trozos.push(t));
  return { ...r, zip: new Uint8Array(Buffer.concat(trozos)) };
}

test('actualizar la app conserva los datos de la versión anterior', async () => {
  const db = await version1();
  await prepararBase(db);
  assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, MIGRACIONES.length);
  const s = (await repo.obtenerSiembra(db, 's1'))!;
  assert.deepEqual([s.cultivo, s.costo_total, s.dias_cosecha], ['Maíz', 5000, null]);
  assert.equal((await repo.obtenerActividad(db, 'a1'))!.fotos.length, 1);
});

test('crear la copia y restaurarla en otro teléfono trae todo, fotos incluidas', async () => {
  const uno = await version1();
  await prepararBase(uno);
  await repo.guardarTarea(uno, { id: 't1', siembra_id: 's1', titulo: 'Regar', tipo: 'riego', fecha: '2026-02-01', dia: null, cada_dias: 3 });
  await repo.guardarVenta(uno, { id: 'v1', siembra_id: 's1', fecha: '2026-02-02', cantidad: null, unidad: null, valor: 9000, comprador: 'Ñoño "el de la plaza"', notas: null });
  await repo.guardarLluvia(uno, { id: 'm1', lote_id: 'l1', fecha: '2026-02-03', mm: 12.5 });
  // Bytes con firmas de zip por dentro: no deben confundir al lector.
  const foto = new Uint8Array(200_000).map((_, i) => (i * 31) % 256);
  foto.set([0x50, 0x4b, 0x07, 0x08, 0x50, 0x4b, 0x01, 0x02, 0x50, 0x4b, 0x05, 0x06], 5000);
  const { zip, fotos, faltantes } = await empacar(uno, { [FOTO]: foto });
  assert.deepEqual([fotos, faltantes], [1, 0]);

  const dos = await nueva();
  const abierta = await abrirPaquete(origenDe(zip));
  assert.deepEqual(await abierta.fotos[0].leer(), foto);
  await fusionarCopia(dos, abrir(), abierta.copia);
  assert.deepEqual((await leerCopia(dos)).tablas, (await leerCopia(uno)).tablas);

  assert.equal((await repo.listarLluvias(dos))[0].mm, 12.5);
  await fusionarCopia(dos, abrir(), abierta.copia); // repetirla no duplica
  assert.equal((await repo.listarActividades(dos)).length, 1);
});

test('una copia de la versión anterior se puede restaurar en la nueva', async () => {
  const copia = await leerCopia(await version1());
  assert.equal(copia.version, 1);
  const db = await nueva();
  await fusionarCopia(db, abrir(), JSON.parse(JSON.stringify(copia)));
  assert.equal((await repo.obtenerSiembra(db, 's1'))!.costo_total, 5000);
});

test('restaurar una copia vieja no pisa lo nuevo ni revive lo eliminado', async () => {
  const db = await version1();
  await prepararBase(db);
  const copia = await leerCopia(db);
  await repo.guardarLote(db, { id: 'l1', nombre: 'La loma grande', area: 2, unidad_area: 'ha', lat: null, lon: null, altura: null, contorno: null, region: null, notas: null });
  await repo.guardarSiembra(db, { id: 's2', lote_id: 'l1', cultivo: 'Yuca', variedad: null, fecha_siembra: '2026-03-01', fecha_fin: null, dias_cosecha: null, notas: null });
  await repo.eliminarActividad(db, 'a1');
  await fusionarCopia(db, abrir(), copia);
  assert.equal((await repo.obtenerLote(db, 'l1'))!.nombre, 'La loma grande');
  assert.equal((await repo.listarSiembras(db)).length, 2);
  assert.equal((await repo.listarActividades(db)).length, 0);
});

test('si la copia trae datos imposibles, el teléfono queda como estaba', async () => {
  const db = await version1();
  await prepararBase(db);
  const antes = (await leerCopia(db)).tablas;
  const copia = await leerCopia(db);
  copia.tablas.lotes = [{ ...copia.tablas.lotes[0], id: 'l9', nombre: 'Nuevo' }, { id: 'l8', nombre: null }];
  await assert.rejects(fusionarCopia(db, abrir(), copia));
  assert.deepEqual((await leerCopia(db)).tablas, antes);
});

test('ignora columnas inventadas y rutas de fotos peligrosas', async () => {
  const copia = await leerCopia(await version1());
  (copia.tablas.lotes[0] as any)['nombre) VALUES (1); DROP TABLE lotes; --'] = 'x';
  const zip = zipSync({
    'datos.json': strToU8(JSON.stringify(copia)),
    [`fotos/${FOTO2}`]: new Uint8Array([1]),
    'fotos/../../campo.db': new Uint8Array([1]),
    '../fuera.jpg': new Uint8Array([1]),
  });
  const abierta = await abrirPaquete(origenDe(zip));
  assert.deepEqual(abierta.fotos.map((f) => f.archivo), [FOTO2]);
  const db = await nueva();
  await fusionarCopia(db, abrir(), abierta.copia);
  assert.equal((await repo.listarLotes(db)).length, 1);
});

test('explica cuando el archivo no sirve', async () => {
  const { zip } = await empacar(await version1());
  await assert.rejects(abrirPaquete(origenDe(zip.slice(0, zip.length - 40))), /dañado o incompleto/);
  await assert.rejects(abrirPaquete(origenDe(strToU8('hola'))), /dañado o incompleto/);
  await assert.rejects(abrirPaquete(origenDe(zipSync({ 'otro.txt': strToU8('x') }))), /no es una copia/);
  assert.throws(() => validarCopia({ app: 'mi-campo', version: 99, tablas: {} }), /versión más nueva/);
});

test('avisa si falta una foto y copia lo demás', async () => {
  const r = await empacar(await version1());
  assert.deepEqual([r.fotos, r.faltantes], [0, 1]);
  assert.equal((await abrirPaquete(origenDe(r.zip))).copia.tablas.lotes.length, 1);
});
