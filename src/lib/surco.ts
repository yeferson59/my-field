/** Medidas del dibujo del surco. El ancho va del día de siembra (izquierda) a la cosecha. */
export const ANCHO = 390;
export const ALTO = 62;
const MARGEN = 22;
const MATAS = 16;
const ALTO_MINIMO = 8;
const ALTO_MAXIMO = 46;
/** Días en que la mata se dibuja a su altura completa si no se sabe cuándo se cosecha. */
const CRECIMIENTO = 120;

/** Lo mínimo entre dos banderas para que se distingan. */
const SEPARACION = 15;

export type Surco = {
  matas: { x: number; alto: number }[];
  semillas: number[];
  banderas: number[];
};

/**
 * Reparte la vida de la siembra en el surco: hasta hoy hay matas, cada vez más altas, y después
 * semillas. `total` son los días hasta la cosecha; sin ese dato, hoy queda en el extremo derecho.
 */
export function calcularSurco({
  dias,
  total,
  tareas,
}: {
  dias: number;
  total: number | null;
  tareas: number[];
}): Surco {
  const fin = Math.max(total ?? dias, 1);
  const x = (dia: number) =>
    MARGEN + (Math.min(Math.max(dia, 0), fin) / fin) * (ANCHO - 2 * MARGEN);
  const tope =
    total === null
      ? ALTO_MINIMO + Math.min(Math.max(dias, 0) / CRECIMIENTO, 1) * (ALTO_MAXIMO - ALTO_MINIMO)
      : ALTO_MAXIMO;
  const surco: Surco = { matas: [], semillas: [], banderas: [] };
  for (let i = 0; i < MATAS; i++) {
    const avance = i / (MATAS - 1);
    if (avance * fin <= dias) {
      surco.matas.push({ x: x(avance * fin), alto: ALTO_MINIMO + avance * (tope - ALTO_MINIMO) });
    } else surco.semillas.push(x(avance * fin));
  }
  // Las que caen más allá de la cosecha no tienen lugar en el surco.
  // Las atrasadas tampoco: se perderían entre las matas y ya se avisan con texto.
  // Y dos muy seguidas se verían encimadas: basta con la primera.
  for (const b of tareas.filter((d) => d >= dias && d <= fin).sort((a, c) => a - c).map(x)) {
    if (b - (surco.banderas.at(-1) ?? -ANCHO) >= SEPARACION) surco.banderas.push(b);
  }
  return surco;
}
