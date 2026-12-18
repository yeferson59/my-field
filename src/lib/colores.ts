/*
 * La pantalla es el campo: cielo arriba, tierra abajo y cada siembra con el color de su cultivo.
 * El amarillo es solo para la acción principal. Los contrastes se comprueban en tests/colores.test.ts,
 * porque la app se lee a pleno sol.
 */
export const claro = {
  cielo: '#BCE3F5',
  fondo: '#FFFFFF',
  /** Verde monte: texto y controles elegidos. */
  tinta: '#0F3D2E',
  suave: '#36584A',
  relleno: '#E6F3F9',
  linea: '#C3D7DF',
  /** Botón secundario sobre el cielo o sobre una parcela. */
  velo: 'rgba(255, 255, 255, 0.6)',
  hoja: '#1C7038',
  peligro: '#A8201A',
  /** Barras de lluvia: las demás y la elegida. */
  lluvia: '#3A8BC4',
  lluviaElegida: '#0F4E7D',
};

export const oscuro: typeof claro = {
  cielo: '#12345A',
  fondo: '#0B2430',
  tinta: '#F2F8EE',
  suave: '#B9CFCB',
  relleno: '#183B4B',
  linea: '#2C5162',
  velo: 'rgba(255, 255, 255, 0.16)',
  hoja: '#8ADB86',
  peligro: '#FFA79E',
  lluvia: '#4A93C4',
  lluviaElegida: '#B5E3FA',
};

/** Iguales de día y de noche. */
export const fijos = {
  accion: '#FFC928',
  accionBorde: '#CF9300',
  sobreAccion: '#0F3D2E',
  tierra: '#74401F',
  tierraHonda: '#5C3015',
  sobreTierra: '#FFF3DF',
  semilla: '#EBCB9F',
};

/** Color de la parcela de cada cultivo: de día y de noche. */
const PARCELAS: Record<string, readonly [string, string]> = {
  maiz: ['#FFD65A', '#6B5000'],
  frijol: ['#F2AC95', '#7A3729'],
  papa: ['#E5C48F', '#69491F'],
  tomate: ['#FF9F88', '#8C2B1E'],
  cebolla: ['#EFC3DA', '#6E3C5B'],
  yuca: ['#DDCDB2', '#5A4836'],
  platano: ['#DCE66C', '#535E0D'],
  cafe: ['#9FD6B8', '#1E5B43'],
};
const OTRA_PARCELA = ['#B9E18C', '#3D6117'] as const;

export const idsParcela = [...Object.keys(PARCELAS), 'otro'];

export const colorParcela = (id: string | undefined, deNoche: boolean): string =>
  ((id && PARCELAS[id]) || OTRA_PARCELA)[deNoche ? 1 : 0];
