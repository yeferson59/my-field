import { inflateSync, strFromU8, strToU8, Zip, ZipDeflate, ZipPassThrough } from 'fflate';

import { validarCopia, type Copia } from '../db/copia.ts';

/*
 * La copia es un .zip normal: datos.json y la carpeta fotos/. Se arma y se lee por partes para no
 * cargar todas las fotos en la memoria del teléfono.
 */

const DATOS = 'datos.json';
const DANADO = 'El archivo está dañado o incompleto.';

/** Nombre que la app da a sus fotos. Cualquier otro se ignora al restaurar. */
export const esFoto = (archivo: string) => /^[0-9a-f-]{36}\.jpg$/i.test(archivo);

export async function empaquetar(
  copia: Copia,
  leerFoto: (archivo: string) => Promise<Uint8Array | null>,
  escribir: (trozo: Uint8Array) => Promise<void>
): Promise<{ fotos: number; faltantes: number }> {
  const pendientes: Uint8Array[] = [];
  let fallo: Error | null = null;
  const zip = new Zip((error, trozo) => {
    if (error) fallo = error;
    else pendientes.push(trozo);
  });
  const vaciar = async () => {
    if (fallo) throw fallo;
    for (const trozo of pendientes.splice(0)) await escribir(trozo);
  };

  const datos = new ZipDeflate(DATOS, { level: 6 });
  zip.add(datos);
  datos.push(strToU8(JSON.stringify(copia)), true);
  await vaciar();

  let fotos = 0;
  let faltantes = 0;
  for (const { archivo, eliminado_en } of copia.tablas.fotos ?? []) {
    if (eliminado_en || typeof archivo !== 'string' || !esFoto(archivo)) continue;
    const bytes = await leerFoto(archivo);
    if (!bytes) {
      faltantes++;
      continue;
    }
    const entrada = new ZipPassThrough(`fotos/${archivo}`); // un JPG ya viene comprimido
    zip.add(entrada);
    entrada.push(bytes, true);
    await vaciar();
    fotos++;
  }
  zip.end();
  await vaciar();
  return { fotos, faltantes };
}

export type Origen = {
  tamano: number;
  leer: (desde: number, largo: number) => Promise<Uint8Array>;
};
type Entrada = { nombre: string; metodo: number; largo: number; posicion: number };

const vista = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Lee el índice que todo .zip lleva al final. */
async function leerIndice(origen: Origen): Promise<Entrada[]> {
  const largoCola = Math.min(origen.tamano, 22 + 65_535);
  const cola = await origen.leer(origen.tamano - largoCola, largoCola);
  const v = vista(cola);
  let fin = cola.length - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error(DANADO);

  const indice = await origen.leer(v.getUint32(fin + 16, true), v.getUint32(fin + 12, true));
  const vi = vista(indice);
  const entradas: Entrada[] = [];
  for (let p = 0, n = v.getUint16(fin + 10, true); n > 0; n--) {
    if (vi.getUint32(p, true) !== 0x02014b50) throw new Error(DANADO);
    const largoNombre = vi.getUint16(p + 28, true);
    entradas.push({
      nombre: strFromU8(indice.subarray(p + 46, p + 46 + largoNombre)),
      metodo: vi.getUint16(p + 10, true),
      largo: vi.getUint32(p + 20, true),
      posicion: vi.getUint32(p + 42, true),
    });
    p += 46 + largoNombre + vi.getUint16(p + 30, true) + vi.getUint16(p + 32, true);
  }
  return entradas;
}

async function extraer(origen: Origen, e: Entrada): Promise<Uint8Array> {
  const cabecera = vista(await origen.leer(e.posicion, 30));
  if (cabecera.getUint32(0, true) !== 0x04034b50) throw new Error(DANADO);
  const inicio = e.posicion + 30 + cabecera.getUint16(26, true) + cabecera.getUint16(28, true);
  const bytes = await origen.leer(inicio, e.largo);
  if (bytes.length !== e.largo) throw new Error(DANADO);
  return e.metodo === 0 ? bytes : inflateSync(bytes);
}

export type CopiaAbierta = {
  copia: Copia;
  fotos: { archivo: string; leer: () => Promise<Uint8Array> }[];
};

export async function abrirPaquete(origen: Origen): Promise<CopiaAbierta> {
  let entradas: Entrada[];
  let dato: unknown;
  try {
    entradas = await leerIndice(origen);
    const datos = entradas.find((e) => e.nombre === DATOS);
    dato = datos ? JSON.parse(strFromU8(await extraer(origen, datos))) : null;
  } catch {
    throw new Error(DANADO);
  }
  return {
    copia: validarCopia(dato),
    fotos: entradas
      .map((e) => ({ archivo: e.nombre.replace(/^fotos\//, ''), leer: () => extraer(origen, e) }))
      .filter((f) => esFoto(f.archivo)),
  };
}
