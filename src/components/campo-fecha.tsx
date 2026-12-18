import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { Boton, Etiqueta } from '@/components/ui';
import { aFechaISO, desdeFechaISO, fechaCorta } from '@/lib/formato';
import { useTema } from '@/lib/tema';

type Props = {
  etiqueta: string;
  valor: string;
  onCambio: (iso: string) => void;
  /** Los recordatorios van hacia adelante; lo ya hecho, hacia atrás. */
  futura?: boolean;
};

export function CampoFecha({ etiqueta, valor, onCambio, futura = false }: Props) {
  const tema = useTema();
  const [abierto, setAbierto] = useState(false);
  const enIphone = Platform.OS === 'ios';

  return (
    <Etiqueta texto={etiqueta}>
      {enIphone ? null : (
        <Boton tipo="secundario" titulo={fechaCorta(valor)} onPress={() => setAbierto(true)} />
      )}
      {enIphone || abierto ? (
        <View style={{ alignItems: 'flex-start' }}>
          <DateTimePicker
            value={desdeFechaISO(valor)}
            mode="date"
            display={enIphone ? 'compact' : 'default'}
            // Un recordatorio atrasado conserva su fecha hasta que se cambie.
            {...(futura
              ? { minimumDate: valor < aFechaISO(new Date()) ? undefined : new Date() }
              : { maximumDate: new Date() })}
            {...(enIphone ? { locale: 'es', accentColor: tema.hoja } : {})}
            onValueChange={(_, fecha) => {
              setAbierto(false);
              onCambio(aFechaISO(fecha));
            }}
            onDismiss={() => setAbierto(false)}
          />
        </View>
      ) : null}
    </Etiqueta>
  );
}
