import { View } from 'react-native';
import Svg, { Circle, G, Path, Text as SvgTexto } from 'react-native-svg';

import { aPlano, type Contorno } from '@/lib/terreno';
import { letra, useTema } from '@/lib/tema';

const LADO = 100;
/** Metros mínimos que abarca el dibujo, para que un lote apenas empezado no salga gigante. */
const ABARCA = 12;

/** El lote visto desde arriba, con el norte hacia arriba. */
export function PlanoLote({
  contorno,
  relleno,
  tamano,
  detalle = false,
  aqui,
}: {
  contorno: Contorno;
  relleno: string;
  /** Sin tamaño, ocupa el espacio disponible. */
  tamano?: number;
  /** Numera las esquinas, en el orden en que se marcaron. */
  detalle?: boolean;
  /** Dónde está la persona ahora. */
  aqui?: [number, number];
}) {
  const tema = useTema();
  const plano = aPlano(aqui ? [...contorno, aqui] : contorno);
  const xs = plano.map((p) => p.x);
  const ys = plano.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const margen = detalle ? 12 : 8;
  const escala = (LADO - 2 * margen) / Math.max(x1 - x0, y1 - y0, ABARCA);
  const puntos = plano.map((p) => ({
    x: LADO / 2 + (p.x - (x0 + x1) / 2) * escala,
    y: LADO / 2 - (p.y - (y0 + y1) / 2) * escala,
  }));
  const yo = aqui ? puntos[puntos.length - 1] : null;
  const esquinas = aqui ? puntos.slice(0, -1) : puntos;
  const linea = esquinas.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join('');
  const cerrado = esquinas.length >= 3;
  return (
    <View
      accessible={false}
      aria-hidden
      style={tamano ? { width: tamano, height: tamano } : { flex: 1 }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${LADO} ${LADO}`}>
        {esquinas.length > 1 ? (
          <Path
            d={linea + (cerrado ? 'Z' : '')}
            fill={cerrado ? relleno : 'none'}
            stroke={tema.tinta}
            // En un dibujo pequeño el borde se engrosa para que se siga viendo.
            strokeWidth={detalle || !tamano ? 1.2 : 360 / tamano}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}
        {detalle
          ? esquinas.map((p, i) => (
              <G key={i}>
                <Circle cx={p.x} cy={p.y} r={4.6} fill={tema.tinta} />
                <SvgTexto
                  x={p.x}
                  y={p.y + 1.9}
                  fontSize={5.4}
                  fontFamily={letra.fuerte}
                  textAnchor="middle"
                  fill={tema.fondo}>
                  {i + 1}
                </SvgTexto>
              </G>
            ))
          : null}
        {yo ? (
          <Circle
            cx={yo.x}
            cy={yo.y}
            r={3}
            fill={tema.accion}
            stroke={tema.tinta}
            strokeWidth={1.2}
          />
        ) : null}
      </Svg>
    </View>
  );
}
