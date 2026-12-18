import { useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Simbolo } from '@/components/icono';
import { Fondo, Loma } from '@/components/loma';
import { letra, useTema } from '@/lib/tema';

type Variante = 'gigante' | 'titulo' | 'subtitulo' | 'cuerpo' | 'fuerte' | 'suave' | 'pie';

export function Texto({ v = 'cuerpo', style, ...resto }: TextProps & { v?: Variante }) {
  const tema = useTema();
  const color = v === 'suave' ? tema.suave : tema.tinta;
  const esTitulo = v === 'gigante' || v === 'titulo' || v === 'subtitulo';
  return (
    <Text
      accessibilityRole={esTitulo ? 'header' : undefined}
      // Con la letra del teléfono muy grande, un título sin tope llenaría la pantalla.
      maxFontSizeMultiplier={esTitulo ? 1.4 : undefined}
      style={[{ color }, estilos[v], style]}
      {...resto}
    />
  );
}

/** Alto de la barra de pestañas del iPhone, que flota sobre el contenido. */
const BARRA_IPHONE = 84;

/** Espacio que hay que dejar libre en una pestaña: la hora arriba y la barra de pestañas abajo. */
export function useEspacios(): { arriba: number; abajo: number } {
  const { top, bottom } = useSafeAreaInsets();
  return Platform.select({
    // El ajuste automático está apagado en `(tabs)/_layout.tsx`.
    ios: { arriba: top + 16, abajo: Math.max(bottom, BARRA_IPHONE) },
    web: { arriba: 84, abajo: 0 }, // en web la barra flota arriba
    default: { arriba: top + 20, abajo: 0 }, // en Android el contenido ya termina sobre la barra
  });
}

/** Pestaña: título en el cielo y contenido sobre una loma. */
export function Pantalla({ titulo, children }: { titulo: string; children: ReactNode }) {
  const tema = useTema();
  const { arriba, abajo } = useEspacios();
  return (
    <ScrollView style={{ backgroundColor: tema.cielo }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={[estilos.ancho, { paddingTop: arriba, paddingBottom: 48 }]}>
        <Texto v="gigante">{titulo}</Texto>
      </View>
      <View style={{ flexGrow: 1, backgroundColor: tema.fondo }}>
        <Loma color={tema.fondo} />
        <View style={[estilos.ancho, estilos.contenido, { paddingBottom: abajo + 32 }]}>
          {children}
        </View>
        <Fondo color={tema.fondo} />
      </View>
    </ScrollView>
  );
}

/** Pantalla con encabezado de navegación. `portada` va de borde a borde, encima del contenido. */
export function Hoja({
  children,
  portada,
  color,
}: {
  children: ReactNode;
  portada?: ReactNode;
  color?: string;
}) {
  const tema = useTema();
  const { bottom } = useSafeAreaInsets();
  const lista = (
    <ScrollView
      style={{ backgroundColor: color ?? tema.fondo }}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ flexGrow: 1 }}>
      {portada}
      <View style={{ flexGrow: 1, backgroundColor: tema.fondo }}>
        {portada ? <Loma color={tema.fondo} forma={1} /> : null}
        <View style={[estilos.ancho, estilos.contenido, { paddingBottom: bottom + 32 }]}>
          {children}
        </View>
        <Fondo color={tema.fondo} />
      </View>
    </ScrollView>
  );
  // En iPhone la lista va en la raíz: así el sistema la acomoda con el encabezado y el teclado.
  if (Platform.OS !== 'android') return lista;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: tema.fondo }} behavior="height">
      {lista}
    </KeyboardAvoidingView>
  );
}

