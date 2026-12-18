import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';

import { CampoFecha } from '@/components/campo-fecha';
import { IconoActividad } from '@/components/icono';
import { Boton, Campo, Etiqueta, Hoja, Mosaico, Texto } from '@/components/ui';
import {
  completarTarea,
  eliminarTarea,
  guardarTarea,
  obtenerSiembra,
  obtenerTarea,
  type SiembraResumen,
  type Tarea,
} from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { useFormulario } from '@/hooks/use-formulario';
import { avisar, confirmar } from '@/lib/avisos';
import { TIPOS } from '@/lib/catalogo';
import { aFechaISO, sumarDias } from '@/lib/formato';

const OPCIONES_TIPO = TIPOS.map((t) => ({
  id: t.id as string,
  nombre: t.nombre,
  icono: <IconoActividad tipo={t.id} tamano={42} />,
}));

export default function PantallaTarea() {
  const { id, siembraId } = useLocalSearchParams<{ id?: string; siembraId?: string }>();
  const cargar = useCallback(
    async (db: SQLiteDatabase) => {
      const tarea = id ? await obtenerTarea(db, id) : null;
      const siembra = await obtenerSiembra(db, tarea?.siembra_id ?? siembraId ?? '');
      return { tarea, siembra };
    },
    [id, siembraId]
  );
  const { datos } = useConsulta(cargar);
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Recordatorio' : 'Nuevo recordatorio' }} />
      {!datos ? null : !datos.siembra || (id && !datos.tarea) ? (
        <Hoja>
          <Texto>Este recordatorio ya no está pendiente.</Texto>
        </Hoja>
      ) : (
        <Formulario tarea={datos.tarea} siembra={datos.siembra} />
      )}
    </>
  );
}

function Formulario({ tarea, siembra }: { tarea: Tarea | null; siembra: SiembraResumen }) {
  const db = useSQLiteContext();
  const [id] = useState(() => tarea?.id ?? randomUUID());
  const [siguienteId] = useState(() => randomUUID());
  const { valores: v, cambiar, terminar, guardando } = useFormulario({
    titulo: tarea?.titulo ?? '',
    tipo: tarea?.tipo ?? null,
    fecha: tarea?.fecha ?? sumarDias(aFechaISO(new Date()), 1),
    cada: tarea?.cada_dias ? String(tarea.cada_dias) : '',
  });

  const guardar = () =>
    terminar(async () => {
      const tipo = TIPOS.find((t) => t.id === v.tipo);
      if (!tipo) {
        avisar('Falta el tipo', 'Elige qué hay que hacer.');
        return false;
      }
      const cada = v.cada.trim();
      if (cada && !(/^\d{1,3}$/.test(cada) && Number(cada) > 0)) {
        avisar('Revisa la repetición', 'Escribe cada cuántos días, por ejemplo 3.');
        return false;
      }
      await guardarTarea(db, {
        id,
        siembra_id: siembra.id,
        titulo: v.titulo.trim() || tipo.nombre,
        tipo: tipo.id,
        fecha: v.fecha,
        // Si cambió la fecha a mano, deja de moverse con la fecha de siembra.
        dia: tarea && tarea.fecha === v.fecha ? tarea.dia : null,
        cada_dias: cada ? Number(cada) : null,
      });
    });

  const eliminar = async () => {
    if (!(await confirmar('¿Eliminar este recordatorio?', 'No podrás deshacerlo.', 'Eliminar')))
      return;
    await terminar(() => eliminarTarea(db, id));
  };

  return (
    <Hoja>
      <Texto v="subtitulo">
        {siembra.cultivo} en {siembra.lote_nombre}
      </Texto>
      <Etiqueta texto="¿Qué hay que hacer?">
        <Mosaico
          opciones={OPCIONES_TIPO}
          valor={v.tipo}
          onCambio={(tipo) => cambiar({ tipo })}
        />
      </Etiqueta>
      <Campo
        etiqueta="Nombre (opcional)"
        placeholder="Regar el lado de abajo"
        value={v.titulo}
        onChangeText={(titulo) => cambiar({ titulo })}
      />
      <CampoFecha
        futura
        etiqueta="Fecha"
        valor={v.fecha}
        onCambio={(fecha) => cambiar({ fecha })}
      />
      <Campo
        etiqueta="Repetir cada cuántos días (opcional)"
        keyboardType="number-pad"
        value={v.cada}
        ayuda="El siguiente se cuenta desde el día en que lo hagas."
        onChangeText={(cada) => cambiar({ cada })}
      />
      <Boton titulo="Guardar recordatorio" disabled={guardando} onPress={() => void guardar()} />
      {tarea ? (
        <>
          <Boton
            tipo="secundario"
            titulo="Marcar hecho sin registrar"
            disabled={guardando}
            onPress={() =>
              void terminar(() =>
                completarTarea(db, { id: tarea.id, siguienteId }, aFechaISO(new Date()))
              )
            }
          />
          <Boton
            tipo="peligro"
            titulo="Eliminar recordatorio"
            disabled={guardando}
            onPress={() => void eliminar()}
          />
        </>
      ) : null}
    </Hoja>
  );
}
