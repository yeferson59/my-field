import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { SQLiteDatabase } from 'expo-sqlite';

import { leerCopia } from '@/db/copia';
import { aFechaISO } from '@/lib/formato';
import { archivoFoto } from '@/lib/fotos';
import { abrirPaquete, empaquetar, type CopiaAbierta } from '@/lib/paquete';

/** Crea el .zip y abre el menú de compartir (Archivos, WhatsApp, Drive…). */
export async function exportarCopia(
  db: SQLiteDatabase
): Promise<{ fotos: number; faltantes: number }> {
  const carpeta = new Directory(Paths.cache, 'copias');
  if (carpeta.exists) carpeta.delete(); // copias anteriores, ya compartidas
  carpeta.create({ intermediates: true });

  const archivo = new File(carpeta, `mi-campo-${aFechaISO(new Date())}.zip`);
  archivo.create();
  const salida = archivo.open(FileMode.WriteOnly);
  let resultado;
  try {
    resultado = await empaquetar(
      await leerCopia(db),
      async (nombre) => {
        const foto = archivoFoto(nombre);
        return foto.exists ? await foto.bytes() : null;
      },
      (trozo) => salida.writeBytes(trozo)
    );
  } finally {
    salida.close();
  }
  await Sharing.shareAsync(archivo.uri, {
    mimeType: 'application/zip',
    UTI: 'public.zip-archive',
    dialogTitle: 'Guardar copia de seguridad',
  });
  return resultado;
}

/** Deja elegir un archivo y lo abre. `null` si la persona cancela. */
export async function elegirCopia(): Promise<(CopiaAbierta & { cerrar: () => void }) | null> {
  const eleccion = await File.pickFileAsync();
  if (eleccion.canceled) return null;
  const archivo = eleccion.result;
  const entrada = archivo.open(FileMode.ReadOnly);
  try {
    const abierta = await abrirPaquete({
      tamano: archivo.size ?? 0,
      leer: async (desde, largo) => {
        entrada.offset = desde;
        return entrada.readBytes(largo);
      },
    });
    return { ...abierta, cerrar: () => entrada.close() };
  } catch (error) {
    entrada.close();
    throw error;
  }
}

export async function restaurarFoto(archivo: string, bytes: () => Promise<Uint8Array>) {
  const destino = archivoFoto(archivo);
  if (destino.exists) return;
  destino.parentDirectory.create({ intermediates: true, idempotent: true });
  await destino.write(await bytes());
}
