import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evaluarCultivo } from '../src/lib/aptitud.ts';
import { temperaturaPorAltura } from '../src/lib/clima.ts';
import { enLista, fechaDia, hora } from '../src/lib/formato.ts';
import { compararConNormal, leerEstaciones, lluviaEn, medidaPorMes, resumirLluvia } from '../src/lib/lluvia.ts';
import { duracionEnClima, duracionPropia } from '../src/lib/duracion.ts';
import { PLANTILLAS } from '../src/lib/plantillas.ts';
import { descargarPronostico, describirLluvia, leerRespuesta, zonaDe } from '../src/lib/pronostico.ts';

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

test('suma lo medido por mes en los últimos doce', () => {
  const r = medidaPorMes(
    [
      { fecha: '2026-12-18', mm: 10 }, { fecha: '2026-12-01', mm: 2.5 }, { fecha: '2026-03-31', mm: 0 },
      { fecha: '2026-01-01', mm: 7 }, { fecha: '2025-12-31', mm: 99 }, { fecha: '2026-12-25', mm: 50 },
    ],
    '2026-12-18'
  );
  assert.deepEqual(r, [7, null, 0, null, null, null, null, null, null, null, null, 12.5]);
  assert.equal(medidaPorMes([{ fecha: '2025-12-31', mm: 4 }], '2026-11-30')[11], 4); // del año pasado
  assert.equal(medidaPorMes([{ fecha: '2026-03-01', mm: 4 }], '2027-01-31')[2], 4);
  assert.deepEqual([130, 100, 70].map((mm) => compararConNormal(mm, 100)), ['más de lo normal', 'cerca de lo normal', 'menos de lo normal']);
});

const horasDe = (fechas: string[]) => fechas.flatMap((f) => Array.from({ length: 24 }, (_, h) => `${f}T${String(h).padStart(2, '0')}:00`));
const respuesta = (lluvia: Record<number, number>) => ({
  daily: { time: ['2026-12-18', '2026-12-19'], precipitation_probability_max: [90, null] },
  hourly: { time: horasDe(['2026-12-18', '2026-12-19']), precipitation: Array.from({ length: 48 }, (_, h) => lluvia[h] ?? (h === 3 ? null : 0)) },
});

test('entiende el pronóstico y dice cuánto llueve y cuándo', () => {
  const [hoy, manana] = leerRespuesta(respuesta({ 13: 8, 15: 4.04, 20: 1, 30: 0.2 }));
  assert.deepEqual(hoy, { fecha: '2026-12-18', mm: 13, probabilidad: 90, cuando: 'la tarde' });
  assert.deepEqual(manana, { fecha: '2026-12-19', mm: 0.2, probabilidad: null, cuando: null });
  assert.equal(describirLluvia(hoy), 'Lluvia, unos 13\u00a0mm, sobre todo en la tarde');
  assert.equal(describirLluvia(manana), 'Casi sin lluvia');
  assert.equal(describirLluvia({ ...manana, probabilidad: 80 }), 'Puede lloviznar');
  assert.equal(describirLluvia({ ...hoy, mm: 2, cuando: null }), 'Lluvia ligera, unos 2\u00a0mm');
  assert.equal(describirLluvia({ ...hoy, mm: 35, cuando: null }), 'Lluvia fuerte, unos 35\u00a0mm');
  for (const malo of [null, {}, { error: true }, { daily: { time: [] } }]) assert.throws(() => leerRespuesta(malo));
  assert.equal(fechaDia('2026-12-19', '2026-12-18'), 'Mañana');
  assert.equal(fechaDia('2026-12-20', '2026-12-18'), 'Domingo 20');
  assert.deepEqual([[0, 5], [12, 0], [15, 5]].map(([h, m]) => hora(new Date(2026, 0, 1, h, m))), ['12:05', '12:00', '3:05'].map((t, i) => `${t}\u00a0${i ? 'p.' : 'a.'}\u00a0m.`));
});

test('al pedir el pronóstico solo sale la zona, y sin señal lo dice', async () => {
  const original = globalThis.fetch;
  const pedidas: string[] = [];
  const responder = (f: () => Response | Promise<Response>) => {
    globalThis.fetch = (async (url: string) => { pedidas.push(url); return f(); }) as any;
  };
  try {
    responder(() => Response.json(respuesta({})));
    assert.equal((await descargarPronostico(4.60971, -74.08175)).length, 2);
    assert.match(pedidas[0], /latitude=4\.6&longitude=-74\.1&/);
    assert.doesNotMatch(pedidas[0], /4\.60|74\.08/);
    assert.equal(zonaDe(4.60971, -74.08175), '4.6,-74.1');
    responder(() => { throw new TypeError('Network request failed'); });
    assert.equal(await descargarPronostico(4.6, -74.1), 'sin-senal');
    responder(() => new Response('<html>Ingresa al wifi</html>'));
    assert.equal(await descargarPronostico(4.6, -74.1), 'sin-servicio');
    responder(() => new Response('x', { status: 503 }));
    assert.equal(await descargarPronostico(4.6, -74.1), 'sin-servicio');
  } finally {
    globalThis.fetch = original;
  }
});

