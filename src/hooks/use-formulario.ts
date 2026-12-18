import { usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { avisar, confirmar } from '@/lib/avisos';

/** Estado de un formulario: pregunta antes de salir con cambios y evita guardar dos veces. */
export function useFormulario<T extends object>(inicial: T) {
  const router = useRouter();
  const [valores, setValores] = useState(inicial);
  const [sucio, setSucio] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [terminado, setTerminado] = useState(false);
  const ocupado = useRef(false);

  usePreventRemove(sucio && !terminado, ({ repeat }) => {
    if (ocupado.current) return; // está guardando: al terminar se cierra sola
    void confirmar('¿Salir sin guardar?', 'Se perderá lo que escribiste.', 'Salir').then(
      (salir) => {
        if (!salir) return;
        setSucio(false);
        repeat();
      }
    );
  });

  // Se cierra en un efecto para que el bloqueo de salida ya esté quitado.
  useEffect(() => {
    if (terminado) router.back();
  }, [terminado, router]);

  const cambiar = (cambios: Partial<T>) => {
    setSucio(true);
    setValores((v) => ({ ...v, ...cambios }));
  };

  /** Ejecuta la acción y, si sale bien, cierra la pantalla. `false` la deja abierta. */
  const terminar = async (accion: () => Promise<void | false>) => {
    if (ocupado.current) return;
    ocupado.current = true;
    setGuardando(true);
    try {
      if ((await accion()) !== false) {
        setTerminado(true);
        return; // sigue ocupado: la pantalla se está cerrando
      }
    } catch (error) {
      avisar('No se pudo guardar', error instanceof Error ? error.message : String(error));
    }
    ocupado.current = false;
    setGuardando(false);
  };

  return { valores, cambiar, terminar, guardando };
}
