import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Pressable, StyleSheet, View } from 'react-native';

import { Simbolo } from '@/components/icono';
import { Boton, Etiqueta } from '@/components/ui';
import { avisar } from '@/lib/avisos';
import { useTema } from '@/lib/tema';

/** `archivo` es `null` mientras la foto no se ha guardado con la actividad. */
export type FotoForm = {
  id: string;
  uri: string;
  ancho: number;
  alto: number;
  archivo: string | null;
};

export function CampoFotos({
  fotos,
  onCambio,
}: {
  fotos: FotoForm[];
  onCambio: (fotos: FotoForm[]) => void;
}) {
  const tema = useTema();

  const agregar = async (origen: 'camara' | 'galeria') => {
    try {
      if (origen === 'camara') {
        const permiso = await ImagePicker.requestCameraPermissionsAsync();
        if (!permiso.granted) {
          avisar('Sin permiso de cámara', 'Actívalo en los ajustes del teléfono.');
          return;
        }
      }
      const r =
        origen === 'camara'
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              allowsMultipleSelection: true,
            });
      if (r.canceled) return;
      onCambio([
        ...fotos,
        ...r.assets.map((a) => ({
          id: randomUUID(),
          uri: a.uri,
          ancho: a.width,
          alto: a.height,
          archivo: null,
        })),
      ]);
    } catch (error) {
      avisar('No se pudo agregar la foto', error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <Etiqueta texto="Fotos">
      {fotos.length > 0 ? (
        <View style={estilos.fila}>
          {fotos.map((f, i) => (
            <View key={f.id}>
              <Image
                source={{ uri: f.uri }}
                style={estilos.foto}
                contentFit="cover"
                accessibilityLabel={`Foto ${i + 1}`}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Quitar foto ${i + 1}`}
                hitSlop={8}
                onPress={() => onCambio(fotos.filter((x) => x.id !== f.id))}
                style={[estilos.quitar, { backgroundColor: tema.peligro }]}>
                <Simbolo nombre="quitar" color={tema.fondo} tamano={18} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View style={estilos.fila}>
        <Boton flex={1} tipo="secundario" titulo="Tomar foto" onPress={() => void agregar('camara')} />
        <Boton flex={1} tipo="secundario" titulo="Galería" onPress={() => void agregar('galeria')} />
      </View>
    </Etiqueta>
  );
}

const estilos = StyleSheet.create({
  fila: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  foto: { width: 100, height: 100, borderRadius: 12 },
  quitar: {
    position: 'absolute', top: -6, right: -6, width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
});
