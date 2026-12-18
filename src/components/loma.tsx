import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const ALTO_LOMA = 28;
const LOMAS = [
  'M0 28V15C70 3 150 1 220 9S340 23 390 11V28Z',
  'M0 28V7C60 17 130 25 210 15S330 1 390 9V28Z',
  'M0 28V19C90 23 140 5 220 5S330 19 390 17V28Z',
];

/** Borde curvo que se monta sobre lo que haya arriba, como una ladera delante de otra. */
export function Loma({ color, forma = 0 }: { color: string; forma?: number }) {
  return (
    <View style={estilos.loma} pointerEvents="none">
      <Svg width="100%" height={ALTO_LOMA} viewBox={`0 0 390 ${ALTO_LOMA}`} preserveAspectRatio="none">
        <Path d={LOMAS[forma % LOMAS.length]} fill={color} />
      </Svg>
    </View>
  );
}

/** Al rebotar el final de la lista, sigue viéndose suelo y no cielo. */
export function Fondo({ color }: { color: string }) {
  // El navegador lo contaría como parte de la lista y dejaría bajar hasta un vacío.
  if (Platform.OS === 'web') return null;
  return <View pointerEvents="none" style={[estilos.fondo, { backgroundColor: color }]} />;
}

const estilos = StyleSheet.create({
  // Un punto de más para que no quede una línea entre los dos colores.
  loma: { position: 'absolute', left: 0, right: 0, top: 1 - ALTO_LOMA, height: ALTO_LOMA },
  fondo: { position: 'absolute', left: 0, right: 0, top: '100%', height: 900, marginTop: -1 },
});
