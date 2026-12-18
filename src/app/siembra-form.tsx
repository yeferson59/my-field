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
  listarLotes,
  obtenerSiembra,
  type LoteResumen,
  type Siembra,
} from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { useFormulario } from '@/hooks/use-formulario';
import { evaluarCultivo, type Aptitud } from '@/lib/aptitud';
import { avisar } from '@/lib/avisos';
import { temperaturaPorAltura } from '@/lib/clima';
import { aFechaISO, diasEntre, fechaCorta, sumarDias } from '@/lib/formato';
import { PLANTILLAS, tareasSugeridas, tiempoCosecha } from '@/lib/plantillas';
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
        <Formulario lotes={datos.lotes} siembra={datos.siembra} loteId={loteId ?? null} />
      )}
    </>
  );
}

const APTITUD: Record<Aptitud, string> = {
  bien: 'Se da bien',
  puede: 'Se puede dar',
  no: 'No conviene',
};

function Formulario({
  lotes,
  siembra,
  loteId,
}: {
  lotes: LoteResumen[];
  siembra: Siembra | null;
  /** Viene elegido si se abrió desde un lote. */
  loteId: string | null;
}) {
  const db = useSQLiteContext();
  const tema = useTema();
  const [id] = useState(() => siembra?.id ?? randomUUID());
  const { valores: v, cambiar, terminar, guardando } = useFormulario({
    plantillaId: null as string | null,
    loteId: siembra?.lote_id ?? loteId ?? (lotes.length === 1 ? lotes[0].id : null),
    cultivo: siembra?.cultivo ?? '',
    variedad: siembra?.variedad ?? '',
    fecha: siembra?.fecha_siembra ?? aFechaISO(new Date()),
    diasCosecha: siembra?.dias_cosecha ? String(siembra.dias_cosecha) : '',
    /** Títulos de los recordatorios que la persona desmarcó. */
    quitados: [] as string[],
    notas: siembra?.notas ?? '',
  });

  const plantilla = PLANTILLAS.find((p) => p.id === v.plantillaId) ?? null;
  const texto = v.diasCosecha.trim();
  const dias = /^\d{1,4}$/.test(texto) && Number(texto) > 0 ? Number(texto) : null;
  const hoy = aFechaISO(new Date());
  // Al editar no se proponen: ya existen y cada uno se cambia desde la siembra.
  const sugeridas = siembra
    ? []
    : tareasSugeridas(plantilla, dias, diasEntre(v.fecha, hoy)).map((t) => ({ ...t, fecha: sumarDias(v.fecha, t.dia) }));
  const incluida = (t: (typeof sugeridas)[number]) =>
    t.fecha >= hoy && !v.quitados.includes(t.titulo);

  const lote = lotes.find((l) => l.id === v.loteId);
  const media = lote && temperaturaPorAltura(lote.altura, lote.region)?.media;
  // Si ya está sembrado, el consejo llega tarde.
  const consejo = siembra || media === undefined ? null : evaluarCultivo(v.cultivo, media);

  const elegir = (plantillaId: string) => {
    const nueva = PLANTILLAS.find((p) => p.id === plantillaId) ?? null;
    // Cambia el nombre solo si lo había puesto otra plantilla, no si lo escribió la persona.
    const automatico = !v.cultivo.trim() || v.cultivo === plantilla?.nombre;
    cambiar({
      plantillaId,
      cultivo: automatico ? (nueva?.nombre ?? '') : v.cultivo,
      diasCosecha: nueva ? String(nueva.cosecha[0]) : '',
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
            <Opciones opciones={lotes} valor={v.loteId} onCambio={(elegido) => cambiar({ loteId: elegido })} />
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
            etiqueta={plantilla?.desde === 'trasplante' ? 'Fecha de trasplante' : 'Fecha de siembra'}
            valor={v.fecha}
            onCambio={(fecha) => cambiar({ fecha })}
          />
          <Campo
            etiqueta="Días hasta la cosecha (opcional)"
            keyboardType="number-pad"
            value={v.diasCosecha}
            ayuda={plantilla ? `Suele tardar ${tiempoCosecha(plantilla.cosecha)}.` : undefined}
            onChangeText={(diasCosecha) => cambiar({ diasCosecha })}
          />
          {sugeridas.length > 0 ? (
            <Etiqueta texto="Recordatorios">
              <Texto v="suave">
                Son fechas aproximadas: cambian con la variedad, el clima y el suelo. Después puedes
                modificar cada una.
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
              {plantilla ? <Texto v="suave">Basado en: {plantilla.fuente}.</Texto> : null}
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
