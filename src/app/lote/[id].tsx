import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { LluviaLote, TemperaturaLote } from '@/components/clima-lote';
import { MuestraCultivo } from '@/components/icono';
import { LluviasMedidas } from '@/components/lluvias-medidas';
import { PlanoLote } from '@/components/plano-lote';
import { PronosticoLote } from '@/components/pronostico-lote';
import { Boton, Etiqueta, Hoja, Renglon, Seccion, Texto } from '@/components/ui';
import {
  eliminarLote,
  leerPronostico,
  listarLluvias,
  listarSiembras,
  obtenerLote,
  type Lote,
} from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { evaluarCultivo, FUENTES_APTITUD, type Aptitud } from '@/lib/aptitud';
import { avisar, confirmar } from '@/lib/avisos';
import { temperaturaPorAltura } from '@/lib/clima';
import { aFechaISO, FIJO, numero } from '@/lib/formato';
import { lluviaEn, medidaPorMes } from '@/lib/lluvia';
import { PLANTILLAS } from '@/lib/plantillas';
import { zonaDe } from '@/lib/pronostico';
import { edadSiembra, faltaCosecha } from '@/lib/siembra';
import { leerContorno } from '@/lib/terreno';
import { useTema } from '@/lib/tema';

export default function DetalleLote() {
  const router = useRouter();
  const tema = useTema();
  const db = useSQLiteContext();
  const { id } = useLocalSearchParams<{ id: string }>();
  const cargar = useCallback(
    async (base: SQLiteDatabase) => {
      const lote = await obtenerLote(base, id);
      const punto = lote?.lat != null && lote.lon != null ? { lat: lote.lat, lon: lote.lon } : null;
      return {
        lote,
        punto,
        siembras: (await listarSiembras(base)).filter((s) => s.lote_id === id && !s.fecha_fin),
        lluvia: punto && lluviaEn(punto.lat, punto.lon),
        medidas: await listarLluvias(base, { loteId: id }),
        pronostico: punto && (await leerPronostico(base, zonaDe(punto.lat, punto.lon))),
      };
    },
    [id]
  );
  const { datos, recargar } = useConsulta(cargar);

  if (!datos) return <Hoja>{null}</Hoja>;
  const { lote: l, punto, siembras, lluvia, medidas, pronostico } = datos;
  if (!l) {
    return (
      <Hoja>
        <Texto>Este lote ya no existe.</Texto>
      </Hoja>
    );
  }

  const clima = temperaturaPorAltura(l.altura, l.region);
  const hoy = aFechaISO(new Date());
  const editar = (medir = false) =>
    router.push({ pathname: '/lote-form', params: medir ? { id, medir: '1' } : { id } });

  const eliminar = async () => {
    if (!(await confirmar('¿Eliminar este lote?', 'No podrás deshacerlo.', 'Eliminar'))) return;
    try {
      if (await eliminarLote(db, id)) router.back();
      else avisar('Este lote tiene siembras', 'Elimina primero sus siembras para poder borrarlo.');
    } catch (error) {
      avisar('No se pudo eliminar', error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <>
      <Stack.Screen options={{ headerTitle: '', headerStyle: { backgroundColor: tema.cielo } }} />
      <Hoja
        color={tema.cielo}
        portada={<Portada lote={l} relleno={siembras[0] && tema.parcela(siembras[0].cultivo)} />}>
        <View style={{ gap: 12 }}>
          <Boton
            titulo="Sembrar aquí"
            onPress={() => router.push({ pathname: '/siembra-form', params: { loteId: id } })}
          />
          <Boton tipo="secundario" titulo="Editar lote" onPress={() => editar()} />
        </View>
        {siembras.length > 0 ? (
          <Seccion titulo="Sembrado ahora">
            <View>
              {siembras.map((s, i) => (
                <Renglon
                  key={s.id}
                  primero={i === 0}
                  onPress={() => router.push({ pathname: '/siembra/[id]', params: { id: s.id } })}>
                  <View style={estilos.renglon}>
                    <MuestraCultivo cultivo={s.cultivo} tamano={48} />
                    <View style={{ flex: 1 }}>
                      <Texto v="fuerte">{[s.cultivo, s.variedad].filter(Boolean).join(' ')}</Texto>
                      <Texto v="suave">
                        {[edadSiembra(s, hoy), faltaCosecha(s, hoy)].filter(Boolean).join('. ')}
                      </Texto>
                    </View>
                  </View>
                </Renglon>
              ))}
            </View>
          </Seccion>
        ) : null}
        {punto ? (
          <Seccion titulo="Lluvia de los próximos días">
            <PronosticoLote punto={punto} pronostico={pronostico} onCambio={recargar} />
          </Seccion>
        ) : null}
        {l.altura === null || l.lat === null ? (
          <Seccion titulo="El clima de este lote">
            <Texto>
              Mídelo parado en él y sabrás qué temperatura hace, cuánto llueve cada mes y qué
              cultivos se dan bien. No necesita internet.
            </Texto>
            <Boton tipo="secundario" titulo="Medir con el GPS" onPress={() => editar(true)} />
          </Seccion>
        ) : null}
        {clima ? (
          <Seccion titulo="Temperatura">
            <TemperaturaLote clima={clima} />
          </Seccion>
        ) : l.altura !== null && l.region === null ? (
          <Seccion titulo="Temperatura">
            <Texto>Elige la región en “Editar lote” para calcularla.</Texto>
          </Seccion>
        ) : null}
        {clima ? <Cultivos media={clima.media} /> : null}
        {lluvia ? (
          <Seccion titulo="Lluvia de cada mes">
            <LluviaLote lluvia={lluvia} medida={medidaPorMes(medidas, hoy)} />
          </Seccion>
        ) : l.lat !== null ? (
          <Seccion titulo="Lluvia de cada mes">
            <Texto>No hay estaciones del IDEAM cerca de este lote para saber cuánto llueve.</Texto>
          </Seccion>
        ) : null}
        <Seccion titulo="Lluvia que has medido">
          <LluviasMedidas loteId={id} medidas={medidas} />
        </Seccion>
        {l.notas ? (
          <Seccion titulo="Notas">
            <Texto>{l.notas}</Texto>
          </Seccion>
        ) : null}
        <Boton tipo="peligro" titulo="Eliminar lote" onPress={() => void eliminar()} />
      </Hoja>
    </>
  );
}

/** El nombre a la izquierda y el plano a la derecha, sobre el cielo. */
function Portada({ lote: l, relleno }: { lote: Lote; relleno?: string }) {
  const tema = useTema();
  const contorno = leerContorno(l.contorno);
  return (
    <View style={estilos.portada}>
      <View style={{ flex: 1, gap: 4 }}>
        <Texto v="gigante">{l.nombre}</Texto>
        {l.area !== null ? (
          <Texto v="fuerte">
            {numero(l.area)}
            {FIJO}
            {l.unidad_area}
          </Texto>
        ) : null}
        {l.altura !== null ? (
          <Texto>
            A {numero(Math.round(l.altura))}
            {FIJO}m de altura
          </Texto>
        ) : null}
      </View>
      {contorno ? (
        <PlanoLote contorno={contorno} relleno={relleno ?? tema.fondo} tamano={132} />
      ) : null}
    </View>
  );
}

const GRUPOS: { id: Aptitud; nombre: string }[] = [
  { id: 'bien', nombre: 'Se dan bien' },
  { id: 'puede', nombre: 'Se pueden dar' },
  { id: 'no', nombre: 'No convienen' },
];

/** Los cultivos de las plantillas, según la temperatura del lote. */
function Cultivos({ media }: { media: number }) {
  const evaluados = PLANTILLAS.flatMap(({ nombre }) => {
    const e = evaluarCultivo(nombre, media);
    return e ? [{ nombre, ...e }] : [];
  });
  return (
    <Seccion titulo="Qué sembrar aquí">
      {GRUPOS.map((g) => {
        const suyos = evaluados.filter((e) => e.aptitud === g.id);
        if (suyos.length === 0) return null;
        return (
          <Etiqueta key={g.id} texto={g.nombre}>
            {suyos.map((c) => (
              <View key={c.nombre} style={estilos.renglon}>
                <MuestraCultivo cultivo={c.nombre} tamano={44} />
                <View style={{ flex: 1 }}>
                  <Texto>{c.nombre}</Texto>
                  <Texto v="suave">
                    Prefiere {c.prefiere}.{c.nota ? ` ${c.nota}` : ''}
                  </Texto>
                </View>
              </View>
            ))}
          </Etiqueta>
        );
      })}
      <Texto v="suave">
        Solo compara la temperatura, con datos de {FUENTES_APTITUD}. También cuentan el agua, el
        suelo y la variedad.
      </Texto>
    </Seccion>
  );
}

const estilos = StyleSheet.create({
  portada: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 44,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  renglon: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});
