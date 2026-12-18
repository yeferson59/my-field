import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { CampoFecha } from '@/components/campo-fecha';
import { IconoCultivo } from '@/components/icono';
import { Boton, Campo, Casilla, Etiqueta, Hoja, Mosaico, Opciones, Texto } from '@/components/ui';
import {
  guardarSiembra,
  listarCosechasPropias,
  listarLotes,
  obtenerSiembra,
  type CosechaPropia,
  type LoteResumen,
  type Siembra,
} from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { useFormulario } from '@/hooks/use-formulario';
import { evaluarCultivo, type Aptitud } from '@/lib/aptitud';
import { avisar } from '@/lib/avisos';
import { temperaturaPorAltura } from '@/lib/clima';
import { duracionEnClima, duracionPropia } from '@/lib/duracion';
import { aFechaISO, diasEntre, fechaCorta, sumarDias } from '@/lib/formato';
import { PLANTILLAS, plantillaDe, tareasSugeridas, tiempoCosecha } from '@/lib/plantillas';
import { useTema } from '@/lib/tema';

const OTRO = 'otro';
const OPCIONES_CULTIVO = [
  ...PLANTILLAS.map((p) => ({ id: p.id, nombre: p.nombre })),
  { id: OTRO, nombre: 'Otro cultivo' },
].map((o) => ({ ...o, icono: <IconoCultivo cultivo={o.nombre} tamano={48} /> }));

export default function PantallaSiembra() {
  const router = useRouter();
  const { id, loteId } = useLocalSearchParams<{ id?: string; loteId?: string }>();
  const cargar = useCallback(
    async (db: SQLiteDatabase) => ({
      lotes: await listarLotes(db),
      siembra: id ? await obtenerSiembra(db, id) : null,
      cosechas: await listarCosechasPropias(db),
    }),
    [id]
  );
  const { datos } = useConsulta(cargar);
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar siembra' : 'Nueva siembra' }} />
      {!datos ? null : datos.lotes.length === 0 ? (
        <Hoja>
          <Texto>Primero crea el lote donde vas a sembrar.</Texto>
          <Boton titulo="Crear lote" onPress={() => router.push('/lote-form')} />
        </Hoja>
      ) : (
        <Formulario {...datos} loteId={loteId ?? null} />
      )}
    </>
  );
}

const APTITUD: Record<Aptitud, string> = {
  bien: 'Se da bien',
  puede: 'Se puede dar',
  no: 'No conviene',
};

const mediaDe = (lote: LoteResumen | undefined) =>
  lote && temperaturaPorAltura(lote.altura, lote.region)?.media;

/** "La última vez, tu maíz tardó 280 días en La loma." */
function contarPropia(
  cultivo: string,
  { dias: [min, max], lotes: ids, veces }: NonNullable<ReturnType<typeof duracionPropia>>,
  lote: LoteResumen,
  lotes: LoteResumen[]
): string {
  const nombre = cultivo.trim().toLowerCase();
  const otro = ids.includes(lote.id) ? null : lotes.find((l) => l.id === ids[0])?.nombre;
  const donde = !otro
    ? `en ${lote.nombre}`
    : ids.length === 1
      ? `en ${otro}, que tiene un clima parecido`
      : 'en lotes de clima parecido';
  return veces === 1
    ? `La última vez, tu ${nombre} tardó ${min} días ${donde}.`
    : `Tus ${veces} cosechas de ${nombre} ${donde} tardaron ${min === max ? min : `de ${min} a ${max}`} días.`;
}

