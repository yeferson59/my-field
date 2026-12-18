import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { TemperaturaLote } from '@/components/clima-lote';
import { Medidor } from '@/components/medidor';
import { PlanoLote } from '@/components/plano-lote';
import { Boton, Campo, Etiqueta, Hoja, Opciones, Texto } from '@/components/ui';
import {
  guardarLote,
  listarLotes,
  obtenerLote,
  type Lote,
  type UnidadArea,
} from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { useFormulario } from '@/hooks/use-formulario';
import { avisar } from '@/lib/avisos';
import { REGIONES, temperaturaPorAltura } from '@/lib/clima';
import { FIJO, leerDinero, leerNumero, numero } from '@/lib/formato';
import { leerContorno, medir, type Contorno } from '@/lib/terreno';
import { useTema } from '@/lib/tema';
import { ubicacionActual } from '@/lib/ubicacion';

const UNIDADES: { id: UnidadArea; nombre: string }[] = [
  { id: 'ha', nombre: 'Hectáreas' },
  { id: 'm²', nombre: 'Metros²' },
];

const OPCIONES_REGION = REGIONES.map((r) => ({ id: r.id as string, nombre: r.nombre }));

/** En metros nadie escribe decimales: "2.500" son dos mil quinientos. En hectáreas, "2.5" es dos y medio. */
const leerArea = (texto: string, unidad: UnidadArea) =>
  unidad === 'm²' ? leerDinero(texto) : leerNumero(texto);

/** `medir`: abre de una vez la medición con el GPS. */
export default function PantallaLote() {
  const { id, medir: conGps } = useLocalSearchParams<{ id?: string; medir?: string }>();
  const cargar = useCallback(
    async (db: SQLiteDatabase) => ({
      lote: id ? await obtenerLote(db, id) : null,
      // Lo normal es que los lotes queden en la misma región: se propone la de otro.
      region: (await listarLotes(db)).find((l) => l.region)?.region ?? null,
    }),
    [id]
  );
  const { datos } = useConsulta(cargar);
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Editar lote' : 'Nuevo lote' }} />
      {datos ? <Formulario lote={datos.lote} regionUsada={datos.region} conGps={conGps === '1'} /> : null}
    </>
  );
}

