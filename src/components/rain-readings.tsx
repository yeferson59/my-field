import { useRouter } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { AppText, Button, Ledger, LedgerRow } from '@/components/ui'
import type { RainReading } from '@/db/repository'
import { formatNumber, NBSP, shortDate } from '@/lib/format'

const COLLAPSED_COUNT = 4

/** The latest readings of the plot. Tapping one opens it for editing. */
export function RainReadings({ plotId, readings }: { plotId: string, readings: RainReading[] }) {
  const router = useRouter()
  const [all, setShowAll] = useState(false)
  const visible = all ? readings : readings.slice(0, COLLAPSED_COUNT)
  return (
    <View style={{ gap: 12 }}>
      {readings.length === 0 ? (
        <AppText>Anota lo que marque tu pluviómetro y compáralo con lo normal de cada mes.</AppText>
      ) : (
        <View>
          {visible.map((reading, i) => (
            <LedgerRow
              key={reading.id}
              first={i === 0}
              onPress={() => router.push({ pathname: '/rain', params: { id: reading.id } })}>
              <Ledger
                name={shortDate(reading.date)}
                value={`${formatNumber(reading.mm)}${NBSP}mm`}
              />
            </LedgerRow>
          ))}
        </View>
      )}
      <Button
        type="secondary"
        title="Anotar lluvia"
        onPress={() => router.push({ pathname: '/rain', params: { plotId } })}
      />
      {readings.length > COLLAPSED_COUNT ? (
        <Button
          type="secondary"
          title={all ? 'Ver menos' : `Ver las ${readings.length} medidas`}
          onPress={() => setShowAll(!all)}
        />
      ) : null}
    </View>
  )
}
