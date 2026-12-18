import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { IconoActividad } from '@/components/icono';
import { Renglon, Texto } from '@/components/ui';
import type { ActividadResumen, TareaResumen } from '@/db/repositorio';
import { tipoDe } from '@/lib/catalogo';
import { aFechaISO, diasEntre, dinero, fechaCorta, FIJO, numero } from '@/lib/formato';
import { uriFoto } from '@/lib/fotos';
import { useTema } from '@/lib/tema';

export function cuandoToca(t: TareaResumen, hoy: string): string {
  const atraso = diasEntre(t.fecha, hoy);
  return atraso > 0 ? `Atrasada ${atraso} ${atraso === 1 ? 'día' : 'días'}` : fechaCorta(t.fecha, hoy);
}

/** Tocar el texto abre el recordatorio; el círculo vacío lo anota como hecho. */
export function FilaTarea({
  tarea: t,
  conSiembra = false,
  primero = false,
}: {
  tarea: TareaResumen;
  conSiembra?: boolean;
  primero?: boolean;
}) {
  const router = useRouter();
  const tema = useTema();
  const hoy = aFechaISO(new Date());
  return (
    <Renglon primero={primero}>
      <View style={estilos.fila}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/tarea', params: { id: t.id } })}
          style={({ pressed }) => [estilos.fila, { flex: 1 }, pressed && { opacity: 0.55 }]}>
          <IconoActividad tipo={t.tipo} />
          <View style={{ flex: 1 }}>
            <Texto v="fuerte">{t.titulo}</Texto>
            {conSiembra ? (
              <Texto v="suave">
                {t.cultivo} en {t.lote_nombre}
              </Texto>
            ) : null}
            <Texto v="suave" style={t.fecha < hoy && { color: tema.peligro }}>
              {cuandoToca(t, hoy)}
              {t.cada_dias ? `, cada ${t.cada_dias} días` : ''}
            </Texto>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Ya lo hice: ${t.titulo}`}
          hitSlop={8}
          onPress={() => router.push({ pathname: '/actividad', params: { tareaId: t.id } })}
          style={({ pressed }) => [
            estilos.circulo,
            { borderColor: tema.tinta },
            pressed && { backgroundColor: tema.accion },
          ]}
        />
      </View>
    </Renglon>
  );
}

function FilaActividad({
  actividad: a,
  conSiembra,
  primero,
}: {
  actividad: ActividadResumen;
  conSiembra: boolean;
  primero: boolean;
}) {
  const router = useRouter();
  const tipo = tipoDe(a.tipo);
  const medida = a.cantidad != null ? [numero(a.cantidad), a.unidad].filter(Boolean).join(FIJO) : null;
  const queUso = [medida, a.detalle].filter(Boolean).join(tipo.detalle === 'Producto' ? ' de ' : ', ');
  return (
    <Renglon
      primero={primero}
      onPress={() => router.push({ pathname: '/actividad', params: { id: a.id } })}>
      <View style={[estilos.fila, { alignItems: 'flex-start' }]}>
        <IconoActividad tipo={a.tipo} />
        <View style={{ flex: 1 }}>
          <View style={estilos.cabeza}>
            <Texto v="fuerte">{tipo.nombre}</Texto>
            {a.costo != null ? <Texto v="fuerte">{dinero(a.costo)}</Texto> : null}
          </View>
          {queUso ? <Texto>{queUso}</Texto> : null}
          {conSiembra ? (
            <Texto v="suave">
              {a.cultivo} en {a.lote_nombre}
            </Texto>
          ) : null}
          {a.notas ? (
            <Texto v="suave" numberOfLines={2}>
              {a.notas}
            </Texto>
          ) : null}
        </View>
        {a.foto ? (
          <Image
            source={{ uri: uriFoto(a.foto) }}
            style={estilos.foto}
            contentFit="cover"
            accessibilityLabel={a.num_fotos > 1 ? `${a.num_fotos} fotos` : 'Foto'}
          />
        ) : null}
      </View>
    </Renglon>
  );
}

/** Lo hecho, agrupado por día. Espera la lista ya ordenada por fecha. */
export function Diario({
  actividades,
  conSiembra = false,
}: {
  actividades: ActividadResumen[];
  conSiembra?: boolean;
}) {
  const dias: ActividadResumen[][] = [];
  for (const a of actividades) {
    const ultimo = dias.at(-1);
    if (ultimo?.[0].fecha === a.fecha) ultimo.push(a);
    else dias.push([a]);
  }
  return (
    <View style={{ gap: 16 }}>
      {dias.map((lista) => (
        <View key={lista[0].fecha}>
          <Texto v="pie">{fechaCorta(lista[0].fecha)}</Texto>
          {lista.map((a, i) => (
            <FilaActividad key={a.id} actividad={a} conSiembra={conSiembra} primero={i === 0} />
          ))}
        </View>
      ))}
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  cabeza: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 },
  circulo: { width: 44, height: 44, borderRadius: 22, borderWidth: 3 },
  foto: { width: 64, height: 64, borderRadius: 10 },
});
