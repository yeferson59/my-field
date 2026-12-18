import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Texto } from '@/components/ui';
import type { Temperatura } from '@/lib/clima';
import { enLista, FIJO, MESES_LARGOS, numero } from '@/lib/formato';
import { resumirLluvia, type Lluvia } from '@/lib/lluvia';
import { letra, useTema } from '@/lib/tema';

export function TemperaturaLote({ clima }: { clima: Temperatura }) {
  return (
    <View style={{ gap: 4 }}>
      <Texto v="subtitulo" accessibilityRole="text">
        Unos {clima.media} °C en promedio
      </Texto>
      {clima.maxima !== null && clima.minima !== null ? (
        <Texto>
          De día sube a unos {clima.maxima} °C y de noche baja a unos {clima.minima} °C.
        </Texto>
      ) : null}
      <Texto v="suave">
        Calculado con la altura, según un estudio de Cenicafé. En tu lote puede cambiar algo.
      </Texto>
    </View>
  );
}

const ALTO_BARRAS = 120;
const mayuscula = (texto: string) => texto[0].toUpperCase() + texto.slice(1);

/** Una barra por mes. Al tocar una se lee su valor; empieza en el mes actual. */
export function LluviaLote({ lluvia: { meses, estaciones } }: { lluvia: Lluvia }) {
  const tema = useTema();
  const [elegido, setElegido] = useState(() => new Date().getMonth());
  const mayor = Math.max(...meses, 1);
  const { total, lluviosos, secos } = resumirLluvia(meses);
  const nombres = (lista: number[]) => enLista(lista.map((mes) => MESES_LARGOS[mes]));
  return (
    <View style={{ gap: 14 }}>
      <View accessibilityLiveRegion="polite">
        <Texto v="subtitulo" accessibilityRole="text">
          {mayuscula(MESES_LARGOS[elegido])}: {numero(meses[elegido])}
          {FIJO}mm
        </Texto>
        <Texto>
          {lluviosos.includes(elegido)
            ? 'Es de los meses más lluviosos.'
            : secos.includes(elegido)
              ? 'Es de los meses más secos.'
              : 'No es de los más secos ni de los más lluviosos.'}
        </Texto>
      </View>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row' }}>
        {meses.map((mm, mes) => {
          const activo = mes === elegido;
          return (
            <Pressable
              key={mes}
              accessibilityRole="radio"
              accessibilityLabel={`${mayuscula(MESES_LARGOS[mes])}, ${numero(mm)} milímetros`}
              accessibilityState={{ checked: activo }}
              aria-checked={activo}
              onPress={() => setElegido(mes)}
              style={estilos.mes}>
              {activo || mm === mayor ? (
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={1.15}
                  style={[estilos.valor, { color: tema.tinta }]}>
                  {numero(mm)}
                </Text>
              ) : null}
              <View
                style={[
                  estilos.barra,
                  {
                    height: Math.max(2, (mm / mayor) * ALTO_BARRAS),
                    backgroundColor: activo ? tema.lluviaElegida : tema.lluvia,
                  },
                ]}
              />
              <View style={[estilos.pie, { borderTopColor: tema.suave }]}>
                <Text
                  maxFontSizeMultiplier={1.3}
                  style={[
                    estilos.inicial,
                    activo
                      ? { color: tema.tinta, fontFamily: letra.fuerte }
                      : { color: tema.suave, fontFamily: letra.texto },
                  ]}>
                  {MESES_LARGOS[mes][0].toUpperCase()}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Texto>
        Llueve más en {nombres(lluviosos)}, y menos en {nombres(secos)}. En todo el año caen unos{' '}
        {numero(Math.round(total / 10) * 10)}
        {FIJO}mm: cada milímetro es un litro de agua por metro cuadrado.
      </Texto>
      <Texto v="suave">
        Promedio de 1991 a 2020 en las estaciones del IDEAM más cercanas:{' '}
        {enLista(estaciones.map((e) => `${e.nombre} (${Math.max(1, Math.round(e.km))}${FIJO}km)`))}. En
        tu lote puede llover distinto, sobre todo en la montaña.
      </Texto>
    </View>
  );
}

const estilos = StyleSheet.create({
  // Toda la columna se puede tocar, también encima de una barra corta.
  mes: { flex: 1, height: ALTO_BARRAS + 52, alignItems: 'center', justifyContent: 'flex-end' },
  valor: { fontFamily: letra.fuerte, fontSize: 13.5, lineHeight: 18 },
  barra: { width: '68%', maxWidth: 24, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  pie: { alignSelf: 'stretch', borderTopWidth: 1, paddingTop: 5, height: 30, alignItems: 'center' },
  inicial: { fontSize: 15.5, lineHeight: 20 },
});
