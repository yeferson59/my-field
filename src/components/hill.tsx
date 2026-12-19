import { Platform, StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

const HILL_HEIGHT = 28
const HILLS = [
  'M0 28V15C70 3 150 1 220 9S340 23 390 11V28Z',
  'M0 28V7C60 17 130 25 210 15S330 1 390 9V28Z',
  'M0 28V19C90 23 140 5 220 5S330 19 390 17V28Z',
]

/** Curved edge that overlaps whatever is above it, like one hillside in front of another. */
export function Hill({ color, shape = 0 }: { color: string, shape?: number }) {
  return (
    <View style={styles.hill} pointerEvents="none">
      <Svg
        width="100%"
        height={HILL_HEIGHT}
        viewBox={`0 0 390 ${HILL_HEIGHT}`}
        preserveAspectRatio="none">
        <Path d={HILLS[shape % HILLS.length]} fill={color} />
      </Svg>
    </View>
  )
}

/** When the end of the list bounces, ground still shows instead of sky. */
export function Backdrop({ color }: { color: string }) {
  // The browser would count it as part of the list and let the person scroll into a void.
  if (Platform.OS === 'web') return null
  return <View pointerEvents="none" style={[styles.background, { backgroundColor: color }]} />
}

const styles = StyleSheet.create({
  // One extra point so no line shows between the two colors.
  hill: { position: 'absolute', left: 0, right: 0, top: 1 - HILL_HEIGHT, height: HILL_HEIGHT },
  background: { position: 'absolute', left: 0, right: 0, top: '100%', height: 900, marginTop: -1 },
})
