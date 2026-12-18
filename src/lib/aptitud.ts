import { FIJO } from './formato.ts';
import { plantillaDe } from './plantillas.ts';

export type Aptitud = 'bien' | 'puede' | 'no';

type Rango = readonly [min: number, max: number];

/**
 * Temperatura media del año que le sirve a cada cultivo, en °C. Para agregar uno hace falta una fuente
 * técnica: si no la hay, se deja por fuera y la app no opina.
 * `bien`: aptitud alta. `puede`: aptitud media o baja. Más allá no es apto.
 */
const REQUISITOS: Record<string, { bien: Rango; puede: Rango; frio?: string }> = {
  // Agrosavia, "Aspectos técnicos de la producción de maíz en Colombia": de 20 a 29 °C. Finagro y
  // Fenalce: hasta los 3.000 m, que en la región Andina son unos 11 °C.
  maiz: {
    bien: [20, 29],
    puede: [11, Infinity],
    frio: 'Necesita semilla de clima frío y se demora más.',
  },
  // FAO y Corpoica, "Fríjol voluble", y Agrosavia, "Modelo productivo de fríjol para el Caribe seco": de
  // 15 a 27 °C. Catálogo de variedades de Corpoica: hasta los 2.700 m, que son unos 13 °C. El calor baja
  // la cosecha, sin un límite claro.
  frijol: {
    bien: [15, 27],
    puede: [13, Infinity],
    frio: 'Necesita una variedad de clima frío.',
  },
  // UPRA, anexo 10 de la metodología UAF, 2021. Aptitud alta: papa, 8 a 12 °C; Diacol Capiro, 12 a 15 °C.
  papa: { bien: [8, 15], puede: [8, 16] },
  // FAO y Corpoica, "Buenas prácticas en tomate bajo condiciones protegidas", tablas 3 y 4.
  tomate: { bien: [21, 27], puede: [18, 32], frio: 'En clima más frío se siembra en invernadero.' },
  // UPRA, "Cebolla de bulbo: identificación de zonas aptas".
  cebolla: { bien: [20, 28], puede: [10, Infinity] },
  // Agrosavia, "Generalidades del cultivo de yuca": de 20 a 30 °C y hasta los 1.800 m, que en la región
  // Andina son unos 18 °C.
  yuca: { bien: [20, 30], puede: [18, 30] },
  // UPRA, "Cultivo comercial de plátano: identificación de zonas aptas".
  platano: { bien: [20, Infinity], puede: [17, Infinity] },
  // UPRA, anexo 10 de la metodología UAF, 2021: café tecnificado en clima templado.
  cafe: { bien: [18, 22], puede: [16, 24] },
};

export const FUENTES_APTITUD = 'la UPRA, Agrosavia, la FAO y Finagro';

const entre = (n: number, [min, max]: Rango) => n >= min && n <= max;

/** `null` si no se sabe qué necesita ese cultivo. */
export function evaluarCultivo(
  cultivo: string,
  temperatura: number
): { aptitud: Aptitud; prefiere: string; nota: string | null } | null {
  const id = plantillaDe(cultivo)?.id;
  const r = id ? REQUISITOS[id] : undefined;
  if (!r) return null;
  const [min, max] = r.bien;
  return {
    aptitud: entre(temperatura, r.bien) ? 'bien' : entre(temperatura, r.puede) ? 'puede' : 'no',
    prefiere: max === Infinity ? `${min}${FIJO}°C o más` : `de ${min} a ${max}${FIJO}°C`,
    nota: (temperatura < min && r.frio) || null,
  };
}
