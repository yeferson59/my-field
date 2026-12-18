import { Stack, useRouter } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { IconoActividad, MuestraCultivo } from '@/components/icono';
import { Cuenta, Hoja, Opciones, Renglon, Seccion, Texto } from '@/components/ui';
import { listarCosechado, listarLotes, listarMovimientos, listarSiembras } from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { tipoDe } from '@/lib/catalogo';
import { compararCosechas, resumirCuentas, type Resultado } from '@/lib/cuentas';
import { dinero, fechaSola, FIJO, numero } from '@/lib/formato';
import { useTema } from '@/lib/tema';

const TODOS = 'todos';

const cargar = async (db: SQLiteDatabase) => ({
  movimientos: await listarMovimientos(db),
  cosechas: compararCosechas(
    await listarSiembras(db),
    await listarLotes(db),
    await listarCosechado(db)
  ),
});

export default function Cuentas() {
  const tema = useTema();
  const { datos } = useConsulta(cargar);
  const [elegido, setElegido] = useState<string | null>(null);
  const titulo = <Stack.Screen options={{ title: 'Cuentas' }} />;
  if (!datos) return titulo;

  const { movimientos, cosechas } = datos;
  const anios = [...new Set(movimientos.map((m) => m.anio))].sort().reverse();
  const anio = elegido ?? anios[0];
  const { gastado, vendido, gastos } = resumirCuentas(movimientos, anio === TODOS ? null : anio);
  const saldo = vendido - gastado;
  return (
    <>
      {titulo}
      <Hoja>
        {movimientos.length === 0 && cosechas.length === 0 ? (
          <Texto>
            Aquí verás en qué se va la plata y qué siembra rinde más. Anota el costo de lo que haces, lo
            que cosechas y lo que vendes.
          </Texto>
        ) : null}
        {movimientos.length > 0 ? (
          <>
            <Seccion titulo={anio === TODOS ? 'Todos los años' : `Año ${anio}`}>
              {anios.length > 1 ? (
                <Opciones
                  opciones={[
                    ...anios.map((a) => ({ id: a, nombre: a })),
                    { id: TODOS, nombre: 'Todos' },
                  ]}
                  valor={anio}
                  onCambio={setElegido}
                />
              ) : null}
              <View style={{ gap: 6 }}>
                <Cuenta nombre="Vendido" valor={dinero(vendido)} />
                <Cuenta nombre="Gastado" valor={dinero(gastado)} />
                <View style={[estilos.total, { borderTopColor: tema.tinta }]}>
                  <Cuenta
                    total
                    nombre={saldo >= 0 ? 'Ganancia' : 'Pérdida'}
                    valor={dinero(Math.abs(saldo))}
                  />
                </View>
              </View>
            </Seccion>
            {gastos.length > 0 ? (
              <Seccion titulo="En qué gastaste">
                <View style={{ gap: 14 }}>
                  {gastos.map((g) => (
                    <View key={g.tipo} style={estilos.fila}>
                      <IconoActividad tipo={g.tipo} />
                      <View style={{ flex: 1, gap: 4 }}>
                        <Cuenta nombre={tipoDe(g.tipo).nombre} valor={dinero(g.valor)} />
                        {gastos.length > 1 ? <Barra parte={g.valor / gastos[0].valor} /> : null}
                      </View>
                    </View>
                  ))}
                </View>
              </Seccion>
            ) : null}
          </>
        ) : null}
        {cosechas.length > 0 ? (
          <Seccion titulo="Cosechas por cultivo">
            {cosechas.map((c) => (
              <Grupo key={c.cultivo} cultivo={c.cultivo} resultados={c.resultados} />
            ))}
            <Texto v="suave">
              Lo de cada hectárea sale del área de todo el lote. No se calcula si dos siembras
              compartieron el lote o si le falta el área.
            </Texto>
          </Seccion>
        ) : null}
      </Hoja>
    </>
  );
}

const medida = ({ cantidad, unidad }: { cantidad: number; unidad: string | null }) =>
  [numero(cantidad), unidad].filter(Boolean).join(FIJO);

function Grupo({ cultivo, resultados }: { cultivo: string; resultados: Resultado[] }) {
  const router = useRouter();
  // Solo se comparan con barras las que se midieron en la misma unidad; la primera es la que más rindió.
  const mayor = resultados[0].porHectarea;
  const comparables = resultados.filter((r) => mayor && r.porHectarea?.unidad === mayor.unidad);
  return (
    <View>
      <View style={estilos.fila}>
        <MuestraCultivo cultivo={cultivo} tamano={44} />
        <Texto v="fuerte">{cultivo}</Texto>
      </View>
      {resultados.map((r, i) => {
        const { siembra: s, cosechado, porHectarea } = r;
        const saldo = s.venta_total - s.costo_total;
        return (
          <Renglon
            key={s.id}
            primero={i === 0}
            onPress={() => router.push({ pathname: '/siembra/[id]', params: { id: s.id } })}>
            <View style={{ gap: 4 }}>
              <Cuenta
                nombre={[s.lote_nombre, s.variedad].filter(Boolean).join(', ')}
                valor={
                  porHectarea
                    ? `${medida({ ...porHectarea, cantidad: Math.round(porHectarea.cantidad) })} por hectárea`
                    : cosechado.map(medida).join(' y ')
                }
              />
              {porHectarea && mayor && comparables.length > 1 && comparables.includes(r) ? (
                <Barra parte={porHectarea.cantidad / mayor.cantidad} />
              ) : null}
              <Texto v="suave">
                {[
                  `Sembrado el ${fechaSola(s.fecha_siembra)}${s.fecha_fin ? '' : ', sigue en el campo'}`,
                  porHectarea ? `Cosecha de ${medida(cosechado[0])}` : null,
                  s.venta_total > 0 || s.costo_total > 0
                    ? `${saldo >= 0 ? 'Ganancia' : 'Pérdida'} de ${dinero(Math.abs(saldo))}`
                    : null,
                ]
                  .filter(Boolean)
                  .join('. ')}
              </Texto>
            </View>
          </Renglon>
        );
      })}
    </View>
  );
}

/** Compara a simple vista; el valor exacto siempre está escrito encima. */
function Barra({ parte }: { parte: number }) {
  const tema = useTema();
  return (
    <View
      accessible={false}
      aria-hidden
      style={[estilos.barra, { width: `${Math.max(1, parte * 100)}%`, backgroundColor: tema.hoja }]}
    />
  );
}

const estilos = StyleSheet.create({
  total: { borderTopWidth: 2, paddingTop: 8 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  barra: { height: 10, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
});
