import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback } from 'react';
import { View } from 'react-native';

import { Diario, FilaTarea } from '@/components/filas';
import { PortadaSiembra } from '@/components/parcela';
import { Boton, Cuenta, Fila, Hoja, Renglon, Seccion, Texto } from '@/components/ui';
import {
  cambiarFinSiembra,
  eliminarSiembra,
  esperaCosecha,
  listarActividades,
  listarCosechado,
  listarTareas,
  listarVentas,
  obtenerSiembra,
} from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { avisar, confirmar } from '@/lib/avisos';
import {
  aFechaISO,
  diasEntre,
  dinero,
  fechaCorta,
  fechaSola,
  FIJO,
  numero,
  sumarDias,
} from '@/lib/formato';
import { avisoEspera, motivoEspera } from '@/lib/siembra';
import { useTema } from '@/lib/tema';

export default function DetalleSiembra() {
  const router = useRouter();
  const tema = useTema();
  const db = useSQLiteContext();
  const { id } = useLocalSearchParams<{ id: string }>();
  const cargar = useCallback(
    async (base: SQLiteDatabase) => ({
      siembra: await obtenerSiembra(base, id),
      actividades: await listarActividades(base, { siembraId: id }),
      tareas: await listarTareas(base, { siembraId: id }),
      ventas: await listarVentas(base, id),
      cosechado: await listarCosechado(base, id),
      espera: await esperaCosecha(base, id, aFechaISO(new Date())),
    }),
    [id]
  );
  const { datos, recargar } = useConsulta(cargar);

  if (!datos) return <Hoja>{null}</Hoja>;
  const { siembra: s, actividades, tareas, ventas, cosechado, espera } = datos;
  const medida = (cantidad: number, unidad: string | null) =>
    [numero(cantidad), unidad].filter(Boolean).join(FIJO);
  if (!s) {
    return (
      <Hoja>
        <Texto>Esta siembra ya no existe.</Texto>
      </Hoja>
    );
  }

  const intentar = async (accion: () => Promise<void>) => {
    try {
      await accion();
    } catch (error) {
      avisar('No se pudo guardar', error instanceof Error ? error.message : String(error));
    }
  };

  const cambiarFin = async () => {
    if (
      !s.fecha_fin &&
      !(await confirmar('¿Terminar esta siembra?', 'Su historial se conserva.', 'Terminar'))
    )
      return;
    await intentar(async () => {
      await cambiarFinSiembra(db, s.id, s.fecha_fin ? null : aFechaISO(new Date()));
      await recargar();
    });
  };

  const eliminar = async () => {
    const detalle = 'También se borrarán sus actividades, fotos, ventas y recordatorios.';
    if (!(await confirmar('¿Eliminar esta siembra?', detalle, 'Eliminar'))) return;
    await intentar(async () => {
      await eliminarSiembra(db, s.id);
      router.back();
    });
  };

  const color = tema.parcela(s.cultivo);
  const hoy = aFechaISO(new Date());
  const hayCuentas = ventas.length > 0 || s.costo_total > 0 || cosechado.length > 0;
  const saldo = s.venta_total - s.costo_total;
  const primeraCosecha = actividades
    .filter((a) => a.tipo === 'cosecha')
    .reduce<string | null>((f, a) => (!f || a.fecha < f ? a.fecha : f), null);
  return (
    <>
      <Stack.Screen options={{ headerTitle: '', headerStyle: { backgroundColor: color } }} />
      <Hoja color={color} portada={<PortadaSiembra siembra={s} tareas={tareas} />}>
        {espera && !s.fecha_fin ? (
          <View style={{ gap: 4 }}>
            <Texto v="subtitulo" style={{ color: tema.peligro }}>
              {avisoEspera(s, hoy)}
            </Texto>
            <Texto>{motivoEspera(espera, hoy)}</Texto>
          </View>
        ) : null}
        <View style={{ gap: 12 }}>
          {s.fecha_fin ? null : (
            <Boton
              titulo="Registrar actividad"
              onPress={() => router.push({ pathname: '/actividad', params: { siembraId: s.id } })}
            />
          )}
          <Fila>
            <Boton
              flex={1}
              tipo="secundario"
              titulo="Anotar venta"
              onPress={() => router.push({ pathname: '/venta', params: { siembraId: s.id } })}
            />
            {s.fecha_fin ? null : (
              <Boton
                flex={1}
                tipo="secundario"
                titulo="Recordatorio"
                onPress={() => router.push({ pathname: '/tarea', params: { siembraId: s.id } })}
              />
            )}
          </Fila>
        </View>
        {tareas.length > 0 ? (
          <Seccion titulo="Por hacer">
            <View>
              {tareas.map((t, i) => (
                <FilaTarea key={t.id} tarea={t} primero={i === 0} />
              ))}
            </View>
          </Seccion>
        ) : null}
        {hayCuentas ? (
          <Seccion titulo="Cuentas">
            <View style={{ gap: 6 }}>
              {cosechado.length > 0 ? (
                <Cuenta
                  nombre="Cosechado"
                  valor={cosechado.map((c) => medida(c.cantidad, c.unidad)).join(', ')}
                />
              ) : null}
              {ventas.length > 0 ? <Cuenta nombre="Vendido" valor={dinero(s.venta_total)} /> : null}
              <Cuenta nombre="Gastado" valor={dinero(s.costo_total)} />
              {ventas.length > 0 ? (
                <View style={{ borderTopWidth: 2, borderTopColor: tema.tinta, paddingTop: 8 }}>
                  <Cuenta
                    total
                    nombre={saldo >= 0 ? 'Ganancia hasta hoy' : 'Pérdida hasta hoy'}
                    valor={dinero(Math.abs(saldo))}
                  />
                </View>
              ) : null}
            </View>
          </Seccion>
        ) : null}
        {ventas.length > 0 ? (
          <Seccion titulo="Ventas">
            <View>
              {ventas.map((v, i) => (
                <Renglon
                  key={v.id}
                  primero={i === 0}
                  onPress={() => router.push({ pathname: '/venta', params: { id: v.id } })}>
                  <Cuenta nombre={fechaCorta(v.fecha)} valor={dinero(v.valor)} />
                  {v.cantidad != null || v.comprador ? (
                    <Texto v="suave">
                      {[v.cantidad != null ? medida(v.cantidad, v.unidad) : null, v.comprador]
                        .filter(Boolean)
                        .join(' a ')}
                    </Texto>
                  ) : null}
                </Renglon>
              ))}
            </View>
          </Seccion>
        ) : null}
        <Seccion titulo="Historial">
          {actividades.length === 0 ? <Texto>Sin actividades aún.</Texto> : null}
          <Diario actividades={actividades} />
        </Seccion>
        <Seccion titulo="Datos de la siembra">
          <Texto>
            Se sembró el {fechaSola(s.fecha_siembra)}.
            {primeraCosecha
              ? ` La primera cosecha fue a los ${diasEntre(s.fecha_siembra, primeraCosecha)} días.`
              : s.dias_cosecha && !s.fecha_fin
                ? ` Cosecha aproximada desde el ${fechaSola(sumarDias(s.fecha_siembra, s.dias_cosecha))}.`
                : ''}
          </Texto>
          {s.notas ? <Texto>{s.notas}</Texto> : null}
          <Boton
            tipo="secundario"
            titulo="Editar siembra"
            onPress={() => router.push({ pathname: '/siembra-form', params: { id: s.id } })}
          />
          <Boton
            tipo="secundario"
            titulo={s.fecha_fin ? 'Volver a activar' : 'Terminar siembra'}
            onPress={() => void cambiarFin()}
          />
          <Boton tipo="peligro" titulo="Eliminar siembra" onPress={() => void eliminar()} />
        </Seccion>
      </Hoja>
    </>
  );
}
