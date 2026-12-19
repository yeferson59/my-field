import { Stack, useLocalSearchParams } from 'expo-router'
import type { SQLiteDatabase } from 'expo-sqlite'
import { useCallback } from 'react'

import { Budget } from '@/components/budget'
import { AppText, Sheet } from '@/components/ui'
import { getPlanting, listActivities, listBudget } from '@/db/repository'
import { useQuery } from '@/hooks/use-query'

/** The budget of something already planted. A plan shows it on its own screen. */
export default function BudgetScreen() {
  const { plantingId } = useLocalSearchParams<{ plantingId: string }>()
  const load = useCallback(
    async (db: SQLiteDatabase) => ({
      planting: await getPlanting(db, plantingId),
      items: await listBudget(db, plantingId),
      activities: await listActivities(db, { plantingId }),
    }),
    [plantingId]
  )
  const { data, reload } = useQuery(load)
  return (
    <>
      <Stack.Screen options={{ title: 'Presupuesto' }} />
      {!data ? null : (
        <Sheet>
          {data.planting ? (
            <>
              <AppText v="subtitle">
                {data.planting.crop} en {data.planting.plot_name}
              </AppText>
              <Budget
                planting={data.planting}
                items={data.items}
                activities={data.activities}
                onChange={reload}
              />
            </>
          ) : (
            <AppText>Esta siembra ya no existe.</AppText>
          )}
        </Sheet>
      )}
    </>
  )
}
