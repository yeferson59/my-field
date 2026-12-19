import * as Location from 'expo-location'

import { toReading, type Reading } from '@/lib/land'

const TIMEOUT_MS = 20_000

/** The GPS needs no internet, but without cell signal the first fix may take a while. */
export async function currentLocation(): Promise<Reading | 'no-permission' | 'no-signal'> {
  const { granted } = await Location.requestForegroundPermissionsAsync()
  if (!granted) return 'no-permission'

  const current = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(
    () => null
  )
  const limit = new Promise<null>((r) => setTimeout(() => r(null), TIMEOUT_MS))
  const position =
    (await Promise.race([current, limit])) ??
    // An old fix could be from another plot: only use it if it is less than a minute old.
    (await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 100 }).catch(
      () => null
    ))
  if (!position) return 'no-signal'
  return toReading(position)
}
