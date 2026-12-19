import { randomUUID } from 'expo-crypto'
import { Image } from 'expo-image'
import * as ImagePicker from 'expo-image-picker'
import { Pressable, StyleSheet, View } from 'react-native'

import { Glyph } from '@/components/icon'
import { Button, Label } from '@/components/ui'
import { showAlert } from '@/lib/dialogs'
import { useTheme } from '@/lib/theme'

/** `file` is `null` until the photo is saved with the activity. */
export type FormPhoto = {
  id: string
  uri: string
  width: number
  height: number
  file: string | null
}

export function PhotosField({
  photos,
  onChange,
}: {
  photos: FormPhoto[]
  onChange: (photos: FormPhoto[]) => void
}) {
  const theme = useTheme()

  const addPhotos = async (source: 'camera' | 'gallery') => {
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync()
        if (!permission.granted) {
          showAlert('Sin permiso de cámara', 'Actívalo en los ajustes del teléfono.')
          return
        }
      }
      const r =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              allowsMultipleSelection: true,
            })
      if (r.canceled) return
      onChange([
        ...photos,
        ...r.assets.map((a) => ({
          id: randomUUID(),
          uri: a.uri,
          width: a.width,
          height: a.height,
          file: null,
        })),
      ])
    } catch (error) {
      showAlert(
        'No se pudo agregar la foto',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  return (
    <Label text="Fotos">
      {photos.length > 0 ? (
        <View style={styles.row}>
          {photos.map((photo, i) => (
            <View key={photo.id}>
              <Image
                source={{ uri: photo.uri }}
                style={styles.photo}
                contentFit="cover"
                accessibilityLabel={`Foto ${i + 1}`}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Quitar foto ${i + 1}`}
                hitSlop={8}
                onPress={() => onChange(photos.filter((x) => x.id !== photo.id))}
                style={[styles.remove, { backgroundColor: theme.danger }]}>
                <Glyph name="remove" color={theme.background} size={18} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.row}>
        <Button
          flex={1}
          type="secondary"
          title="Tomar foto"
          onPress={() => void addPhotos('camera')}
        />
        <Button
          flex={1}
          type="secondary"
          title="Galería"
          onPress={() => void addPhotos('gallery')}
        />
      </View>
    </Label>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  photo: { width: 100, height: 100, borderRadius: 12 },
  remove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
