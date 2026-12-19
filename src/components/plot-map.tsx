import { View } from 'react-native'
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg'

import { toPlane, type Outline } from '@/lib/land'
import { fonts, useTheme } from '@/lib/theme'

const SIDE = 100
/** Minimum meters the drawing spans, so a plot that was just started does not look huge. */
const MIN_SPAN = 12

/** The plot seen from above, north up. */
export function PlotMap({
  outline,
  fill,
  size,
  detail = false,
  here,
}: {
  outline: Outline
  fill: string
  /** Without a size, it fills the available space. */
  size?: number
  /** Numbers the corners in the order they were marked. */
  detail?: boolean
  /** Where the person is now. */
  here?: [number, number]
}) {
  const theme = useTheme()
  const plane = toPlane(here ? [...outline, here] : outline)
  const xs = plane.map((p) => p.x)
  const ys = plane.map((p) => p.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const margin = detail ? 12 : 8
  const scale = (SIDE - 2 * margin) / Math.max(x1 - x0, y1 - y0, MIN_SPAN)
  const points = plane.map((p) => ({
    x: SIDE / 2 + (p.x - (x0 + x1) / 2) * scale,
    y: SIDE / 2 - (p.y - (y0 + y1) / 2) * scale,
  }))
  const me = here ? points[points.length - 1] : null
  const corners = here ? points.slice(0, -1) : points
  const line = corners.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join('')
  const closed = corners.length >= 3
  return (
    <View accessible={false} aria-hidden style={size ? { width: size, height: size } : { flex: 1 }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${SIDE} ${SIDE}`}>
        {corners.length > 1 ? (
          <Path
            d={line + (closed ? 'Z' : '')}
            fill={closed ? fill : 'none'}
            stroke={theme.ink}
            // On a small drawing the border gets thicker so it stays visible.
            strokeWidth={detail || !size ? 1.2 : 360 / size}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}
        {detail
          ? corners.map((p, i) => (
              <G key={i}>
                <Circle cx={p.x} cy={p.y} r={4.6} fill={theme.ink} />
                <SvgText
                  x={p.x}
                  y={p.y + 1.9}
                  fontSize={5.4}
                  fontFamily={fonts.strong}
                  textAnchor="middle"
                  fill={theme.background}>
                  {i + 1}
                </SvgText>
              </G>
            ))
          : null}
        {me ? (
          <Circle
            cx={me.x}
            cy={me.y}
            r={3}
            fill={theme.action}
            stroke={theme.ink}
            strokeWidth={1.2}
          />
        ) : null}
      </Svg>
    </View>
  )
}
