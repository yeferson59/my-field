import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evaluarCultivo } from '../src/lib/aptitud.ts';
import { temperaturaPorAltura } from '../src/lib/clima.ts';
import { enLista } from '../src/lib/formato.ts';
import { leerEstaciones, lluviaEn, resumirLluvia } from '../src/lib/lluvia.ts';
import { PLANTILLAS } from '../src/lib/plantillas.ts';

test('calcula la temperatura con la altura y la región', () => {
  assert.deepEqual(temperaturaPorAltura(1500, 'andina'), { media: 20, maxima: 25, minima: 15 });
  assert.equal(temperaturaPorAltura(1000, 'andina')!.media, 23);
  assert.equal(temperaturaPorAltura(2600, 'andina')!.media, 14); // Bogotá
  assert.deepEqual(temperaturaPorAltura(10, 'caribe'), { media: 28, maxima: 33, minima: 23 });
  assert.deepEqual(temperaturaPorAltura(50, 'pacifica'), { media: 27, maxima: null, minima: null });
  assert.equal(temperaturaPorAltura(1500, null), null);
  assert.equal(temperaturaPorAltura(5000, 'andina'), null); // fuera del estudio
});

test('las estaciones del IDEAM se leen completas', () => {
  const todas = leerEstaciones();
  assert.ok(todas.length > 1500);
  for (const e of todas) {
    assert.ok(e.nombre && e.meses.length === 12 && e.meses.every((mm) => mm >= 0 && mm < 2000), e.nombre);
    assert.ok(e.lat > -5 && e.lat < 14 && e.lon > -82 && e.lon < -66, e.nombre);
  }
});

test('la lluvia sale de las tres estaciones más cercanas', () => {
  const estacion = (nombre: string, lat: number, mm: number) => ({ nombre, lat, lon: -75, meses: Array(12).fill(mm) });
  const lista = [estacion('Lejos', 5.3, 900), estacion('B', 5.04, 200), estacion('A', 5.02, 100), estacion('C', 5.1, 300)];
  const r = lluviaEn(5, -75, lista)!;
  assert.deepEqual(r.estaciones.map((e) => e.nombre), ['A', 'B', 'C']);
  assert.ok(Math.abs(r.estaciones[0].km - 2.2) < 0.1);
  assert.ok(r.meses[0] > 100 && r.meses[0] < 150, `${r.meses[0]}`); // pesa más la de al lado
  assert.deepEqual(lluviaEn(5.02, -75, [lista[2]])!.meses, Array(12).fill(100));
  assert.equal(lluviaEn(40.4, -3.7), null); // sin estaciones cerca
});

test('al esconder una estación, las vecinas la predicen con un error razonable', () => {
  const todas = leerEstaciones();
  const errores: number[] = [];
  let aciertos = 0;
  for (let i = 0; i < todas.length; i += 5) {
    const real = todas[i];
    const r = lluviaEn(real.lat, real.lon, todas.filter((e) => e !== real));
    if (!r) continue;
    const a = resumirLluvia(real.meses);
    errores.push(Math.abs(resumirLluvia(r.meses).total - a.total) / a.total);
    const orden = r.meses.map((_, mes) => mes).sort((x, y) => r.meses[x] - r.meses[y]);
    if (a.secos.includes(orden[0]) && a.lluviosos.includes(orden[11])) aciertos++;
  }
  errores.sort((x, y) => x - y);
  assert.ok(errores.length > 300);
  assert.ok(errores[Math.floor(errores.length / 2)] < 0.13, 'error típico');
  assert.ok(errores[Math.floor(errores.length * 0.8)] < 0.27, '8 de cada 10');
  assert.ok(aciertos / errores.length > 0.88, 'mes más seco y más lluvioso');
});

test('resume la lluvia en el orden del calendario', () => {
  const r = resumirLluvia([50, 60, 120, 200, 210, 100, 70, 80, 130, 220, 190, 90]);
  assert.deepEqual(r, { total: 1520, lluviosos: [3, 4, 9], secos: [0, 1, 6] });
  assert.equal(enLista(['abril', 'mayo', 'octubre']), 'abril, mayo y octubre');
  assert.equal(enLista(['Chía', 'Ibagué']), 'Chía e Ibagué');
  assert.equal(enLista(['Una']), 'Una');
});

test('dice qué se da bien según la temperatura', () => {
  const en = (cultivo: string, altura: number) =>
    evaluarCultivo(cultivo, temperaturaPorAltura(altura, 'andina')!.media)!.aptitud;
  assert.equal(en('Papa', 2600), 'bien');
  assert.equal(en('Papa', 1000), 'no');
  assert.equal(en('Café', 1500), 'bien');
  assert.equal(en('Café', 2000), 'puede');
  assert.equal(en('Café', 300), 'no');
  assert.equal(en('Plátano', 300), 'bien');
  assert.equal(en('Plátano', 2600), 'no');
  assert.equal(en('Yuca', 1200), 'bien');
  assert.equal(en('Maíz amarillo', 2600), 'puede');
  assert.match(evaluarCultivo('Maíz', 14)!.nota!, /clima frío/);
  assert.equal(evaluarCultivo('Maíz', 25)!.nota, null);
  assert.equal(evaluarCultivo('Café', 20)!.prefiere, 'de 18 a 22\u00a0°C');
  assert.equal(evaluarCultivo('Plátano', 20)!.prefiere, '20\u00a0°C o más');
  assert.equal(evaluarCultivo('Ahuyama', 20), null); // sin fuente, no opina
  for (const p of PLANTILLAS) assert.ok(evaluarCultivo(p.nombre, 20), p.nombre);
});
