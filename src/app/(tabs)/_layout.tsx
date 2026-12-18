import { NativeTabs } from 'expo-router/native-tabs';
import { Platform } from 'react-native';

import { letra, useTema } from '@/lib/tema';

/**
 * El ajuste automático solo funciona si la pantalla ya tiene una lista al abrirse; si todavía está
 * cargando, el contenido queda debajo de la hora. El espacio lo pone `useEspacios`.
 */
const EN_IPHONE = Platform.OS === 'ios';

export default function Pestanas() {
  const tema = useTema();
  return (
    <NativeTabs
      tintColor={tema.hoja}
      backgroundColor={tema.fondo}
      indicatorColor={tema.relleno}
      labelStyle={{ fontFamily: letra.fuerte }}>
      <NativeTabs.Trigger name="index" disableAutomaticContentInsets={EN_IPHONE}>
        <NativeTabs.Trigger.Label>Inicio</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="siembras" disableAutomaticContentInsets={EN_IPHONE}>
        <NativeTabs.Trigger.Label>Siembras</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="leaf.fill" md="eco" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="lotes" disableAutomaticContentInsets={EN_IPHONE}>
        <NativeTabs.Trigger.Label>Lotes</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="map.fill" md="map" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="mas" disableAutomaticContentInsets={EN_IPHONE}>
        <NativeTabs.Trigger.Label>Más</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="ellipsis.circle.fill" md="more_horiz" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