/** El primario se hunde al tocarlo: se siente aunque el sol no deje ver bien la pantalla. */
export function Boton({
  titulo,
  onPress,
  tipo = 'primario',
  disabled = false,
  flex,
}: {
  titulo: string;
  onPress: () => void;
  /** `velo`: secundario sobre el cielo, una parcela o la tierra. */
  tipo?: 'primario' | 'secundario' | 'velo' | 'peligro';
  disabled?: boolean;
  flex?: number;
}) {
  const tema = useTema();
  const fondo = {
    primario: tema.accion,
    secundario: tema.relleno,
    velo: tema.velo,
    peligro: 'transparent',
  }[tipo];
  const color = { primario: tema.sobreAccion, secundario: tema.tinta, velo: tema.tinta, peligro: tema.peligro }[tipo];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        estilos.boton,
        flex !== undefined && { flex },
        { backgroundColor: fondo },
        tipo === 'primario' && [estilos.relieve, { borderBottomColor: tema.accionBorde }],
        pressed && (tipo === 'primario' ? estilos.hundido : { opacity: 0.6 }),
        disabled && { opacity: 0.5 },
      ]}>
      <Text style={[estilos.botonTexto, { color }]}>{titulo}</Text>
    </Pressable>
  );
}

/** Dos botones lado a lado. */
export function Fila({ children }: { children: ReactNode }) {
  return <View style={estilos.fila}>{children}</View>;
}

export function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <View style={{ gap: 12 }}>
      <Texto v="subtitulo">{titulo}</Texto>
      {children}
    </View>
  );
}

/** Filas separadas por una línea, sin caja alrededor. */
export function Renglon({
  children,
  primero = false,
  onPress,
  etiqueta,
}: {
  children: ReactNode;
  primero?: boolean;
  onPress?: () => void;
  etiqueta?: string;
}) {
  const tema = useTema();
  const estilo: StyleProp<ViewStyle> = [
    estilos.renglon,
    !primero && { borderTopWidth: 1, borderTopColor: tema.linea },
  ];
  if (!onPress) return <View style={estilo}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      onPress={onPress}
      style={({ pressed }) => [estilo, pressed && { opacity: 0.55 }]}>
      {children}
    </Pressable>
  );
}

export function Etiqueta({ texto, children }: { texto: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Texto v="fuerte">{texto}</Texto>
      {children}
    </View>
  );
}

/** Renglón de cuentas: nombre a la izquierda y valor a la derecha, como en el cuaderno. */
export function Cuenta({
  nombre,
  valor,
  total = false,
}: {
  nombre: string;
  valor: string;
  total?: boolean;
}) {
  return (
    <View style={estilos.cuenta}>
      <Texto v={total ? 'fuerte' : 'cuerpo'}>{nombre}</Texto>
      <Texto v={total ? 'subtitulo' : 'fuerte'} accessibilityRole="text">
        {valor}
      </Texto>
    </View>
  );
}

export function Campo({
  etiqueta,
  ayuda,
  style,
  ...resto
}: TextInputProps & { etiqueta: string; ayuda?: string }) {
  const tema = useTema();
  const [activo, setActivo] = useState(false);
  return (
    <Etiqueta texto={etiqueta}>
      <TextInput
        accessibilityLabel={etiqueta}
        placeholderTextColor={tema.suave}
        selectionColor={tema.hoja}
        onFocus={() => setActivo(true)}
        onBlur={() => setActivo(false)}
        style={[
          estilos.campo,
          {
            color: tema.tinta,
            backgroundColor: tema.relleno,
            borderBottomColor: activo ? tema.accionBorde : tema.suave,
          },
          resto.multiline && { minHeight: 96, textAlignVertical: 'top' },
          style,
        ]}
        {...resto}
      />
      {ayuda ? <Texto v="suave">{ayuda}</Texto> : null}
    </Etiqueta>
  );
}

