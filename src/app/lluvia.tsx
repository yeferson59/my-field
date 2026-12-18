import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';

import { CampoFecha } from '@/components/campo-fecha';
import { Boton, Campo, Etiqueta, Hoja, Opciones, Texto } from '@/components/ui';
import {
  eliminarLluvia,
  guardarLluvia,
  listarLluvias,
  listarLotes,
  obtenerLluvia,
  type LluviaMedida,
  type Lote,
} from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { useFormulario } from '@/hooks/use-formulario';
import { avisar, confirmar } from '@/lib/avisos';
import { aFechaISO, leerNumero } from '@/lib/formato';

/** Más que esto en un día casi siempre es un error al escribir. */
const MM_MAXIMOS = 500;

export default function PantallaLluvia() {
  const { id, loteId } = useLocalSearchParams<{ id?: string; loteId?: string }>();
  const cargar = useCallback(
    async (db: SQLiteDatabase) => ({
      medida: id ? await obtenerLluvia(db, id) : null,
      lotes: await listarLotes(db),
      // El pluviómetro suele estar siempre en el mismo lote.
      ultimo: (await listarLluvias(db, { limite: 1 }))[0]?.lote_id,
    }),
    [id]
  );
  const { datos } = useConsulta(cargar);
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar lluvia' : 'Anotar lluvia' }} />
      {datos ? (
        <Formulario
          medida={datos.medida}
          lotes={datos.lotes}
          loteId={loteId ?? datos.ultimo ?? (datos.lotes.length === 1 ? datos.lotes[0].id : null)}
        />
      ) : null}
    </>
  );
}

function Formulario({
  medida,
  lotes,
  loteId,
}: {
  medida: LluviaMedida | null;
  lotes: Lote[];
  loteId: string | null;
}) {
  const db = useSQLiteContext();
  const [id] = useState(() => medida?.id ?? randomUUID());
  const {
    valores: v,
    cambiar,
    terminar,
    guardando,
  } = useFormulario({
    loteId: medida?.lote_id ?? loteId,
    mm: medida ? String(medida.mm).replace('.', ',') : '',
    fecha: medida?.fecha ?? aFechaISO(new Date()),
  });
  const lote = lotes.find((l) => l.id === v.loteId);

  const guardar = () =>
    terminar(async () => {
      const mm = leerNumero(v.mm);
      if (!lote) {
        avisar('Falta el lote', 'Elige dónde mediste la lluvia.');
        return false;
      }
      if (mm === null || mm > MM_MAXIMOS) {
        avisar(
          'Revisa los milímetros',
          `Escribe un número de 0 a ${MM_MAXIMOS}, por ejemplo 12,5.`
        );
        return false;
      }
      await guardarLluvia(db, { id, lote_id: lote.id, fecha: v.fecha, mm });
    });

  const eliminar = async () => {
    if (!(await confirmar('¿Eliminar esta medida?', 'No podrás deshacerlo.', 'Eliminar'))) return;
    await terminar(() => eliminarLluvia(db, id));
  };

  return (
    <Hoja>
      {lotes.length > 1 ? (
        <Etiqueta texto="Lote">
          <Opciones
            opciones={lotes}
            valor={v.loteId}
            onCambio={(elegido) => cambiar({ loteId: elegido })}
          />
        </Etiqueta>
      ) : lote ? (
        <Texto v="subtitulo">{lote.nombre}</Texto>
      ) : null}
      <Campo
        etiqueta="Milímetros"
        placeholder="12,5"
        keyboardType="decimal-pad"
        value={v.mm}
        ayuda="¿Sin pluviómetro? Deja al aire libre un tarro de paredes rectas y mide con una regla la altura del agua: un milímetro de agua es un milímetro de lluvia."
        onChangeText={(mm) => cambiar({ mm })}
      />
      <CampoFecha etiqueta="Fecha" valor={v.fecha} onCambio={(fecha) => cambiar({ fecha })} />
      <Boton titulo="Guardar lluvia" disabled={guardando} onPress={() => void guardar()} />
      {medida ? (
        <Boton
          tipo="peligro"
          titulo="Eliminar medida"
          disabled={guardando}
          onPress={() => void eliminar()}
        />
      ) : null}
    </Hoja>
  );
}
