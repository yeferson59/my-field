import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const LADO_MAXIMO = 1600;

const carpeta = () => new Directory(Paths.document, 'fotos');

/**
 * Reduce la foto y la pasa de la caché (que el sistema puede vaciar) a los documentos de la app.
 * Devuelve solo el nombre: en iPhone la ruta completa cambia al actualizar la app.
 */
export async function guardarFoto(
  id: string,
  foto: { uri: string; ancho: number; alto: number }
): Promise<string> {
  const contexto = ImageManipulator.manipulate(foto.uri);
  if (Math.max(foto.ancho, foto.alto) > LADO_MAXIMO) {
    contexto.resize(foto.ancho >= foto.alto ? { width: LADO_MAXIMO } : { height: LADO_MAXIMO });
  }
  const imagen = await contexto.renderAsync();
  const { uri } = await imagen.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });

  carpeta().create({ intermediates: true, idempotent: true });
  const archivo = `${id}.jpg`;
  const destino = archivoFoto(archivo);
  if (destino.exists) destino.delete(); // quedó de un intento de guardado que falló
  await new File(uri).copy(destino);
  return archivo;
}

export const archivoFoto = (archivo: string): File => new File(carpeta(), archivo);

export const uriFoto = (archivo: string): string => archivoFoto(archivo).uri;
