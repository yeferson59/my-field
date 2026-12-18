/**
 * Tiempos basados en manuales técnicos (ver `fuente`). Donde el manual da un rango se eligió un día
 * dentro de él, y la revisión de plagas cada 15 días es una práctica general, no del manual.
 * Cambian con la variedad, el clima, la altura y el suelo: en la app todo se puede ajustar.
 */
export type TareaPlantilla = { dia: number; tipo: string; titulo: string; cada?: number };

export type Plantilla = {
  id: string;
  nombre: string;
  desde: 'siembra' | 'trasplante';
  /** Días hasta la cosecha: primero y último del rango habitual. */
  cosecha: readonly [number, number];
  tareas: readonly TareaPlantilla[];
  fuente: string;
};

const REVISAR: TareaPlantilla = {
  dia: 15,
  tipo: 'observacion',
  titulo: 'Revisar plagas y enfermedades',
  cada: 15,
};

export const PLANTILLAS: readonly Plantilla[] = [
  {
    id: 'maiz',
    nombre: 'Maíz',
    desde: 'siembra',
    cosecha: [120, 150],
    tareas: [
      REVISAR,
      { dia: 20, tipo: 'deshierbe', titulo: 'Primer deshierbe' },
      { dia: 28, tipo: 'abono', titulo: 'Segundo abono (maíz rodillero)' },
      { dia: 40, tipo: 'deshierbe', titulo: 'Segundo deshierbe' },
      { dia: 45, tipo: 'abono', titulo: 'Tercer abono, si va creciendo lento' },
    ],
    fuente: 'HarvestPlus y CGIAR, maíz en Colombia',
  },
  {
    id: 'frijol',
    nombre: 'Fríjol',
    desde: 'siembra',
    cosecha: [80, 95],
    tareas: [
      REVISAR,
      { dia: 15, tipo: 'deshierbe', titulo: 'Primer deshierbe' },
      { dia: 40, tipo: 'deshierbe', titulo: 'Segundo deshierbe' },
    ],
    fuente:
      'Corpoica, variedades de fríjol arbustivo (Colombia), e ICTA y CGIAR, labores (Guatemala)',
  },
  {
    id: 'papa',
    nombre: 'Papa',
    desde: 'siembra',
    cosecha: [120, 180],
    tareas: [REVISAR, { dia: 40, tipo: 'deshierbe', titulo: 'Deshierbe y aporque' }],
    fuente: 'Fedepapa (Colombia) y UNL (Ecuador)',
  },
  {
    id: 'tomate',
    nombre: 'Tomate',
    desde: 'trasplante',
    cosecha: [80, 115],
    tareas: [
      REVISAR,
      { dia: 20, tipo: 'abono', titulo: 'Primer abono después del trasplante' },
      { dia: 28, tipo: 'poda', titulo: 'Poda de formación y quitar chupones' },
      { dia: 35, tipo: 'deshierbe', titulo: 'Deshierbe (empieza la época crítica)' },
      { dia: 40, tipo: 'abono', titulo: 'Segundo abono' },
      { dia: 55, tipo: 'deshierbe', titulo: 'Segundo deshierbe' },
      { dia: 60, tipo: 'abono', titulo: 'Tercer abono' },
    ],
    fuente: 'FAO y Corpoica, tomate en Antioquia',
  },
  {
    id: 'cebolla',
    nombre: 'Cebolla de bulbo',
    desde: 'trasplante',
    cosecha: [100, 130],
    tareas: [
      { dia: 9, tipo: 'abono', titulo: 'Primer abono después del trasplante' },
      REVISAR,
      { dia: 30, tipo: 'abono', titulo: 'Segundo abono' },
      { dia: 60, tipo: 'abono', titulo: 'Tercer abono' },
    ],
    fuente: 'U. Agraria La Molina (Perú) y U. de La Plata (Argentina)',
  },
  {
    id: 'yuca',
    nombre: 'Yuca',
    desde: 'siembra',
    cosecha: [270, 720],
    tareas: [
      { dia: 22, tipo: 'deshierbe', titulo: 'Primer deshierbe' },
      { dia: 40, tipo: 'deshierbe', titulo: 'Segundo deshierbe' },
      { dia: 60, tipo: 'deshierbe', titulo: 'Tercer deshierbe' },
      { dia: 115, tipo: 'deshierbe', titulo: 'Cuarto deshierbe' },
    ],
    fuente: 'CIAT, control de malezas en yuca',
  },
  {
    id: 'platano',
    nombre: 'Plátano',
    desde: 'siembra',
    cosecha: [270, 315],
    tareas: [{ dia: 90, tipo: 'poda', titulo: 'Deshije (y después, abonar)', cada: 60 }],
    fuente: 'IDIAP, plátano en Panamá',
  },
  {
    id: 'cafe',
    nombre: 'Café',
    desde: 'siembra',
    cosecha: [540, 540],
    tareas: [
      { dia: 60, tipo: 'abono', titulo: 'Abono del mes 2' },
      { dia: 180, tipo: 'abono', titulo: 'Abono del mes 6' },
      { dia: 300, tipo: 'abono', titulo: 'Abono del mes 10' },
      { dia: 420, tipo: 'abono', titulo: 'Abono del mes 14' },
      { dia: 540, tipo: 'abono', titulo: 'Abono del mes 18' },
    ],
    fuente: 'Cenicafé, café en crecimiento (Colombia)',
  },
];

