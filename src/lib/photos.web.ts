// Only to preview the app in the browser during development: the photo goes inside the database.
export async function savePhoto(_id: string, photo: { uri: string }): Promise<string> {
  const blob = await (await fetch(photo.uri)).blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export const photoUri = (file: string): string => file