export function Opciones<T extends string>({
  opciones,
  valor,
  onCambio,
}: {
  opciones: readonly { id: T; nombre: string }[];
  valor: T | null;
  onCambio: (id: T) => void;
}) {
  const tema = useTema();
  return (
    <View accessibilityRole="radiogroup" style={estilos.opciones}>
      {opciones.map((o) => {
        const elegida = o.id === valor;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: elegida }}
            aria-checked={elegida}
            onPress={() => onCambio(o.id)}
            style={[estilos.opcion, { backgroundColor: elegida ? tema.tinta : tema.relleno }]}>
            <Text style={[estilos.opcionTexto, { color: elegida ? tema.fondo : tema.tinta }]}>
              {o.nombre}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Cuadrícula de tres columnas para elegir por el dibujo. */
export function Mosaico<T extends string>({
  opciones,
  valor,
  onCambio,
}: {
  opciones: readonly { id: T; nombre: string; icono: ReactNode; color?: string }[];
  valor: T | null;
  onCambio: (id: T) => void;
}) {
  const tema = useTema();
  return (
    <View accessibilityRole="radiogroup" style={estilos.mosaico}>
      {opciones.map((o) => {
        const elegida = o.id === valor;
        const fondo = o.color ?? (elegida ? tema.tinta : tema.relleno);
        return (
          <View key={o.id} style={estilos.celda}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: elegida }}
              aria-checked={elegida}
              onPress={() => onCambio(o.id)}
              style={({ pressed }) => [
                estilos.pieza,
                { backgroundColor: fondo, borderColor: elegida ? tema.tinta : fondo },
                pressed && { opacity: 0.6 },
              ]}>
              {o.icono}
              <Text
                // Una sola palabra no se parte: se encoge hasta caber.
                numberOfLines={o.nombre.includes(' ') ? 2 : 1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                maxFontSizeMultiplier={1.25}
                style={[
                  estilos.piezaTexto,
                  { color: elegida && !o.color ? tema.fondo : tema.tinta },
                ]}>
                {o.nombre}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

export function Casilla({
  texto,
  detalle,
  marcada,
  disabled = false,
  onCambio,
}: {
  texto: string;
  detalle?: string;
  marcada: boolean;
  disabled?: boolean;
  onCambio: (marcada: boolean) => void;
}) {
  const tema = useTema();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={detalle ? `${texto}, ${detalle}` : texto}
      accessibilityState={{ checked: marcada, disabled }}
      aria-checked={marcada}
      disabled={disabled}
      onPress={() => onCambio(!marcada)}
      style={[estilos.casilla, disabled && { opacity: 0.55 }]}>
      <View
        style={[
          estilos.cuadro,
          { borderColor: tema.tinta },
          marcada && { backgroundColor: tema.tinta },
        ]}>
        {marcada ? <Simbolo nombre="hecho" color={tema.fondo} tamano={20} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Texto>{texto}</Texto>
        {detalle ? <Texto v="suave">{detalle}</Texto> : null}
      </View>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  gigante: { fontFamily: letra.titulo, fontSize: 38, lineHeight: 43 },
  titulo: { fontFamily: letra.titulo, fontSize: 29, lineHeight: 35 },
  subtitulo: { fontFamily: letra.titulo, fontSize: 23, lineHeight: 29 },
  cuerpo: { fontFamily: letra.texto, fontSize: 17, lineHeight: 24 },
  fuerte: { fontFamily: letra.fuerte, fontSize: 17, lineHeight: 24 },
  suave: { fontFamily: letra.texto, fontSize: 15.5, lineHeight: 22 },
  pie: { fontFamily: letra.fuerte, fontSize: 15.5, lineHeight: 22 },
  ancho: { paddingHorizontal: 20, width: '100%', maxWidth: 640, alignSelf: 'center' },
  contenido: { paddingTop: 16, paddingBottom: 32, gap: 28 },
  boton: {
    minHeight: 56,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  relieve: { minHeight: 60, borderBottomWidth: 4 },
  hundido: { borderBottomWidth: 0, minHeight: 56, marginTop: 4 },
  botonTexto: { fontFamily: letra.fuerte, fontSize: 18, lineHeight: 23, textAlign: 'center' },
  fila: { flexDirection: 'row', gap: 12 },
  renglon: { paddingVertical: 14 },
  cuenta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  campo: {
    minHeight: 56,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomWidth: 3,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: letra.texto,
    fontSize: 19,
  },
  opciones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opcion: { minHeight: 48, borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
  opcionTexto: { fontFamily: letra.fuerte, fontSize: 17 },
  mosaico: { flexDirection: 'row', flexWrap: 'wrap', margin: -4 },
  celda: { width: `${100 / 3}%`, padding: 4 },
  pieza: {
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 3,
    paddingVertical: 10,
    paddingHorizontal: 2,
    gap: 6,
    minHeight: 92,
    alignItems: 'center',
    justifyContent: 'center',
  },
  piezaTexto: { fontFamily: letra.fuerte, fontSize: 16, lineHeight: 19, textAlign: 'center' },
  casilla: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 4 },
  cuadro: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
