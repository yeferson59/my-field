import * as Location from 'expo-location'
import { useEffect, useRef, useState } from 'react'

import { average, toReading, type Reading } from '@/lib/land'

export type GpsStatus = 'searching' | 'active' | 'no-permission' | 'approximate' | 'off'

/** Time standing still at each corner. */
const SAMPLE_MS = 8000

/** Follows the GPS while the screen is open. Works offline. */
export function useGps() {
  const [status, setStatus] = useState<GpsStatus>('searching')
  const [current, setCurrent] = useState<Reading | null>(null)
  const [attempt, setAttempt] = useState(0)
  const listeners = useRef(new Set<(reading: Reading) => void>())

  useEffect(() => {
    let alive = true
    let subscription: Location.LocationSubscription | undefined
    const moveTo = (next: GpsStatus) => {
      if (alive) setStatus(next)
    }
    void (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync()
        if (!permission.granted) return moveTo('no-permission')
        if (permission.ios?.accuracy === 'reduced' || permission.android?.accuracy === 'coarse') {
          return moveTo('approximate')
        }
        const started = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 1000,
            distanceInterval: 0,
          },
          (position) => {
            if (!alive) return
            const reading = toReading(position)
            setCurrent(reading)
            setStatus('active')
            listeners.current.forEach((notify) => notify(reading))
          },
          () => moveTo('off')
        )
        if (alive) subscription = started
        else started.remove()
      } catch {
        moveTo('off')
      }
    })()
    return () => {
      alive = false
      subscription?.remove()
    }
  }, [attempt])

  /** Averages the readings of the next few seconds, or `null` if there were none. */
  const sample = async (): Promise<Reading | null> => {
    const readings: Reading[] = []
    const record = (reading: Reading) => void readings.push(reading)
    listeners.current.add(record)
    // With the phone still there may be no new events, so ask for at least one reading.
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation })
      .then((position) => record(toReading(position)))
      .catch(() => undefined)
    await new Promise((resolve) => setTimeout(resolve, SAMPLE_MS))
    listeners.current.delete(record)
    return average(readings)
  }

  const retry = () => {
    setStatus('searching')
    setAttempt((n) => n + 1)
  }

  return { status, current, sample, retry }
}