const palabras = (texto: string, corte = /[^a-z]+/) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(corte)
    .filter(Boolean);

/** Reconoce el cultivo aunque lleve más texto: "Maíz amarillo" es maíz. "Papaya" no es papa. */
export function plantillaDe(cultivo: string): Plantilla | null {
  const escritas = palabras(cultivo);
  return PLANTILLAS.find((p) => escritas.includes(p.id)) ?? null;
}

/** Igual para "Maíz" y "maiz amarillo": junta las siembras de un mismo cultivo. */
export function claveCultivo(cultivo: string): string {
  return plantillaDe(cultivo)?.id ?? palabras(cultivo).join(' ');
}

const CON_NUMEROS = /[^a-z0-9]+/; // "ICA V-305" y "ICA V-508" son distintas

/** La variedad, esté en su casilla o en el nombre ("Maíz amarillo"). Vacía si no se sabe. */
export function claveVariedad(cultivo: string, variedad: string | null): string {
  const escrita = palabras(variedad ?? '', CON_NUMEROS).join(' ');
  const plantilla = plantillaDe(cultivo);
  if (escrita || !plantilla) return escrita;
  const comunes = palabras(plantilla.nombre);
  return palabras(cultivo, CON_NUMEROS)
    .filter((p) => !comunes.includes(p))
    .join(' ');
}

export function tiempoCosecha([min, max]: readonly [number, number]): string {
  const enMeses = min >= 270;
  const a = enMeses ? Math.round(min / 30) : min;
  const b = enMeses ? Math.round(max / 30) : max;
  const unidad = enMeses ? 'meses' : 'días';
  return a === b ? `cerca de ${a} ${unidad}` : `de ${a} a ${b} ${unidad}`;
}

/**
 * Las de la plantilla más el aviso de cosecha, en orden. Sirve también sin plantilla.
 * `diaActual`: días que ya lleva la siembra; lo que se repite arranca en su próxima fecha.
 */
export function tareasSugeridas(
  plantilla: Plantilla | null,
  diasCosecha: number | null,
  diaActual = 0
): TareaPlantilla[] {
  const tareas = (plantilla?.tareas ?? []).map((t) =>
    t.cada && t.dia < diaActual
      ? { ...t, dia: t.dia + Math.ceil((diaActual - t.dia) / t.cada) * t.cada }
      : t
  );
  if (diasCosecha) {
    tareas.push({ dia: diasCosecha, tipo: 'cosecha', titulo: 'Revisar si ya está para cosechar' });
  }
  return tareas.sort((a, b) => a.dia - b.dia);
}
