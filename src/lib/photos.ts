import { Directory, File, Paths } from 'expo-file-system'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'

const MAX_SIDE = 1600

// Renaming this folder would lose the photos already on the phone.
const folder = () => new Directory(Paths.document, 'fotos')

/**
 * Shrinks the photo and moves it from the cache, which the system may empty, to the app documents.
 * Returns only the name: on iPhone the full path changes when the app is updated.
 */
export async function savePhoto(
  id: string,
  photo: { uri: string, width: number, height: number }
): Promise<string> {
  const context = ImageManipulator.manipulate(photo.uri)
  if (Math.max(photo.width, photo.height) > MAX_SIDE) {
    context.resize(photo.width >= photo.height ? { width: MAX_SIDE } : { height: MAX_SIDE })
  }
  const image = await context.renderAsync()
  const { uri } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 })

  folder().create({ intermediates: true, idempotent: true })
  const file = `${id}.jpg`
  const target = photoFile(file)
  if (target.exists) target.delete() // left over from a failed save
  await new File(uri).copy(target)
  return file
}

export const photoFile = (file: string): File => new File(folder(), file)

export const photoUri = (file: string): string => photoFile(file).uri
