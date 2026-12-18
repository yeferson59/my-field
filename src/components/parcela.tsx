import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { IconoCultivo } from '@/components/icono';
import { Loma } from '@/components/loma';
import { Surco } from '@/components/surco';
import { Texto } from '@/components/ui';
import type { SiembraResumen, TareaResumen } from '@/db/repositorio';
import { aFechaISO } from '@/lib/formato';
import { avisoEspera, edadSiembra, faltaCosecha } from '@/lib/siembra';
import { useTema } from '@/lib/tema';

/** Una siembra como terreno: el color de su cultivo, el surco y la tierra debajo. */
function Terreno({
  siembra,
  tareas,
  children,
}: {
  siembra: SiembraResumen;
  tareas: TareaResumen[];
  children: ReactNode;
}) {
  const tema = useTema();
  return (
    <>
      {children}
      <Surco siembra={siembra} tareas={tareas} />
      {/* Tierra de sobra: la loma siguiente se monta encima. */}
      <View style={{ height: 40, backgroundColor: tema.tierra }} />
    </>
  );
}

const mismas = (tareas: TareaResumen[], s: SiembraResumen) =>
  tareas.filter((t) => t.siembra_id === s.id);

/** En Inicio: tocarla abre la siembra. */
export function Parcela({
  siembra: s,
  tareas,
  orden,
}: {
  siembra: SiembraResumen;
  tareas: TareaResumen[];
  orden: number;
}) {
  const router = useRouter();
  const tema = useTema();
  const color = tema.parcela(s.cultivo);
  const hoy = aFechaISO(new Date());
  const espera = avisoEspera(s, hoy);
  const estado = [edadSiembra(s, hoy), faltaCosecha(s, hoy), espera].filter(Boolean).join('. ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${s.cultivo} en ${s.lote_nombre}, ${estado}`}
      onPress={() => router.push({ pathname: '/siembra/[id]', params: { id: s.id } })}
      style={{ backgroundColor: color }}>
      {({ pressed }) => (
        <>
          <Loma color={color} forma={orden} />
          <Terreno siembra={s} tareas={mismas(tareas, s)}>
            <View style={[estilos.cabeza, pressed && { opacity: 0.55 }]}>
              <IconoCultivo cultivo={s.cultivo} tamano={56} />
              <View style={{ flex: 1 }}>
                <Texto v="titulo" accessibilityRole="text">
                  {[s.cultivo, s.variedad].filter(Boolean).join(' ')}
                </Texto>
                <Texto>{s.lote_nombre}</Texto>
                {espera ? <Texto v="fuerte">{espera}</Texto> : null}
              </View>
            </View>
          </Terreno>
        </>
      )}
    </Pressable>
  );
}

/** Encabezado de la pantalla de una siembra. */
export function PortadaSiembra({
  siembra: s,
  tareas,
}: {
  siembra: SiembraResumen;
  tareas: TareaResumen[];
}) {
  return (
    <Terreno siembra={s} tareas={tareas}>
      <View style={[estilos.cabeza, { paddingTop: 4 }]}>
        <IconoCultivo cultivo={s.cultivo} tamano={84} />
        <View style={{ flex: 1 }}>
          <Texto v="gigante">{s.cultivo}</Texto>
          <Texto>{s.variedad ? `${s.variedad}, en ${s.lote_nombre}` : s.lote_nombre}</Texto>
        </View>
      </View>
    </Terreno>
  );
}

const estilos = StyleSheet.create({
  cabeza: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 6,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
});
