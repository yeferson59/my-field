/** Una lectura del GPS. `precision`: metros que puede fallar, según el propio teléfono. */
export type Lectura = {
  lat: number;
  lon: number;
  precision: number;
  altura: number | null;
  precisionAltura: number | null;
};

/** Esquinas en orden, como `[lat, lon]`. Así se guarda en la base. */
export type Contorno = [number, number][];

type Plano = { x: number; y: number };

const RAD = Math.PI / 180;

export function aLectura({
  coords: c,
}: {
  coords: {
    latitude: number;
    longitude: number;
    accuracy: number | null;
    altitude: number | null;
    altitudeAccuracy: number | null;
  };
}): Lectura {
  // Sin precisión vertical, Android informa altura 0 aunque no la sepa.
  const hayAltura = c.altitude !== null && c.altitudeAccuracy !== null && c.altitudeAccuracy > 0;
  return {
    lat: c.latitude,
    lon: c.longitude,
    precision: c.accuracy !== null && c.accuracy > 0 ? c.accuracy : 20,
    altura: hayAltura ? c.altitude : null,
    precisionAltura: hayAltura ? c.altitudeAccuracy : null,
  };
}

/** Promedio en el que pesan más las lecturas más precisas. */
export function promediar(lecturas: Lectura[]): Lectura | null {
  if (lecturas.length === 0) return null;
  const mejor = Math.min(...lecturas.map((l) => l.precision));
  // Las primeras lecturas suelen ser mucho peores que las demás.
  const buenas = lecturas.filter((l) => l.precision <= mejor * 2);
  const media = (valor: (l: Lectura) => number, error: (l: Lectura) => number, de: Lectura[]) => {
    const pesos = de.map((l) => 1 / error(l) ** 2);
    return de.reduce((s, l, i) => s + valor(l) * pesos[i], 0) / pesos.reduce((s, p) => s + p, 0);
  };
  const precision = (l: Lectura) => l.precision;
  const conAltura = buenas.filter((l) => l.altura !== null && l.precisionAltura! <= 50);
  return {
    lat: media((l) => l.lat, precision, buenas),
    lon: media((l) => l.lon, precision, buenas),
    // No se reduce al promediar: en pocos segundos el GPS repite el mismo error.
    precision: buenas.reduce((s, l) => s + l.precision, 0) / buenas.length,
    altura: conAltura.length
      ? media((l) => l.altura!, (l) => l.precisionAltura!, conAltura)
      : null,
    precisionAltura: conAltura.length
      ? conAltura.reduce((s, l) => s + l.precisionAltura!, 0) / conAltura.length
      : null,
  };
}

/** Metros hacia el este (x) y el norte (y) desde el primer punto, sobre el elipsoide WGS 84. */
export function aPlano(contorno: Contorno): Plano[] {
  if (contorno.length === 0) return [];
  const [lat0, lon0] = contorno[0];
  const f = lat0 * RAD;
  const porLat = 111_132.92 - 559.82 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f);
  const porLon = 111_412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f) + 0.118 * Math.cos(5 * f);
  return contorno.map(([lat, lon]) => ({ x: (lon - lon0) * porLon, y: (lat - lat0) * porLat }));
}

const distanciaPlana = (a: Plano, b: Plano) => Math.hypot(a.x - b.x, a.y - b.y);

export function distancia(a: [number, number], b: [number, number]): number {
  const [p, q] = aPlano([a, b]);
  return distanciaPlana(p, q);
}

/** Área horizontal en m², como la del catastro: en ladera, la superficie que se camina es mayor. */
export function medir(contorno: Contorno): { area: number; perimetro: number } {
  const p = aPlano(contorno);
  let doble = 0;
  let perimetro = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length];
    doble += a.x * b.y - b.x * a.y;
    perimetro += distanciaPlana(a, b);
  });
  return { area: Math.abs(doble) / 2, perimetro };
}

/**
 * Cuánto puede fallar el área (0,05 = 5 %). El error de cada esquina mueve el área en proporción a la
 * distancia entre sus dos vecinas. El teléfono informa el radio donde cae el 68 % de las veces, que
 * equivale a 1,51 desviaciones por eje.
 */
export function margenArea(contorno: Contorno, precisiones: number[]): number {
  const p = aPlano(contorno);
  const varianza = p.reduce((s, _, i) => {
    const vecinas = distanciaPlana(p[(i + 1) % p.length], p[(i + p.length - 1) % p.length]);
    return s + ((precisiones[i] / 1.51) * vecinas) ** 2 / 4;
  }, 0);
  return Math.sqrt(varianza) / medir(contorno).area;
}

/** Los bordes se cruzan cuando las esquinas no se marcaron en orden: el área saldría mal. */
export function seCruza(contorno: Contorno): boolean {
  const p = aPlano(contorno);
  const n = p.length;
  const giro = (a: Plano, b: Plano, c: Plano) =>
    Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // son bordes vecinos
      const [a, b, c, d] = [p[i], p[i + 1], p[j], p[(j + 1) % n]];
      if (giro(a, b, c) * giro(a, b, d) < 0 && giro(c, d, a) * giro(c, d, b) < 0) return true;
    }
  }
  return false;
}

export function centro(contorno: Contorno): { lat: number; lon: number } {
  const suma = contorno.reduce(([a, b], [lat, lon]) => [a + lat, b + lon], [0, 0]);
  return { lat: suma[0] / contorno.length, lon: suma[1] / contorno.length };
}

/** Sin más cifras de las que el GPS puede asegurar. */
export function areaLegible(m2: number): { area: number; unidad: 'ha' | 'm²' } {
  if (m2 >= 10_000) return { area: Math.round(m2 / 100) / 100, unidad: 'ha' };
  return { area: m2 >= 1000 ? Math.round(m2 / 10) * 10 : Math.round(m2), unidad: 'm²' };
}

/** El texto puede venir de una copia alterada: si no es un contorno válido, se ignora. */
export function leerContorno(texto: string | null): Contorno | null {
  try {
    const c: unknown = JSON.parse(texto ?? 'null');
    const valido =
      Array.isArray(c) &&
      c.length >= 3 &&
      c.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n)));
    return valido ? (c as Contorno) : null;
  } catch {
    return null;
  }
}