test('los días hasta la cosecha coinciden con la tabla de café de Cenicafé', () => {
  const tabla = [1438, 1150, 958, 821, 719, 639, 575, 523, 479, 442]; // de 14 a 23 °C
  tabla.forEach((dias, i) => {
    const [min, max] = duracionEnClima('Café', 14 + i)!.dias;
    assert.ok(min === max && Math.abs(min - dias) <= 3, `${14 + i} °C: ${min} y no ${dias}`);
  });
});

test('los días hasta la cosecha se acercan a ensayos que no se usaron para calcularlos', () => {
  const casos: [cultivo: string, temperatura: number, desde: number, hasta: number, ensayo: string][] = [
    ['Plátano', 21, 470, 480, 'Cayón y otros, 2004, Montenegro (Quindío), 1.310 m'],
    ['Plátano', 25, 330, 360, 'Finagro, 2025, Casanare, 430 m'],
    ['Papa', 11, 150, 165, 'Finagro, ICA Morita, de 2.500 a 3.400 m'],
    ['Maíz', 24, 120, 150, 'HarvestPlus, zonas cálidas y medias'],
    ['Cebolla de bulbo', 13, 130, 130, 'UPTC, 2017, Tunja'],
    ['Tomate', 21, 90, 90, 'FAO y Corpoica, Antioquia'],
  ];
  for (const [cultivo, temperatura, desde, hasta, ensayo] of casos) {
    const [min, max] = duracionEnClima(cultivo, temperatura)!.dias;
    assert.ok(max >= desde * 0.85 && min <= hasta * 1.15, `${ensayo}: ${min} a ${max}`);
  }
});

test('con más frío ningún cultivo tarda menos, y fuera de lo estudiado lo dice', () => {
  for (const { nombre } of PLANTILLAS) {
    for (let t = 5; t < 32; t++) {
      const [a, b] = [duracionEnClima(nombre, t)!, duracionEnClima(nombre, t + 1)!];
      assert.ok(a.dias[0] >= b.dias[0] && a.dias[1] >= b.dias[1] && a.dias[0] <= a.dias[1], `${nombre} a ${t} °C`);
    }
  }
  assert.deepEqual(duracionEnClima('Maíz amarillo', 14), { dias: [300, 300], oMas: false, fuente: 'Fenalce, Agrosavia y Universidad de Nariño' });
  assert.equal(duracionEnClima('Maíz', 12)!.oMas, true);
  assert.deepEqual(duracionEnClima('Maíz', 35)!.dias, [120, 120]);
  assert.equal(duracionEnClima('Arracacha', 18), null);
});

test('aprende de las cosechas propias del mismo cultivo, variedad y lote', () => {
  const c = (siembra_id: string, cultivo: string, dias: number, variedad: string | null = null, lote_id = 'l1') => ({ siembra_id, lote_id, cultivo, variedad, dias });
  const busca = (cosechas: any[], cultivo: string, variedad = '', lotes = ['l1']) =>
    duracionPropia(cosechas, { id: 'nueva', cultivo, variedad }, lotes);
  const maices = [c('a', 'Maíz', 280), c('b', 'maiz amarillo', 265), c('d', 'Maíz', 230, 'ICA V-305'), c('e', 'Maíz', 240, 'Ica v 305')];

  assert.deepEqual(busca(maices, 'Maíz'), { dias: [280, 280], lotes: ['l1'], veces: 1 }); // la otra sin variedad
  assert.deepEqual(busca(maices, 'Maíz', 'ICA V-305'), { dias: [230, 240], lotes: ['l1'], veces: 2 });
  assert.deepEqual(busca(maices, 'Maíz', 'Amarillo')!.dias, [265, 265]); // en el nombre o en su casilla
  assert.deepEqual(busca(maices, 'Maíz', 'ICA V-508')!.dias, [280, 280]); // de otra variedad no sirve
  assert.equal(busca([c('d', 'Maíz', 230, 'ICA V-305')], 'Maíz', 'ICA V-508'), null);
  assert.deepEqual(busca([c('d', 'Papa criolla', 120)], 'Papa')!.dias, [120, 120]);
  assert.equal(busca([c('d', 'Papa criolla', 120)], 'Papa pastusa'), null);

  assert.equal(busca(maices, 'Maíz', '', ['l2']), null);
  assert.equal(busca(maices, 'Papa'), null);
  assert.equal(duracionPropia([c('a', 'Maíz', 280)], { id: 'a', cultivo: 'Maíz', variedad: '' }, ['l1']), null); // ella misma
  assert.deepEqual(busca([c('a', 'Arracacha', 330)], 'arracacha ')!.dias, [330, 330]); // cultivos sin plantilla
  assert.equal(busca([c('a', 'Arracacha', 330)], ''), null);
  // Un cafetal viejo anotado con la fecha de hoy no enseña nada.
  assert.equal(busca([c('a', 'Café', 30), c('b', 'Café', 4000), c('d', 'Maíz', 0)], 'Café'), null);
});
