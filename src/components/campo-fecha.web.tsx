import { Campo } from '@/components/ui';

type Props = {
  etiqueta: string;
  valor: string;
  onCambio: (iso: string) => void;
  /** Los recordatorios van hacia adelante; lo ya hecho, hacia atrás. */
  futura?: boolean;
};

// El selector nativo no existe en web; aquí basta con escribir la fecha.
export function CampoFecha({ etiqueta, valor, onCambio }: Props) {
  return (
    <Campo
      etiqueta={etiqueta}
      defaultValue={valor}
      onChangeText={(t) => /^\d{4}-\d{2}-\d{2}$/.test(t) && onCambio(t)}
    />
  );
}
