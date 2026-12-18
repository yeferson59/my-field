import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';

import { CampoFecha } from '@/components/campo-fecha';
import { CampoFotos, type FotoForm } from '@/components/campo-fotos';
import { IconoActividad } from '@/components/icono';
import { Boton, Campo, Etiqueta, Hoja, Mosaico, Opciones, Texto } from '@/components/ui';
import {
  eliminarActividad,
  esperaCosecha,
  guardarActividad,
  listarSiembras,
  obtenerActividad,
  obtenerTarea,
  type Actividad,
  type Foto,
  type SiembraResumen,
  type Tarea,
} from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { useFormulario } from '@/hooks/use-formulario';
import { avisar, confirmar } from '@/lib/avisos';
import { TIPOS, tipoDe } from '@/lib/catalogo';
import {
  aFechaISO,
  dinero,
  fechaSola,
  leerDinero,
  leerNumero,
  numero,
  sumarDias,
} from '@/lib/formato';
import { guardarFoto, uriFoto } from '@/lib/fotos';
import { motivoEspera } from '@/lib/siembra';

const OPCIONES_TIPO = TIPOS.map((t) => ({
  id: t.id as string,
  nombre: t.nombre,
  icono: <IconoActividad tipo={t.id} tamano={42} />,
}));

export default function PantallaActividad() {
  const router = useRouter();
  const { id, siembraId, tareaId } = useLocalSearchParams<{
    id?: string;
    siembraId?: string;
    tareaId?: string;
  }>();
  const cargar = useCallback(
    async (db: SQLiteDatabase) => {
      const existente = id ? await obtenerActividad(db, id) : null;
      const tarea = tareaId ? await obtenerTarea(db, tareaId) : null;
      const elegida = existente?.actividad.siembra_id ?? tarea?.siembra_id ?? siembraId;
      const siembras = (await listarSiembras(db)).filter((s) => !s.fecha_fin || s.id === elegida);
      return { existente, siembras, tarea, elegida };
    },
    [id, siembraId, tareaId]
  );
  const { datos } = useConsulta(cargar);
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar actividad' : 'Nueva actividad' }} />
      {!datos ? null : datos.siembras.length === 0 ? (
        <Hoja>
          <Texto>Primero registra una siembra para anotar sus actividades.</Texto>
          <Boton titulo="Registrar siembra" onPress={() => router.push('/siembra-form')} />
        </Hoja>
      ) : (
        <Formulario
          siembras={datos.siembras}
          siembraId={datos.elegida}
          tarea={datos.tarea}
          actividad={datos.existente?.actividad ?? null}
          fotosGuardadas={datos.existente?.fotos ?? []}
        />
      )}
    </>
  );
}