function Formulario({
  lote,
  regionUsada,
  conGps,
}: {
  lote: Lote | null;
  regionUsada: string | null;
  conGps: boolean;
}) {
  const db = useSQLiteContext();
  const tema = useTema();
  const [id] = useState(() => lote?.id ?? randomUUID());
  const [buscando, setBuscando] = useState(false);
  const [midiendo, setMidiendo] = useState(conGps);
  const {
    valores: v,
    cambiar,
    terminar,
    guardando,
  } = useFormulario({
    nombre: lote?.nombre ?? '',
    area: lote?.area != null ? String(lote.area).replace('.', ',') : '',
    unidad: lote?.unidad_area ?? ('ha' as UnidadArea),
    punto: lote?.lat != null && lote.lon != null ? { lat: lote.lat, lon: lote.lon } : null,
    altura: lote?.altura != null ? numero(Math.round(lote.altura)) : '',
    region: lote?.region ?? regionUsada,
    contorno: leerContorno(lote?.contorno ?? null) as Contorno | null,
    /** Solo se sabe al terminar de medir. */
    margen: null as number | null,
    notas: lote?.notas ?? '',
  });
  const altura = leerDinero(v.altura);
  const clima = temperaturaPorAltura(altura, v.region);
  // Del GPS sale con un error de varios metros: se muestra de diez en diez.
  const alturaLeida = (metros: number | null) =>
    metros === null ? {} : { altura: numero(Math.max(0, Math.round(metros / 10) * 10)) };

  const guardar = () =>
    terminar(async () => {
      const area = leerArea(v.area, v.unidad);
      if (!v.nombre.trim()) {
        avisar('Falta el nombre', 'Ponle un nombre para reconocerlo, como "La loma".');
        return false;
      }
      if (v.area.trim() && area === null) {
        avisar('Revisa el área', 'Escribe solo el número, por ejemplo 1,5.');
        return false;
      }
      if (v.altura.trim() && altura === null) {
        avisar('Revisa la altura', 'Escribe solo los metros, por ejemplo 1.500.');
        return false;
      }
      await guardarLote(db, {
        id,
        nombre: v.nombre.trim(),
        area,
        unidad_area: v.unidad,
        lat: v.punto?.lat ?? null,
        lon: v.punto?.lon ?? null,
        altura,
        contorno: v.contorno ? JSON.stringify(v.contorno) : null,
        region: altura === null ? null : v.region,
        notas: v.notas.trim() || null,
      });
    });

  const ubicar = async () => {
    setBuscando(true);
    try {
      const r = await ubicacionActual();
      if (r === 'sin-permiso') {
        avisar('Sin permiso de ubicación', 'Actívalo en los ajustes del teléfono.');
      } else if (r === 'sin-senal') {
        avisar('No se encontró el GPS', 'Sal a cielo abierto e inténtalo de nuevo.');
      } else cambiar({ punto: { lat: r.lat, lon: r.lon }, ...alturaLeida(r.altura) });
    } catch (error) {
      avisar('No se pudo ubicar', error instanceof Error ? error.message : String(error));
    } finally {
      setBuscando(false);
    }
  };

  return (
    <Hoja>
      {midiendo ? (
        <Medidor
          onCancelar={() => setMidiendo(false)}
          onListo={(m) => {
            setMidiendo(false);
            cambiar({
              contorno: m.contorno,
              margen: m.margen,
              punto: { lat: m.lat, lon: m.lon },
              area: String(m.area).replace('.', ','),
              unidad: m.unidad,
              ...alturaLeida(m.altura),
            });
          }}
        />
      ) : null}
      <Campo
        etiqueta="Nombre"
        placeholder="La loma"
        value={v.nombre}
        onChangeText={(nombre) => cambiar({ nombre })}
      />
      <Etiqueta texto="Medida del lote">
        {v.contorno ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <PlanoLote detalle contorno={v.contorno} relleno={tema.parcela('')} tamano={150} />
            <View style={{ flex: 1, gap: 4 }}>
              <Texto>
                {v.contorno.length} esquinas, {numero(Math.round(medir(v.contorno).perimetro))}
                {FIJO}m de borde
              </Texto>
              {v.margen !== null ? (
                <Texto v="suave">
                  El área puede variar un {Math.max(1, Math.round(v.margen * 100))}
                  {FIJO}%.
                  {v.margen > 0.1 ? ' El lote es pequeño para el GPS: con cinta sale mejor.' : ''}
                </Texto>
              ) : null}
            </View>
          </View>
        ) : (
          <Texto v="suave">
            Camina hasta cada esquina y márcala. Funciona sin internet y calcula el área y la
            altura.
          </Texto>
        )}
        <Boton
          tipo="secundario"
          titulo={v.contorno ? 'Medir de nuevo' : 'Medir con el GPS'}
          onPress={() => setMidiendo(true)}
        />
      </Etiqueta>
      <Campo
        etiqueta="Área (opcional)"
        placeholder="1,5"
        keyboardType="decimal-pad"
        value={v.area}
        onChangeText={(area) => cambiar({ area })}
      />
      <Opciones opciones={UNIDADES} valor={v.unidad} onCambio={(unidad) => cambiar({ unidad })} />
      <Etiqueta texto="Ubicación (opcional)">
        {v.punto ? (
          <Texto>
            {v.punto.lat.toFixed(5)}, {v.punto.lon.toFixed(5)}
          </Texto>
        ) : (
          <Texto v="suave">
            Si no lo vas a medir, párate en el lote y toca el botón. También anota la altura, sin
            internet.
          </Texto>
        )}
        <Boton
          tipo="secundario"
          titulo={buscando ? 'Buscando…' : v.punto ? 'Actualizar ubicación' : 'Usar mi ubicación'}
          disabled={buscando}
          onPress={() => void ubicar()}
        />
      </Etiqueta>
      <Campo
        etiqueta="Altura sobre el nivel del mar, en metros (opcional)"
        placeholder="1.500"
        keyboardType="number-pad"
        value={v.altura}
        onChangeText={(nueva) => cambiar({ altura: nueva })}
      />
      {altura !== null ? (
        <Etiqueta texto="Región de Colombia">
          <Opciones
            opciones={OPCIONES_REGION}
            valor={v.region}
            onCambio={(region) => cambiar({ region })}
          />
          {clima ? (
            <View style={{ paddingTop: 8 }}>
              <TemperaturaLote clima={clima} />
            </View>
          ) : (
            <Texto v="suave">
              {v.region
                ? 'El estudio de Cenicafé no tiene datos para esa altura en esta región.'
                : 'Elígela para calcular la temperatura: a la misma altura, no en todas hace igual.'}
            </Texto>
          )}
        </Etiqueta>
      ) : null}
      <Campo
        etiqueta="Notas (opcional)"
        multiline
        value={v.notas}
        onChangeText={(notas) => cambiar({ notas })}
      />
      <Boton titulo="Guardar lote" disabled={guardando} onPress={() => void guardar()} />
    </Hoja>
  );
}
