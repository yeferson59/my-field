import { useRouter } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';
import { View } from 'react-native';

import { MuestraCultivo } from '@/components/icono';
import { PlanoLote } from '@/components/plano-lote';
import { Boton, Pantalla, Renglon, Texto } from '@/components/ui';
import { listarLotes, listarSiembras } from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { temperaturaPorAltura } from '@/lib/clima';
import { FIJO, numero } from '@/lib/formato';
import { leerContorno } from '@/lib/terreno';
import { useTema } from '@/lib/tema';

const cargar = async (db: SQLiteDatabase) => ({
  lotes: await listarLotes(db),
  activas: (await listarSiembras(db)).filter((s) => !s.fecha_fin),
});

export default function Lotes() {
  const router = useRouter();
  const tema = useTema();
  const { datos } = useConsulta(cargar);
  return (
    <Pantalla titulo="Lotes">
      <Boton titulo="Nuevo lote" onPress={() => router.push('/lote-form')} />
      {datos?.lotes.length === 0 ? <Texto>Todavía no has creado lotes.</Texto> : null}
      <View>
        {datos?.lotes.map((l, i) => {
          const suyas = datos.activas.filter((s) => s.lote_id === l.id);
          const contorno = leerContorno(l.contorno);
          const clima = temperaturaPorAltura(l.altura, l.region);
          return (
            <Renglon
              key={l.id}
              primero={i === 0}
              onPress={() => router.push({ pathname: '/lote/[id]', params: { id: l.id } })}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                {contorno ? (
                  <PlanoLote
                    contorno={contorno}
                    relleno={suyas[0] ? tema.parcela(suyas[0].cultivo) : tema.relleno}
                    tamano={72}
                  />
                ) : null}
                <View style={{ flex: 1, gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
                    <Texto v="subtitulo" accessibilityRole="text" style={{ flex: 1 }}>
                      {l.nombre}
                    </Texto>
                    {l.area != null ? (
                      <Texto v="fuerte">
                        {numero(l.area)} {l.unidad_area}
                      </Texto>
                    ) : null}
                  </View>
                  {l.altura !== null ? (
                    <Texto v="suave">
                      {numero(Math.round(l.altura))}
                      {FIJO}m de altura{clima ? `, unos ${clima.media}${FIJO}°C` : ''}
                    </Texto>
                  ) : null}
                  {suyas.length === 0 ? (
                    <Texto v="suave">Sin nada sembrado</Texto>
                  ) : (
                    <View
                      style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 8 }}>
                      {suyas.map((s) => (
                        <View
                          key={s.id}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <MuestraCultivo cultivo={s.cultivo} tamano={36} />
                          <Texto>{s.cultivo}</Texto>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            </Renglon>
          );
        })}
      </View>
    </Pantalla>
  );
}
