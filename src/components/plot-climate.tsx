import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { AppText } from '@/components/ui'
import type { Temperature } from '@/lib/climate'
import { formatNumber, joinList, LONG_MONTHS, NBSP } from '@/lib/format'
import { compareWithNormal, summarizeRain, type Rain } from '@/lib/rain'
import { fonts, useTheme } from '@/lib/theme'

export function PlotTemperature({ climate }: { climate: Temperature }) {
  return (
    <View style={{ gap: 4 }}>
      <AppText v="subtitle" accessibilityRole="text">
        Unos {climate.mean} °C en promedio
      </AppText>
      {climate.max !== null && climate.min !== null ? (
        <AppText>
          De día sube a unos {climate.max} °C y de noche baja a unos {climate.min} °C.
        </AppText>
      ) : null}
      <AppText v="muted">
        Calculado con la altura, según un estudio de Cenicafé. En tu lote puede cambiar algo.
      </AppText>
    </View>
  )
}

const BARS_HEIGHT = 120
const FOOTER_HEIGHT = 30
const DOT = 14
const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1)

/**
 * One bar per month with the normal rain and a dot with the measured rain. Tapping a month shows its
 * values. Starts on the current month.
 */
export function PlotRain({
  rain: { months, stations },
  measured,
}: {
  rain: Rain
  /** What the person measured each month, or `null`. See `measuredByMonth`. */
  measured: (number | null)[]
}) {
  const theme = useTheme()
  const current = new Date().getMonth()
  const [selected, setSelected] = useState(current)
  const largest = Math.max(...months)
  const ceiling = Math.max(largest, ...measured.map((mm) => mm ?? 0), 1)
  const selectedMm = measured[selected]
  const { total, wettest, driest } = summarizeRain(months)
  const names = (list: number[]) => joinList(list.map((month) => LONG_MONTHS[month]))
  return (
    <View style={{ gap: 14 }}>
      <View accessibilityLiveRegion="polite">
        <AppText v="subtitle" accessibilityRole="text">
          {capitalize(LONG_MONTHS[selected])}: {formatNumber(months[selected])}
          {NBSP}mm
        </AppText>
        <AppText>
          {wettest.includes(selected)
            ? 'Es de los meses más lluviosos.'
            : driest.includes(selected)
              ? 'Es de los meses más secos.'
              : 'No es de los más secos ni de los más lluviosos.'}
        </AppText>
        {selectedMm !== null ? (
          <AppText v="strong">
            Mediste {formatNumber(selectedMm)}
            {NBSP}mm
            {selected === current
              ? ' en lo que va del mes.'
              : `: ${compareWithNormal(selectedMm, months[selected])}.`}
          </AppText>
        ) : null}
      </View>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row' }}>
        {months.map((mm, month) => {
          const active = month === selected
          const ownMm = measured[month]
          return (
            <Pressable
              key={month}
              accessibilityRole="radio"
              accessibilityLabel={`${capitalize(LONG_MONTHS[month])}, ${formatNumber(mm)} milímetros${
                ownMm === null ? '' : `, mediste ${formatNumber(ownMm)}`
              }`}
              accessibilityState={{ checked: active }}
              aria-checked={active}
              onPress={() => setSelected(month)}
              style={styles.month}>
              {ownMm === null && (active || mm === largest) ? (
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={1.15}
                  style={[styles.value, { color: theme.ink }]}>
                  {formatNumber(mm)}
                </Text>
              ) : null}
              <View
                style={[
                  styles.bar,
                  {
                    height: Math.max(2, (mm / ceiling) * BARS_HEIGHT),
                    backgroundColor: active ? theme.rainSelected : theme.rain,
                  },
                ]}
              />
              {ownMm !== null ? (
                <View
                  style={[
                    styles.point,
                    {
                      bottom: FOOTER_HEIGHT + (ownMm / ceiling) * BARS_HEIGHT - DOT / 2,
                      backgroundColor: theme.ink,
                      borderColor: theme.background,
                    },
                  ]}
                />
              ) : null}
              <View style={[styles.footer, { borderTopColor: theme.muted }]}>
                <Text
                  maxFontSizeMultiplier={1.3}
                  style={[
                    styles.initial,
                    active
                      ? { color: theme.ink, fontFamily: fonts.strong }
                      : { color: theme.muted, fontFamily: fonts.text },
                  ]}>
                  {LONG_MONTHS[month][0].toUpperCase()}
                </Text>
              </View>
            </Pressable>
          )
        })}
      </View>
      {measured.some((mm) => mm !== null) ? (
        <View style={{ gap: 4 }}>
          <View style={styles.legend}>
            <View style={[styles.swatch, { backgroundColor: theme.rain }]} />
            <AppText v="muted">Lo normal</AppText>
            <View style={[styles.swatch, styles.round, { backgroundColor: theme.ink }]} />
            <AppText v="muted">Lo que mediste</AppText>
          </View>
          <AppText v="muted">
            Si algún día no anotaste, tu medida queda más baja que la real.
          </AppText>
        </View>
      ) : null}
      <AppText>
        Llueve más en {names(wettest)}, y menos en {names(driest)}. En todo el año caen unos{' '}
        {formatNumber(Math.round(total / 10) * 10)}
        {NBSP}mm: cada milímetro es un litro de agua por metro cuadrado.
      </AppText>
      <AppText v="muted">
        Promedio de 1991 a 2020 en las estaciones del IDEAM más cercanas:{' '}
        {joinList(stations.map((e) => `${e.name} (${Math.max(1, Math.round(e.km))}${NBSP}km)`))}. En
        tu lote puede llover distinto, sobre todo en la montaña.
      </AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  // The whole column can be tapped, even above a short bar.
  month: { flex: 1, height: BARS_HEIGHT + 52, alignItems: 'center', justifyContent: 'flex-end' },
  value: { fontFamily: fonts.strong, fontSize: 13.5, lineHeight: 18 },
  bar: { width: '68%', maxWidth: 24, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  point: {
    position: 'absolute',
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 2,
  },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  round: { borderRadius: 6, marginLeft: 12 },
  footer: {
    alignSelf: 'stretch',
    borderTopWidth: 1,
    paddingTop: 5,
    height: FOOTER_HEIGHT,
    alignItems: 'center',
  },
  initial: { fontSize: 15.5, lineHeight: 20 },
})