function Formulario({
  lotes,
  siembra,
  cosechas,
  loteId,
}: {
  lotes: LoteResumen[];
  siembra: Siembra | null;
  cosechas: CosechaPropia[];
  /** Viene elegido si se abrió desde un lote. */
  loteId: string | null;
}) {
  const db = useSQLiteContext();
  const tema = useTema();
  const [id] = useState(() => siembra?.id ?? randomUUID());
  const {
    valores: v,
    cambiar,
    terminar,
    guardando,
  } = useFormulario({
    plantillaId: null as string | null,
    loteId: siembra?.lote_id ?? loteId ?? (lotes.length === 1 ? lotes[0].id : null),
    cultivo: siembra?.cultivo ?? '',
    variedad: siembra?.variedad ?? '',
    fecha: siembra?.fecha_siembra ?? aFechaISO(new Date()),
    /** `null` mientras la persona no los cambie: se usan los del cultivo en ese lote. */
    diasCosecha: siembra ? String(siembra.dias_cosecha ?? '') : null,
    /** Títulos de los recordatorios que la persona desmarcó. */
    quitados: [] as string[],
    notas: siembra?.notas ?? '',
  });

  const plantilla = PLANTILLAS.find((p) => p.id === v.plantillaId) ?? null;
  const lote = lotes.find((l) => l.id === v.loteId);
  const media = mediaDe(lote);
  const conocida = plantilla ?? plantillaDe(v.cultivo);
  const enLote = conocida && media !== undefined ? duracionEnClima(conocida.nombre, media) : null;
  const esta = { id, cultivo: v.cultivo, variedad: v.variedad };
  // Un grado es más o menos lo que falla la temperatura calculada.
  const parecidos = lotes.filter(
    (l) => l !== lote && media !== undefined && Math.abs((mediaDe(l) ?? Infinity) - media) <= 1
  );
  const propia =
    lote &&
    (duracionPropia(cosechas, esta, [lote.id]) ??
      duracionPropia(
        cosechas,
        esta,
        parecidos.map((l) => l.id)
      ));
  const habitual = propia?.dias ?? enLote?.dias ?? conocida?.cosecha;
  const propuestos = habitual ? String(habitual[0]) : '';
  const texto = (v.diasCosecha ?? (plantilla || propia ? propuestos : '')).trim();
  const dias = /^\d{1,4}$/.test(texto) && Number(texto) > 0 ? Number(texto) : null;
  const hoy = aFechaISO(new Date());
  // Al editar no se proponen: ya existen y cada uno se cambia desde la siembra.
  const sugeridas = siembra
    ? []
    : tareasSugeridas(plantilla, dias, diasEntre(v.fecha, hoy)).map((t) => ({
        ...t,
        fecha: sumarDias(v.fecha, t.dia),
      }));
  const incluida = (t: (typeof sugeridas)[number]) =>
    t.fecha >= hoy && !v.quitados.includes(t.titulo);

  // Si ya está sembrado, el consejo llega tarde.
  const consejo = siembra || media === undefined ? null : evaluarCultivo(v.cultivo, media);

  const porClima = enLote && `${tiempoCosecha(enLote.dias)}${enLote.oMas ? ' o más' : ''}`;
  const ayudaCosecha = propia
    ? `${contarPropia(v.cultivo, propia, lote, lotes)}${porClima ? ` Por el clima se calcula ${porClima}.` : ''}`
    : lote && porClima
      ? `En ${lote.nombre}, a unos ${media} °C, suele tardar ${porClima}. Cambia con la variedad.`
      : conocida
        ? `Suele tardar ${tiempoCosecha(conocida.cosecha)}.${
            lote && media === undefined
              ? ' En clima frío tarda más: anota la altura y la región del lote para calcularlo.'
              : ''
          }`
        : undefined;

  const elegir = (plantillaId: string) => {
    const nueva = PLANTILLAS.find((p) => p.id === plantillaId) ?? null;
    // Cambia el nombre solo si lo había puesto otra plantilla, no si lo escribió la persona.
    const automatico = !v.cultivo.trim() || v.cultivo === plantilla?.nombre;
    cambiar({
      plantillaId,
      cultivo: automatico ? (nueva?.nombre ?? '') : v.cultivo,
      diasCosecha: null,
      quitados: [],
    });
  };

  const guardar = () =>
    terminar(async () => {
      if (!v.cultivo.trim()) {
        avisar('Falta el cultivo', 'Elige una plantilla o escribe qué sembraste.');
        return false;
      }
      if (!v.loteId) {
        avisar('Falta el lote', 'Elige dónde sembraste.');
        return false;
      }
      if (texto && dias === null) {
        avisar('Revisa los días hasta la cosecha', 'Escribe solo el número, por ejemplo 120.');
        return false;
      }
      if (siembra?.fecha_fin && v.fecha > siembra.fecha_fin) {
        avisar('Revisa la fecha', 'La siembra no puede empezar después de haber terminado.');
        return false;
      }
      await guardarSiembra(
        db,
        {
          id,
          lote_id: v.loteId,
          cultivo: v.cultivo.trim(),
          variedad: v.variedad.trim() || null,
          fecha_siembra: v.fecha,
          fecha_fin: siembra?.fecha_fin ?? null,
          dias_cosecha: dias,
          notas: v.notas.trim() || null,
        },
        sugeridas.filter(incluida).map((t) => ({
          id: randomUUID(),
          siembra_id: id,
          titulo: t.titulo,
          tipo: t.tipo,
          fecha: t.fecha,
          dia: t.dia,
          cada_dias: t.cada ?? null,
        }))
      );
    });

  return (
    <Hoja>
      {siembra ? null : (
        <Etiqueta texto="¿Qué vas a sembrar?">
          <Mosaico
            opciones={OPCIONES_CULTIVO.map((o) => ({ ...o, color: tema.parcela(o.nombre) }))}
            valor={v.plantillaId}
            onCambio={elegir}
          />
        </Etiqueta>
      )}
      {siembra || v.plantillaId ? (
        <>
          <Campo
            etiqueta="Cultivo"
            placeholder="Nombre del cultivo"
            value={v.cultivo}
            onChangeText={(cultivo) => cambiar({ cultivo })}
          />
          <Campo
            etiqueta="Variedad (opcional)"
            value={v.variedad}
            onChangeText={(variedad) => cambiar({ variedad })}
          />
          <Etiqueta texto="Lote">
            <Opciones
              opciones={lotes}
              valor={v.loteId}
              onCambio={(elegido) => cambiar({ loteId: elegido })}
            />
            {lote && consejo ? (
              <View accessibilityLiveRegion="polite" style={{ paddingTop: 4 }}>
                <Texto v="fuerte" style={consejo.aptitud === 'no' && { color: tema.peligro }}>
                  {APTITUD[consejo.aptitud]} en {lote.nombre}
                </Texto>
                <Texto v="suave">
                  Prefiere {consejo.prefiere} y allí hace unos {media} °C.
                  {consejo.nota ? ` ${consejo.nota}` : ''}
                </Texto>
              </View>
            ) : null}
          </Etiqueta>
          <CampoFecha
            etiqueta={
              plantilla?.desde === 'trasplante' ? 'Fecha de trasplante' : 'Fecha de siembra'
            }
            valor={v.fecha}
            onCambio={(fecha) => cambiar({ fecha })}
          />
          <Campo
            etiqueta="Días hasta la cosecha (opcional)"
            keyboardType="number-pad"
            value={v.diasCosecha ?? texto}
            ayuda={ayudaCosecha}
            onChangeText={(diasCosecha) => cambiar({ diasCosecha })}
          />
          {(propia || enLote) &&
          v.diasCosecha !== null &&
          texto !== propuestos &&
          !siembra?.fecha_fin ? (
            <Boton
              tipo="secundario"
              titulo={`Usar ${propuestos} días`}
              onPress={() => cambiar({ diasCosecha: propuestos })}
            />
          ) : null}
          {sugeridas.length > 0 ? (
            <Etiqueta texto="Recordatorios">
              <Texto v="suave">
                Son fechas aproximadas: cambian con la variedad, el clima y el suelo. Después puedes
                modificar cada una.
                {plantilla && habitual && habitual[0] > plantilla.cosecha[1]
                  ? ' Solo se ajusta la cosecha: como allí el cultivo crece más despacio, lo demás también puede tocar más tarde.'
                  : ''}
              </Texto>
              {sugeridas.map((t) => (
                <Casilla
                  key={`${t.dia}-${t.titulo}`}
                  texto={t.titulo}
                  detalle={
                    t.fecha < hoy
                      ? `Ya pasó (día ${t.dia})`
                      : `${fechaCorta(t.fecha)}, día ${t.dia}${t.cada ? ` y luego cada ${t.cada} días` : ''}`
                  }
                  marcada={incluida(t)}
                  disabled={t.fecha < hoy}
                  onCambio={(marcada) =>
                    cambiar({
                      quitados: marcada
                        ? v.quitados.filter((x) => x !== t.titulo)
                        : [...v.quitados, t.titulo],
                    })
                  }
                />
              ))}
              {plantilla ? (
                <Texto v="suave">
                  Basado en: {plantilla.fuente}.
                  {enLote && !propia
                    ? ` Días hasta la cosecha según el clima: ${enLote.fuente}.`
                    : ''}
                </Texto>
              ) : null}
            </Etiqueta>
          ) : null}
          <Campo
            etiqueta="Notas (opcional)"
            multiline
            value={v.notas}
            onChangeText={(notas) => cambiar({ notas })}
          />
          <Boton titulo="Guardar siembra" disabled={guardando} onPress={() => void guardar()} />
        </>
      ) : null}
    </Hoja>
  );
}
