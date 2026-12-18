import { Alert, Platform } from 'react-native';

export function avisar(titulo: string, mensaje?: string): void {
  // Alert no existe en web; ahí solo se usa la app para verla durante el desarrollo.
  if (Platform.OS === 'web') window.alert([titulo, mensaje].filter(Boolean).join('\n'));
  else Alert.alert(titulo, mensaje);
}

export function confirmar(titulo: string, mensaje: string, accion: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${titulo}\n${mensaje}`));
  return new Promise((resolver) => {
    Alert.alert(
      titulo,
      mensaje,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolver(false) },
        { text: accion, style: 'destructive', onPress: () => resolver(true) },
      ],
      { cancelable: true, onDismiss: () => resolver(false) }
    );
  });
}