function Formulario({
  siembras,
  siembraId,
  tarea,
  actividad: a,
  fotosGuardadas,
}: {
  siembras: SiembraResumen[];
  siembraId?: string;
  tarea: Tarea | null;
  actividad: Actividad | null;
  fotosGuardadas: Foto[];
}) {
  const db = useSQLiteContext();
  const [id] = useState(() => a?.id ?? randomUUID());
  const [siguienteId] = useState(() => randomUUID());
  const { valores: v, cambiar, terminar, guardando } = useFormulario({
    siembraId: a?.siembra_id ?? siembraId ?? (siembras.length === 1 ? siembras[0].id : null),
    tipo: a?.tipo ?? tarea?.tipo ?? null,
    fecha: a?.fecha ?? aFechaISO(new Date()),
    detalle: a?.detalle ?? '',
    cantidad: a?.cantidad != null ? String(a.cantidad).replace('.', ',') : '',
    unidad: a?.unidad ?? null,
    costo: a?.costo != null ? numero(a.costo) : '',
    espera: a?.dias_espera != null ? String(a.dias_espera) : '',
    notas: a?.notas ?? tarea?.titulo ?? '',
    fotos: fotosGuardadas.map(
      (f): FotoForm => ({ id: f.id, uri: uriFoto(f.archivo), ancho: 0, alto: 0, archivo: f.archivo })
    ),
  });

  const tipo = v.tipo ? tipoDe(v.tipo) : null;
  const unidades: readonly string[] = tipo?.unidades ?? [];
  // Si cambia el tipo, una unidad que ya no aplica vuelve a la primera.
  const unidad = v.unidad && unidades.includes(v.unidad) ? v.unidad : (unidades[0] ?? null);
  const costo = leerDinero(v.costo);
  const fumiga = v.tipo === 'fumigacion';
  const espera = /^\d{1,3}$/.test(v.espera.trim()) ? Number(v.espera) : null;

  const guardar = () =>
    terminar(async () => {
      if (!v.siembraId) {
        avisar('Falta la siembra', 'Elige en qué siembra trabajaste.');
        return false;
      }
      if (!v.tipo || !tipo) {
        avisar('Falta el tipo', 'Elige qué hiciste.');
        return false;
      }
      const cantidad = unidades.length > 0 ? leerNumero(v.cantidad) : null;
      if (unidades.length > 0 && v.cantidad.trim() && cantidad === null) {
        avisar('Revisa la cantidad', 'Escribe solo el número, por ejemplo 2,5.');
        return false;
      }
      if (v.costo.trim() && costo === null) {
        avisar('Revisa el costo', 'Escribe solo el valor, por ejemplo 120.000.');
        return false;
      }
      if (fumiga && v.espera.trim() && espera === null) {
        avisar('Revisa los días de espera', 'Escribe solo el número, por ejemplo 14.');
        return false;
      }
      if (v.tipo === 'cosecha') {
        const falta = await esperaCosecha(db, v.siembraId, v.fecha);
        const detalle = falta && `${motivoEspera(falta, aFechaISO(new Date()))} ¿Guardar la cosecha?`;
        if (detalle && !(await confirmar('Todavía no se puede cosechar', detalle, 'Guardar'))) {
          return false;
        }
      }
      // Primero los archivos y después la base: así nunca queda un registro sin su foto.
      const fotos: Foto[] = [];
      for (const f of v.fotos) {
        fotos.push({ id: f.id, archivo: f.archivo ?? (await guardarFoto(f.id, f)) });
      }
      await guardarActividad(
        db,
        {
          id,
          siembra_id: v.siembraId,
          tipo: v.tipo,
          fecha: v.fecha,
          detalle: (tipo.detalle && v.detalle.trim()) || null,
          cantidad,
          unidad: cantidad === null ? null : unidad,
          costo,
          dias_espera: fumiga ? espera : null,
          notas: v.notas.trim() || null,
        },
        fotos,
        tarea ? { id: tarea.id, siguienteId } : undefined
      );
    });

  const eliminar = async () => {
    if (!(await confirmar('¿Eliminar esta actividad?', 'No podrás deshacerlo.', 'Eliminar'))) return;
    await terminar(() => eliminarActividad(db, id));
  };

  return (
    <Hoja>
      {siembras.length > 1 ? (
        <Etiqueta texto="Siembra">
          <Opciones
            opciones={siembras.map((s) => ({ id: s.id, nombre: `${s.cultivo} en ${s.lote_nombre}` }))}
            valor={v.siembraId}
            onCambio={(nueva) => cambiar({ siembraId: nueva })}
          />
        </Etiqueta>
      ) : (
        <Texto v="subtitulo">
          {siembras[0].cultivo} en {siembras[0].lote_nombre}
        </Texto>
      )}
      <Etiqueta texto="¿Qué hiciste?">
        <Mosaico
          opciones={OPCIONES_TIPO}
          valor={v.tipo}
          onCambio={(nuevo) => cambiar({ tipo: nuevo })}
        />
      </Etiqueta>
      <CampoFecha etiqueta="Fecha" valor={v.fecha} onCambio={(fecha) => cambiar({ fecha })} />
      {tipo?.detalle ? (
        <Campo
          etiqueta={`${tipo.detalle} (opcional)`}
          value={v.detalle}
          onChangeText={(detalle) => cambiar({ detalle })}
        />
      ) : null}
      {unidades.length > 0 ? (
        <>
          <Campo
            etiqueta="Cantidad (opcional)"
            keyboardType="decimal-pad"
            value={v.cantidad}
            onChangeText={(cantidad) => cambiar({ cantidad })}
          />
          <Opciones
            opciones={unidades.map((u) => ({ id: u, nombre: u }))}
            valor={unidad}
            onCambio={(u) => cambiar({ unidad: u })}
          />
        </>
      ) : null}
      {fumiga ? (
        <Campo
          etiqueta="Días de espera para cosechar (opcional)"
          placeholder="14"
          keyboardType="number-pad"
          value={v.espera}
          ayuda={
            espera
              ? `Podrás cosechar desde el ${fechaSola(sumarDias(v.fecha, espera))}.`
              : 'Está en la etiqueta del producto como “período de carencia”, para cada cultivo.'
          }
          onChangeText={(dias) => cambiar({ espera: dias })}
        />
      ) : null}
      <Campo
        etiqueta="Costo (opcional)"
        keyboardType="decimal-pad"
        value={v.costo}
        ayuda={costo !== null ? `Se guardará como ${dinero(costo)}` : undefined}
        onChangeText={(nuevo) => cambiar({ costo: nuevo })}
      />
      <CampoFotos fotos={v.fotos} onCambio={(fotos) => cambiar({ fotos })} />
      <Campo
        etiqueta="Notas (opcional)"
        multiline
        value={v.notas}
        onChangeText={(notas) => cambiar({ notas })}
      />
      <Boton
        titulo={guardando ? 'Guardando…' : tarea ? 'Guardar y marcar hecha' : 'Guardar actividad'}
        disabled={guardando}
        onPress={() => void guardar()}
      />
      {a ? (
        <Boton
          tipo="peligro"
          titulo="Eliminar actividad"
          disabled={guardando}
          onPress={() => void eliminar()}
        />
      ) : null}
    </Hoja>
  );
}
