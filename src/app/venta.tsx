import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';

import { CampoFecha } from '@/components/campo-fecha';
import { Boton, Campo, Hoja, Opciones, Texto } from '@/components/ui';
import {
  eliminarVenta,
  guardarVenta,
  obtenerSiembra,
  obtenerVenta,
  listarCosechado,
  type SiembraResumen,
  type Venta,
} from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { useFormulario } from '@/hooks/use-formulario';
import { avisar, confirmar } from '@/lib/avisos';
import { tipoDe } from '@/lib/catalogo';
import { aFechaISO, dinero, leerDinero, leerNumero, numero } from '@/lib/formato';

const UNIDADES = tipoDe('cosecha').unidades.map((u) => ({ id: u as string, nombre: u }));

export default function PantallaVenta() {
  const { id, siembraId } = useLocalSearchParams<{ id?: string; siembraId?: string }>();
  const cargar = useCallback(
    async (db: SQLiteDatabase) => {
      const venta = id ? await obtenerVenta(db, id) : null;
      const siembra = await obtenerSiembra(db, venta?.siembra_id ?? siembraId ?? '');
      const cosechado = siembra ? await listarCosechado(db, siembra.id) : [];
      return { venta, siembra, unidad: cosechado[0]?.unidad ?? null };
    },
    [id, siembraId]
  );
  const { datos } = useConsulta(cargar);
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar venta' : 'Nueva venta' }} />
      {!datos ? null : !datos.siembra || (id && !datos.venta) ? (
        <Hoja>
          <Texto>Esta venta ya no existe.</Texto>
        </Hoja>
      ) : (
        <Formulario venta={datos.venta} siembra={datos.siembra} unidad={datos.unidad} />
      )}
    </>
  );
}

function Formulario({
  venta,
  siembra,
  unidad,
}: {
  venta: Venta | null;
  siembra: SiembraResumen;
  unidad: string | null;
}) {
  const db = useSQLiteContext();
  const [id] = useState(() => venta?.id ?? randomUUID());
  const { valores: v, cambiar, terminar, guardando } = useFormulario({
    fecha: venta?.fecha ?? aFechaISO(new Date()),
    cantidad: venta?.cantidad != null ? String(venta.cantidad).replace('.', ',') : '',
    unidad: venta?.unidad ?? unidad ?? UNIDADES[0].id,
    valor: venta ? numero(venta.valor) : '',
    comprador: venta?.comprador ?? '',
    notas: venta?.notas ?? '',
  });
  const valor = leerDinero(v.valor);
  const cantidad = leerNumero(v.cantidad);

  const guardar = () =>
    terminar(async () => {
      if (valor === null) {
        avisar('Falta cuánto te pagaron', 'Escribe el total, por ejemplo 350.000.');
        return false;
      }
      if (v.cantidad.trim() && cantidad === null) {
        avisar('Revisa la cantidad', 'Escribe solo el número, por ejemplo 2,5.');
        return false;
      }
      await guardarVenta(db, {
        id,
        siembra_id: siembra.id,
        fecha: v.fecha,
        cantidad,
        unidad: cantidad === null ? null : v.unidad,
        valor,
        comprador: v.comprador.trim() || null,
        notas: v.notas.trim() || null,
      });
    });

  const eliminar = async () => {
    if (!(await confirmar('¿Eliminar esta venta?', 'No podrás deshacerlo.', 'Eliminar'))) return;
    await terminar(() => eliminarVenta(db, id));
  };

  const ayuda =
    valor === null
      ? undefined
      : cantidad
        ? `${dinero(valor)} en total, ${dinero(valor / cantidad)} por ${v.unidad === 'kg' ? 'kg' : v.unidad.replace(/s$/, '')}`
        : `Se guardará como ${dinero(valor)}`;

  return (
    <Hoja>
      <Texto v="subtitulo">
        {siembra.cultivo} en {siembra.lote_nombre}
      </Texto>
      <CampoFecha etiqueta="Fecha" valor={v.fecha} onCambio={(fecha) => cambiar({ fecha })} />
      <Campo
        etiqueta="Cantidad vendida (opcional)"
        keyboardType="decimal-pad"
        value={v.cantidad}
        onChangeText={(nueva) => cambiar({ cantidad: nueva })}
      />
      <Opciones opciones={UNIDADES} valor={v.unidad} onCambio={(u) => cambiar({ unidad: u })} />
      <Campo
        etiqueta="Total que te pagaron"
        keyboardType="decimal-pad"
        value={v.valor}
        ayuda={ayuda}
        onChangeText={(nuevo) => cambiar({ valor: nuevo })}
      />
      <Campo
        etiqueta="Comprador (opcional)"
        value={v.comprador}
        onChangeText={(comprador) => cambiar({ comprador })}
      />
      <Campo
        etiqueta="Notas (opcional)"
        multiline
        value={v.notas}
        onChangeText={(notas) => cambiar({ notas })}
      />
      <Boton titulo="Guardar venta" disabled={guardando} onPress={() => void guardar()} />
      {venta ? (
        <Boton
          tipo="peligro"
          titulo="Eliminar venta"
          disabled={guardando}
          onPress={() => void eliminar()}
        />
      ) : null}
    </Hoja>
  );
}
