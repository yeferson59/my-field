import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { MuestraCultivo } from '@/components/icono';
import { Boton, Pantalla, Renglon, Seccion, Texto } from '@/components/ui';
import { listarSiembras, type SiembraResumen } from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { aFechaISO, dinero } from '@/lib/formato';
import { edadSiembra, faltaCosecha } from '@/lib/siembra';

export default function Siembras() {
  const router = useRouter();
  const { datos } = useConsulta(listarSiembras);
  const grupos = [
    { titulo: 'En el campo', lista: datos?.filter((s) => !s.fecha_fin) ?? [] },
    { titulo: 'Terminadas', lista: datos?.filter((s) => s.fecha_fin) ?? [] },
  ];
  return (
    <Pantalla titulo="Siembras">
      <Boton titulo="Nueva siembra" onPress={() => router.push('/siembra-form')} />
      {datos?.length === 0 ? <Texto>Todavía no has registrado siembras.</Texto> : null}
      {grupos.map(({ titulo, lista }) =>
        lista.length > 0 ? (
          <Seccion key={titulo} titulo={titulo}>
            <View>
              {lista.map((s, i) => (
                <FilaSiembra key={s.id} siembra={s} primero={i === 0} />
              ))}
            </View>
          </Seccion>
        ) : null
      )}
    </Pantalla>
  );
}

function FilaSiembra({ siembra: s, primero }: { siembra: SiembraResumen; primero: boolean }) {
  const router = useRouter();
  const hoy = aFechaISO(new Date());
  const saldo = s.venta_total - s.costo_total;
  const cuentas =
    s.venta_total > 0
      ? `${saldo >= 0 ? 'Ganancia' : 'Pérdida'} ${dinero(Math.abs(saldo))}`
      : s.costo_total > 0
        ? `Gastado ${dinero(s.costo_total)}`
        : null;
  return (
    <Renglon
      primero={primero}
      onPress={() => router.push({ pathname: '/siembra/[id]', params: { id: s.id } })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <MuestraCultivo cultivo={s.cultivo} tamano={64} />
        <View style={{ flex: 1 }}>
          <Texto v="fuerte">{[s.cultivo, s.variedad].filter(Boolean).join(' ')}</Texto>
          <Texto v="suave">
            {s.lote_nombre}, {edadSiembra(s, hoy)}
          </Texto>
          <Texto v="suave">
            {[faltaCosecha(s, hoy), cuentas].filter(Boolean).join('. ')}
          </Texto>
        </View>
      </View>
    </Renglon>
  );
}
