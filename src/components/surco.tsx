import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

import { Texto } from '@/components/ui';
import type { SiembraResumen, TareaResumen } from '@/db/repositorio';
import { aFechaISO, diasEntre, fechaSola } from '@/lib/formato';
import { diasSiembra, faltaCosecha } from '@/lib/siembra';
import { ALTO, ANCHO, calcularSurco } from '@/lib/surco';
import { useTema } from '@/lib/tema';

function hojas(x: number, alto: number): string {
  const base = ALTO - 6;
  const pares = alto < 18 ? 1 : alto < 32 ? 2 : 3;
  let d = '';
  for (let p = 1; p <= pares; p++) {
    const y = base - (alto * p) / pares;
    const largo = 4 + alto * 0.17 * (1 - (p - 1) * 0.18);
    const sube = largo * 0.75;
    for (const lado of [-1, 1]) {
      const dx = lado * largo;
      d += `M${x} ${y + 2}q${dx * 0.15} ${-sube} ${dx} ${-sube * 0.8}q${-dx * 0.1} ${sube * 0.95} ${-dx} ${sube * 0.8}Z`;
    }
  }
  return d;
}

/** El calendario de la siembra dibujado como un surco. */
export function Surco({
  siembra: s,
  tareas,
}: {
  siembra: SiembraResumen;
  tareas: TareaResumen[];
}) {
  const tema = useTema();
  const hoy = aFechaISO(new Date());
  const dias = diasSiembra(s, hoy);
  const { matas, semillas, banderas } = calcularSurco({
    dias,
    total: s.fecha_fin ? dias : s.dias_cosecha,
    tareas: tareas.map((t) => diasEntre(s.fecha_siembra, t.fecha)),
  });

  // Las matas brotan una vez, al abrir la pantalla.
  const quieto = useReducedMotion();
  const brote = useSharedValue(quieto ? 1 : 0);
  useEffect(() => {
    brote.set(withDelay(120, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) })));
  }, [brote]);
  const crecer = useAnimatedStyle(() => ({ transform: [{ scaleY: brote.get() }] }));

  const falta = faltaCosecha(s, hoy);
  const suelo = ALTO - 5;
  return (
    <View>
      <View style={estilos.dibujo} aria-hidden accessible={false}>
        <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${ANCHO} ${ALTO}`}>
          {banderas.map((x) => (
            <Path
              key={x}
              d={`M${x} ${suelo}V${ALTO - 40}l12 5.500l-12 5.500`}
              fill={tema.tinta}
              stroke={tema.tinta}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          ))}
        </Svg>
        <Animated.View style={[StyleSheet.absoluteFill, estilos.matas, crecer]}>
          <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${ANCHO} ${ALTO}`}>
            {matas.map(({ x, alto }) => (
              <Path
                key={x}
                d={`M${x} ${suelo}V${suelo - alto}`}
                stroke={tema.hoja}
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            ))}
            <Path d={matas.map((m) => hojas(m.x, m.alto)).join('')} fill={tema.hoja} />
          </Svg>
        </Animated.View>
        <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${ANCHO} ${ALTO}`}>
          {[...matas.map((m) => m.x), ...semillas].map((x) => (
            <Ellipse key={x} cx={x} cy={ALTO} rx={11.5} ry={7} fill={tema.tierra} />
          ))}
          {semillas.map((x) => (
            <Circle key={x} cx={x} cy={ALTO - 2.5} r={2} fill={tema.semilla} />
          ))}
        </Svg>
      </View>
      <View style={[estilos.suelo, { backgroundColor: tema.tierra }]}>
        <Texto v="pie" style={{ color: tema.sobreTierra }}>
          {s.fecha_fin
            ? `Del ${fechaSola(s.fecha_siembra)} al ${fechaSola(s.fecha_fin)}`
            : `Día ${dias}`}
        </Texto>
        {falta ? (
          <Texto v="pie" style={{ color: tema.sobreTierra }}>
            {falta}
          </Texto>
        ) : null}
      </View>
    </View>
  );
}

/** Tierra recién arada, para cuando todavía no hay nada sembrado. */
export function TierraLista() {
  const tema = useTema();
  const puntos = Array.from({ length: 16 }, (_, i) => 22 + (i * (ANCHO - 44)) / 15);
  return (
    <View style={{ width: '100%', aspectRatio: ANCHO / 14, marginTop: -8 }} aria-hidden accessible={false}>
      <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${ANCHO} 14`}>
        {puntos.map((x) => (
          <Ellipse key={x} cx={x} cy={9} rx={11.5} ry={7} fill={tema.tierra} />
        ))}
      </Svg>
    </View>
  );
}

const estilos = StyleSheet.create({
  // El dibujo deja aire arriba; así la mata más alta queda cerca del nombre.
  dibujo: { width: '100%', aspectRatio: ANCHO / ALTO, marginTop: -10 },
  matas: { transformOrigin: 'bottom' },
  suelo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 16,
    paddingHorizontal: 20,
    paddingTop: 8,
    marginTop: -1,
  },
});
