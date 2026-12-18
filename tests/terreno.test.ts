import assert from 'node:assert/strict';
import { test } from 'node:test';

import { migrar, MIGRACIONES } from '../src/db/esquema.ts';
import * as repo from '../src/db/repositorio.ts';
import {
  aLectura, areaLegible, centro, distancia, leerContorno, margenArea, medir, promediar, seCruza,
  type Contorno, type Lectura,
} from '../src/lib/terreno.ts';
import { abrir } from './base.ts';

const LAT = 5;
const LON = -75.6;
/** Distancias reales sobre el elipsoide: a 5° de latitud, 1° mide 110.576 m al norte y 110.900 m al este. */
const enMetros = (x: number, y: number): [number, number] => [LAT + y / 110_575.8, LON + x / 110_899.6];
const rectangulo = (a: number, b: number): Contorno => [enMetros(0, 0), enMetros(a, 0), enMetros(a, b), enMetros(0, b)];
const cerca = (real: number, esperado: number, error: number) =>
  assert.ok(Math.abs(real - esperado) <= esperado * error, `${real} no está cerca de ${esperado}`);

test('mide área y perímetro, sin importar el sentido ni la forma', () => {
  const r = medir(rectangulo(120, 80));
  cerca(r.area, 9600, 0.001);
  cerca(r.perimetro, 400, 0.001);
  cerca(medir(rectangulo(120, 80).reverse()).area, 9600, 0.001);
  // En forma de L: 100 × 100 menos un cuarto.
  const ele: Contorno = [[0, 0], [100, 0], [100, 50], [50, 50], [50, 100], [0, 100]].map(([x, y]) => enMetros(x, y));
  cerca(medir(ele).area, 7500, 0.001);
  cerca(distancia(enMetros(0, 0), enMetros(30, 40)), 50, 0.001);
  cerca(centro(rectangulo(100, 100)).lat, enMetros(50, 50)[0], 1e-9);
});

test('avisa si las esquinas no van en orden', () => {
  const [a, b, c, d] = rectangulo(100, 60);
  assert.equal(seCruza([a, b, c, d]), false);
  assert.equal(seCruza([a, c, b, d]), true);
  assert.equal(seCruza([a, b, c]), false);
});

test('el margen que se muestra corresponde al error real del GPS', () => {
  // Generador fijo para que la prueba dé siempre lo mismo.
  let semilla = 7;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const normal = () => Math.sqrt(-2 * Math.log(azar())) * Math.cos(2 * Math.PI * azar());
  for (const [a, b] of [[100, 100], [50, 50], [40, 25]]) {
    const margen = margenArea(rectangulo(a, b), [5, 5, 5, 5]);
    const desvio = 5 / 1.51;
    const errores = Array.from({ length: 4000 }, () => {
      const medido = [[0, 0], [a, 0], [a, b], [0, b]].map(([x, y]) => enMetros(x + normal() * desvio, y + normal() * desvio));
      return medir(medido).area / (a * b) - 1;
    });
    cerca(Math.sqrt(errores.reduce((s, e) => s + e * e, 0) / errores.length), margen, 0.08);
  }
  assert.ok(margenArea(rectangulo(100, 100), [5, 5, 5, 5]) < 0.05);
});

const lectura = (cambios: Partial<Lectura>): Lectura => ({ lat: LAT, lon: LON, precision: 5, altura: null, precisionAltura: null, ...cambios });

test('promedia las lecturas buenas y descarta las malas', () => {
  const r = promediar([
    lectura({ lat: 9, precision: 60 }), // la primera, muy mala
    lectura({ lat: 5.0001, altura: 1500, precisionAltura: 8 }),
    lectura({ lat: 4.9999, altura: 1510, precisionAltura: 8 }),
  ])!;
  assert.ok(Math.abs(r.lat - 5) < 1e-9);
  assert.equal(Math.round(r.altura!), 1505);
  assert.equal(r.precision, 5);
  assert.equal(promediar([]), null);
  const c = { latitude: 5, longitude: -75, accuracy: 4, altitude: 0, altitudeAccuracy: null };
  assert.equal(aLectura({ coords: c }).altura, null); // Android sin altura no es el nivel del mar
  assert.equal(aLectura({ coords: { ...c, altitude: 1800, altitudeAccuracy: 6 } }).altura, 1800);
});

test('escribe el área sin cifras que el GPS no puede asegurar', () => {
  assert.deepEqual(areaLegible(15_432), { area: 1.54, unidad: 'ha' });
  assert.deepEqual(areaLegible(2534), { area: 2530, unidad: 'm²' });
  assert.deepEqual(areaLegible(312.4), { area: 312, unidad: 'm²' });
});

test('un teléfono con la versión anterior conserva sus lotes y guarda la medida', async () => {
  const db = abrir();
  await migrar(db, 2);
  await db.runAsync("INSERT INTO lotes (id, nombre, area, creado_en, actualizado_en) VALUES ('v', 'Viejo', 2, 'a', 'a')");
  await migrar(db, MIGRACIONES.length);
  const viejo = (await repo.obtenerLote(db, 'v'))!;
  assert.deepEqual([viejo.nombre, viejo.area, viejo.altura, viejo.contorno], ['Viejo', 2, null, null]);
  const contorno = rectangulo(100, 50);
  await repo.guardarLote(db, { ...viejo, altura: 1540, region: 'andina', contorno: JSON.stringify(contorno) });
  const nuevo = (await repo.obtenerLote(db, 'v'))!;
  assert.deepEqual(leerContorno(nuevo.contorno), contorno);
  assert.deepEqual([nuevo.altura, nuevo.region], [1540, 'andina']);
  for (const malo of [null, '', '{"a":1}', '[[1,2]]', '[[1,2],[3,null],[5,6]]', '[[1,2],["x",4],[5,6]]']) {
    assert.equal(leerContorno(malo), null);
  }
});
