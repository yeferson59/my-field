/*
 * Lluvia de los próximos 7 días, de Open-Meteo.com (datos CC BY 4.0, gratis para uso no comercial).
 * No se usa su temperatura: en varias ciudades de Colombia salía hasta 4 °C por encima de lo normal, y
 * eso podría esconder una helada.
 */
const PARTES = ['la madrugada', 'la mañana', 'la tarde', 'la noche'] as const;

export type DiaPronostico = {
  fecha: string;
  mm: number;
  /** De 0 a 100. En zonas de montaña suele ser alta aunque casi no llueva. */
  probabilidad: number | null;
  /** Parte del día en que cae la mayoría, si hay una clara. */
  cuando: (typeof PARTES)[number] | null;
};

export type Pronostico = { guardado: string; dias: DiaPronostico[] };

/** La zona, de unos 10 km, y no el punto exacto: es lo único que sale del teléfono. */
export function zonaDe(lat: number, lon: number): string {
  return `${lat.toFixed(1)},${lon.toFixed(1)}`;
}

export function leerRespuesta(dato: unknown): DiaPronostico[] {
  const r = dato as {
    daily?: { time?: string[]; precipitation_probability_max?: (number | null)[] };
    hourly?: { time?: string[]; precipitation?: (number | null)[] };
  } | null;
  const fechas = r?.daily?.time;
  const horas = r?.hourly?.time;
  const lluvia = r?.hourly?.precipitation;
  if (!Array.isArray(fechas) || !Array.isArray(horas) || !Array.isArray(lluvia)) {
    throw new Error('El pronóstico llegó incompleto.');
  }
  return fechas.map((fecha, i) => {
    const partes = [0, 0, 0, 0];
    horas.forEach((hora, h) => {
      // Las horas ya vienen en la hora local: "2026-12-18T13:00".
      if (hora.startsWith(fecha))
        partes[Math.floor(Number(hora.slice(11, 13)) / 6)] += lluvia[h] ?? 0;
    });
    const total = partes.reduce((s, mm) => s + mm, 0);
    const principal = partes.indexOf(Math.max(...partes));
    return {
      fecha,
      mm: Math.round(total * 10) / 10,
      probabilidad: r?.daily?.precipitation_probability_max?.[i] ?? null,
      cuando: total >= 1 && partes[principal] >= total * 0.6 ? PARTES[principal] : null,
    };
  });
}

/** `sin-senal`: no hay internet o no alcanza. `sin-servicio`: respondió, pero con un error. */
export async function descargarPronostico(
  lat: number,
  lon: number
): Promise<DiaPronostico[] | 'sin-senal' | 'sin-servicio'> {
  const [zonaLat, zonaLon] = zonaDe(lat, lon).split(',');
  const corte = new AbortController();
  const espera = setTimeout(() => corte.abort(), 20_000);
  try {
    const respuesta = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${zonaLat}&longitude=${zonaLon}` +
        '&daily=precipitation_probability_max&hourly=precipitation&timezone=auto&forecast_days=7',
      { signal: corte.signal }
    );
    if (!respuesta.ok) return 'sin-servicio';
    const texto = await respuesta.text();
    try {
      return leerRespuesta(JSON.parse(texto));
    } catch {
      return 'sin-servicio'; // por ejemplo, la página de ingreso de un wifi público
    }
  } catch {
    return 'sin-senal';
  } finally {
    clearTimeout(espera);
  }
}

/** "Lluvia, unos 12 mm, sobre todo en la tarde" */
export function describirLluvia({ mm, probabilidad, cuando }: DiaPronostico): string {
  if (mm < 1) return (probabilidad ?? 0) >= 60 ? 'Puede lloviznar' : 'Casi sin lluvia';
  const fuerza = mm >= 20 ? 'Lluvia fuerte' : mm >= 5 ? 'Lluvia' : 'Lluvia ligera';
  return `${fuerza}, unos ${Math.round(mm)}\u00a0mm${cuando ? `, sobre todo en ${cuando}` : ''}`;
}
