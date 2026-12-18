import type { SQLiteDatabase } from 'expo-sqlite';

import { leerCopia } from '@/db/copia';
import { aFechaISO } from '@/lib/formato';
import { abrirPaquete, empaquetar, type CopiaAbierta } from '@/lib/paquete';

// Vista previa en el navegador: mismo formato, con descarga y selector de archivos.
export async function exportarCopia(db: SQLiteDatabase) {
  const trozos: Uint8Array[] = [];
  const resultado = await empaquetar(
    await leerCopia(db),
    async () => null,
    async (trozo) => void trozos.push(trozo)
  );
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(new Blob(trozos as BlobPart[], { type: 'application/zip' }));
  enlace.download = `mi-campo-${aFechaISO(new Date())}.zip`;
  enlace.click();
  return resultado;
}

export async function elegirCopia(): Promise<(CopiaAbierta & { cerrar: () => void }) | null> {
  const archivo = await new Promise<File | null>((resolver) => {
    const campo = document.createElement('input');
    campo.type = 'file';
    campo.onchange = () => resolver(campo.files?.[0] ?? null);
    campo.oncancel = () => resolver(null);
    campo.click();
  });
  if (!archivo) return null;
  const abierta = await abrirPaquete({
    tamano: archivo.size,
    leer: async (desde, largo) =>
      new Uint8Array(await archivo.slice(desde, desde + largo).arrayBuffer()),
  });
  return { ...abierta, cerrar: () => {} };
}

export async function restaurarFoto() {}
