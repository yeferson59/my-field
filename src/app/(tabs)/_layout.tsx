import { NativeTabs } from 'expo-router/native-tabs'
import { Platform } from 'react-native'

import { fonts, useTheme } from '@/lib/theme'

/**
 * The automatic inset only works if the screen already has a list when it opens. While it is still
 * loading, the content ends up under the clock, so `useTabInsets` adds the space instead.
 */
const IS_IPHONE = Platform.OS === 'ios'

export default function TabsLayout() {
  const theme = useTheme()
  return (
    <NativeTabs
      tintColor={theme.leaf}
      backgroundColor={theme.background}
      indicatorColor={theme.fill}
      labelStyle={{ fontFamily: fonts.strong }}>
      <NativeTabs.Trigger name="index" disableAutomaticContentInsets={IS_IPHONE}>
        <NativeTabs.Trigger.Label>Inicio</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="plantings" disableAutomaticContentInsets={IS_IPHONE}>
        <NativeTabs.Trigger.Label>Siembras</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="leaf.fill" md="eco" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="plots" disableAutomaticContentInsets={IS_IPHONE}>
        <NativeTabs.Trigger.Label>Lotes</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="map.fill" md="map" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more" disableAutomaticContentInsets={IS_IPHONE}>
        <NativeTabs.Trigger.Label>Más</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="ellipsis.circle.fill" md="more_horiz" />
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
