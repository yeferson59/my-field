import { useRouter } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { cuandoToca, Diario, FilaTarea } from '@/components/filas';
import { Fondo, Loma } from '@/components/loma';
import { Parcela } from '@/components/parcela';
import { TierraLista } from '@/components/surco';
import { Boton, Fila, Seccion, Texto, useEspacios } from '@/components/ui';
import {
  leerAjuste,
  leerPronostico,
  listarActividades,
  listarLluvias,
  listarLotes,
  listarSiembras,
  listarTareas,
  type TareaResumen,
} from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import {
  aFechaISO,
  diasEntre,
  fechaCorta,
  fechaLarga,
  FIJO,
  numero,
  sumarDias,
} from '@/lib/formato';
import { describirLluvia } from '@/lib/pronostico';
import { useTema } from '@/lib/tema';

const cargar = async (db: SQLiteDatabase) => ({
  lotes: await listarLotes(db),
  activas: (await listarSiembras(db)).filter((s) => !s.fecha_fin),
  recientes: await listarActividades(db, { limite: 8 }),
  tareas: await listarTareas(db),
  ultimaCopia: await leerAjuste(db, 'ultima_copia'),
  pronostico: await leerPronostico(db),
  medida: (await listarLluvias(db, { limite: 1 }))[0],
});

/** La pantalla es el campo: cielo con lo que toca hoy, las siembras como parcelas y el suelo. */
export default function Inicio() {
  const router = useRouter();
  const tema = useTema();
  const { arriba, abajo } = useEspacios();
  const { datos } = useConsulta(cargar);
  if (!datos) return <View style={{ flex: 1, backgroundColor: tema.cielo }} />;

  const { lotes, activas, recientes, tareas, ultimaCopia, pronostico, medida } = datos;
  const hoy = aFechaISO(new Date());
  const [primera, ...otras] = tareas.filter((t) => t.fecha <= hoy);
  const siguientes = tareas.filter((t) => t.fecha > hoy);
  const semana = siguientes.filter((t) => t.fecha <= sumarDias(hoy, 7));
  const faltaCopia = recientes.length >= 5 && (!ultimaCopia || diasEntre(ultimaCopia, hoy) > 14);
  const haySiembras = activas.length > 0;
  const haySuelo = semana.length > 0 || faltaCopia || recientes.length > 0;
  const registrar = () => router.push('/actividad');
  const lluviaHoy = pronostico?.dias.find((d) => d.fecha === hoy);

  return (
    <ScrollView style={{ backgroundColor: tema.cielo }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={[estilos.cielo, { paddingTop: arriba }]}>
        <View style={{ gap: 2 }}>
          <View style={estilos.fecha}>
            <Texto v="fuerte">{fechaLarga(hoy)}</Texto>
            {lotes.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={6}
                onPress={() => router.push('/lluvia')}
                style={({ pressed }) => [
                  estilos.anotar,
                  { backgroundColor: tema.velo },
                  pressed && { opacity: 0.6 },
                ]}>
                <Texto v="pie">Anotar lluvia</Texto>
              </Pressable>
            ) : null}
          </View>
          {lluviaHoy ? (
            <Texto>Pronóstico: {describirLluvia(lluviaHoy).toLowerCase()}.</Texto>
          ) : null}
          {medida?.fecha === hoy ? (
            <Texto>
              Hoy mediste {numero(medida.mm)}
              {FIJO}mm en {medida.lote_nombre}.
            </Texto>
          ) : null}
        </View>
        {lotes.length === 0 ? (
          <Saludo
            titulo="Empieza por tu tierra"
            texto="Un lote es el pedazo de tierra donde siembras. Todo se guarda en este teléfono y funciona sin internet.">
            <Boton titulo="Crear mi primer lote" onPress={() => router.push('/lote-form')} />
          </Saludo>
        ) : !haySiembras ? (
          <Saludo
            titulo="La tierra está lista"
            texto="Registra qué sembraste para seguirlo día a día.">
            <Boton titulo="Registrar una siembra" onPress={() => router.push('/siembra-form')} />
          </Saludo>
        ) : primera ? (
          <>
            <TareaDeHoy tarea={primera} hoy={hoy} />
            <Fila>
              <Boton
                flex={3}
                titulo="Ya lo hice"
                onPress={() =>
                  router.push({ pathname: '/actividad', params: { tareaId: primera.id } })
                }
              />
              <Boton flex={5} tipo="velo" titulo="Registrar actividad" onPress={registrar} />
            </Fila>
            {otras.length > 0 ? (
              <View>
                <Texto v="fuerte">También toca</Texto>
                {otras.map((t, i) => (
                  <FilaTarea key={t.id} tarea={t} conSiembra primero={i === 0} />
                ))}
              </View>
            ) : null}
          </>
        ) : (
          <Saludo
            titulo="Hoy no toca nada"
            texto={
              siguientes[0]
                ? `Lo próximo: ${siguientes[0].titulo}, ${fechaCorta(siguientes[0].fecha, hoy).toLowerCase()}.`
                : 'Anota lo que hagas, o crea un recordatorio desde la siembra.'
            }>
            <Boton titulo="Registrar actividad" onPress={registrar} />
          </Saludo>
        )}
      </View>
      {haySiembras ? (
        activas.map((s, i) => <Parcela key={s.id} siembra={s} tareas={tareas} orden={i} />)
      ) : (
        <View style={{ marginTop: 'auto' }}>
          <TierraLista />
          <View
            style={{ height: haySuelo ? 70 : 150, marginTop: -6, backgroundColor: tema.tierra }}
          />
        </View>
      )}
      {haySuelo ? (
        <View style={{ flexGrow: 1, backgroundColor: tema.fondo }}>
          <Loma color={tema.fondo} forma={activas.length} />
          <View style={[estilos.suelo, { paddingBottom: abajo + 40 }]}>
            {semana.length > 0 ? (
              <Seccion titulo="Próximos 7 días">
                <View>
                  {semana.map((t, i) => (
                    <FilaTarea key={t.id} tarea={t} conSiembra primero={i === 0} />
                  ))}
                </View>
              </Seccion>
            ) : null}
            {faltaCopia ? (
              <Seccion titulo="Guarda una copia">
                <Texto>
                  {ultimaCopia
                    ? 'Hace más de dos semanas que no guardas una copia de tus datos.'
                    : 'Ya tienes varios registros y ninguna copia. Si pierdes el teléfono, se pierden.'}
                </Texto>
                <Boton
                  tipo="secundario"
                  titulo="Ir a copia de seguridad"
                  onPress={() => router.push('/mas')}
                />
              </Seccion>
            ) : null}
            {recientes.length > 0 ? (
              <Seccion titulo="Lo último que hiciste">
                <Diario actividades={recientes} conSiembra />
              </Seccion>
            ) : null}
          </View>
          <Fondo color={tema.fondo} />
        </View>
      ) : (
        // Sin nada más que mostrar, la tierra llega hasta abajo.
        <View
          style={{
            flexGrow: haySiembras ? 1 : 0,
            minHeight: haySiembras ? abajo : 0,
            backgroundColor: tema.tierra,
          }}>
          <Fondo color={tema.tierra} />
        </View>
      )}
    </ScrollView>
  );
}

