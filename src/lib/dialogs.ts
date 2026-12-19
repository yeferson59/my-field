import { Alert, Platform } from 'react-native'

export function showAlert(title: string, message?: string): void {
  // Alert does not exist on web, which is only used to preview the app during development.
  if (Platform.OS === 'web') window.alert([title, message].filter(Boolean).join('\n'))
  else Alert.alert(title, message)
}

export function askConfirmation(title: string, message: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n${message}`))
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        { text: action, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    )
  })
}
