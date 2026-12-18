import { useRouter } from 'expo-router';
import { openDatabaseAsync, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useState } from 'react';
import { Linking } from 'react-native';

import { Boton, Pantalla, Seccion, Texto } from '@/components/ui';
import { fusionarCopia } from '@/db/copia';
import { guardarAjuste, leerAjuste } from '@/db/repositorio';
import { useConsulta } from '@/hooks/use-consulta';
import { avisar, confirmar } from '@/lib/avisos';
import { elegirCopia, exportarCopia, restaurarFoto } from '@/lib/copia-archivo';
import { aFechaISO, fechaCorta } from '@/lib/formato';
import { estadoAvisos, pedirAvisos, programarAvisos } from '@/lib/recordatorios';

const ULTIMA_COPIA = 'ultima_copia';

const cargar = async (db: SQLiteDatabase) => ({
  ultima: await leerAjuste(db, ULTIMA_COPIA),
  avisos: await estadoAvisos(),
});

const TEXTO_AVISOS = {
  activos: 'Activados. A las 6 de la mañana te aviso lo que toca ese día, aunque no haya internet.',
  'por-pedir': 'Actívalos para que el teléfono te avise lo que toca cada día.',
  bloqueados: 'Están apagados en los ajustes del teléfono.',
  'no-disponibles': 'Los avisos solo funcionan en el teléfono.',
} as const;

export default function Mas() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { datos, recargar } = useConsulta(cargar);
  const [ocupado, setOcupado] = useState<'copia' | 'restaurar' | null>(null);

  const ejecutar = async (
    cual: 'copia' | 'restaurar',
    error: string,
    accion: () => Promise<void>
  ) => {
    setOcupado(cual);
    try {
      await accion();
    } catch (e) {
      avisar(error, e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  };

  const crear = () =>
    ejecutar('copia', 'No se pudo crear la copia', async () => {
      const { faltantes } = await exportarCopia(db);
      await guardarAjuste(db, ULTIMA_COPIA, aFechaISO(new Date()));
      await recargar();
      if (faltantes > 0) {
        avisar('Copia creada con fotos faltantes', `No se encontraron ${faltantes} fotos.`);
      }
    });

  const restaurar = () =>
    ejecutar('restaurar', 'No se pudo restaurar', async () => {
      const abierta = await elegirCopia();
      if (!abierta) return;
      try {
        const { copia, fotos } = abierta;
        const n = (tabla: string) =>
          (copia.tablas[tabla] ?? []).filter((f) => !f.eliminado_en).length;
        const seguir = await confirmar(
          `Copia del ${fechaCorta(aFechaISO(new Date(copia.creada_en)))}`,
          `Tiene ${n('siembras')} siembras, ${n('actividades')} actividades y ${fotos.length} fotos. ` +
            'Se suma a lo que hay en este teléfono, sin borrar nada.',
          'Restaurar'
        );
        if (!seguir) return;
        // Primero las fotos: si algo falla, la base queda como estaba.
        for (const f of fotos) await restaurarFoto(f.archivo, f.leer);
        const temporal = await openDatabaseAsync(':memory:', { useNewConnection: true });
        try {
          await fusionarCopia(db, temporal, copia);
        } finally {
          await temporal.closeAsync();
        }
        avisar('Listo', 'La copia quedó restaurada.');
      } finally {
        abierta.cerrar();
      }
    });

  const activarAvisos = async () => {
    if (datos?.avisos === 'bloqueados') {
      await Linking.openSettings();
      return;
    }
    await pedirAvisos();
    await programarAvisos(db);
    await recargar();
  };

  return (
    <Pantalla titulo="Más">
      <Seccion titulo="Cuentas">
        <Texto>Cuánto has gastado y vendido, y qué siembra te rindió más.</Texto>
        <Boton tipo="secundario" titulo="Ver cuentas" onPress={() => router.push('/cuentas')} />
      </Seccion>
      <Seccion titulo="Copia de seguridad">
        <Texto>
          Tus datos solo están en este teléfono. Guarda una copia en Archivos, en una memoria USB o
          envíatela cuando haya señal.
        </Texto>
        <Texto v="suave">
          {datos?.ultima ? `Última copia creada: ${fechaCorta(datos.ultima)}` : 'Aún no has creado ninguna copia.'}
        </Texto>
        <Boton
          titulo={ocupado === 'copia' ? 'Creando…' : 'Crear copia'}
          disabled={ocupado !== null}
          onPress={() => void crear()}
        />
        <Boton
          tipo="secundario"
          titulo={ocupado === 'restaurar' ? 'Restaurando…' : 'Restaurar una copia'}
          disabled={ocupado !== null}
          onPress={() => void restaurar()}
        />
      </Seccion>
      {datos ? (
        <Seccion titulo="Avisos">
          <Texto>{TEXTO_AVISOS[datos.avisos]}</Texto>
          {datos.avisos === 'por-pedir' || datos.avisos === 'bloqueados' ? (
            <Boton
              tipo="secundario"
              titulo={datos.avisos === 'bloqueados' ? 'Abrir ajustes' : 'Activar avisos'}
              onPress={() => void activarAvisos()}
            />
          ) : null}
        </Seccion>
      ) : null}
    </Pantalla>
  );
}