function Saludo({
  titulo,
  texto,
  children,
}: {
  titulo: string;
  texto: string;
  children: ReactNode;
}) {
  return (
    <>
      <View style={{ gap: 8 }}>
        <Texto v="gigante">{titulo}</Texto>
        <Texto>{texto}</Texto>
      </View>
      {children}
    </>
  );
}

/** Lo más urgente es el titular. Tocarlo abre el recordatorio para cambiarlo. */
function TareaDeHoy({ tarea: t, hoy }: { tarea: TareaResumen; hoy: string }) {
  const router = useRouter();
  const tema = useTema();
  const atrasada = t.fecha < hoy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Abre el recordatorio"
      onPress={() => router.push({ pathname: '/tarea', params: { id: t.id } })}
      style={({ pressed }) => [{ gap: 8 }, pressed && { opacity: 0.55 }]}>
      <Texto v="gigante">{t.titulo}</Texto>
      <Texto>
        {t.cultivo} en {t.lote_nombre}
      </Texto>
      {atrasada ? (
        <Texto v="fuerte" style={{ color: tema.peligro }}>
          {cuandoToca(t, hoy)}
        </Texto>
      ) : null}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  cielo: {
    paddingHorizontal: 20,
    paddingBottom: 52,
    gap: 18,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  fecha: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  anotar: { minHeight: 44, borderRadius: 12, paddingHorizontal: 14, justifyContent: 'center' },
  suelo: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 32,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
});
