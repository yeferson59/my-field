import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Boton, Cuenta, Renglon, Texto } from '@/components/ui';
import type { LluviaMedida } from '@/db/repositorio';
import { fechaCorta, FIJO, numero } from '@/lib/formato';

const PRIMERAS = 4;

/** Las últimas medidas del lote. Tocar una permite corregirla. */
export function LluviasMedidas({ loteId, medidas }: { loteId: string; medidas: LluviaMedida[] }) {
  const router = useRouter();
  const [todas, setTodas] = useState(false);
  const visibles = todas ? medidas : medidas.slice(0, PRIMERAS);
  return (
    <View style={{ gap: 12 }}>
      {medidas.length === 0 ? (
        <Texto>Anota lo que marque tu pluviómetro y compáralo con lo normal de cada mes.</Texto>
      ) : (
        <View>
          {visibles.map((m, i) => (
            <Renglon
              key={m.id}
              primero={i === 0}
              onPress={() => router.push({ pathname: '/lluvia', params: { id: m.id } })}>
              <Cuenta nombre={fechaCorta(m.fecha)} valor={`${numero(m.mm)}${FIJO}mm`} />
            </Renglon>
          ))}
        </View>
      )}
      <Boton
        tipo="secundario"
        titulo="Anotar lluvia"
        onPress={() => router.push({ pathname: '/lluvia', params: { loteId } })}
      />
      {medidas.length > PRIMERAS ? (
        <Boton
          tipo="secundario"
          titulo={todas ? 'Ver menos' : `Ver las ${medidas.length} medidas`}
          onPress={() => setTodas(!todas)}
        />
      ) : null}
    </View>
  );
}
