import { useState, type ReactNode } from 'react'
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
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Backdrop, Hill } from '@/components/hill'
import { Glyph } from '@/components/icon'
import { fonts, useTheme } from '@/lib/theme'

type Variant = 'display' | 'title' | 'subtitle' | 'body' | 'strong' | 'muted' | 'caption'

export function AppText({ v = 'body', style, ...rest }: TextProps & { v?: Variant }) {
  const theme = useTheme()
  const color = v === 'muted' ? theme.muted : theme.ink
  const isTitle = v === 'display' || v === 'title' || v === 'subtitle'
  return (
    <Text
      accessibilityRole={isTitle ? 'header' : undefined}
      // With very large system text, an uncapped title would fill the screen.
      maxFontSizeMultiplier={isTitle ? 1.4 : undefined}
      style={[{ color }, styles[v], style]}
      {...rest}
    />
  )
}

/** Height of the iPhone tab bar, which floats over the content. */
const IPHONE_TAB_BAR = 84

/** Space a tab must leave free: the clock on top and the tab bar at the bottom. */
export function useTabInsets(): { top: number, bottom: number } {
  const { top, bottom } = useSafeAreaInsets()
  return Platform.select({
    // The automatic inset is turned off in `(tabs)/_layout.tsx`.
    ios: { top: top + 16, bottom: Math.max(bottom, IPHONE_TAB_BAR) },
    web: { top: 84, bottom: 0 }, // on web the bar floats on top
    default: { top: top + 20, bottom: 0 }, // on Android the content already ends above the bar
  })
}

/** Tab: title on the sky and content on a hill. */
export function TabScreen({ title, children }: { title: string, children: ReactNode }) {
  const theme = useTheme()
  const { top, bottom } = useTabInsets()
  return (
    <ScrollView style={{ backgroundColor: theme.sky }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={[styles.width, { paddingTop: top, paddingBottom: 48 }]}>
        <AppText v="display">{title}</AppText>
      </View>
      <View style={{ flexGrow: 1, backgroundColor: theme.background }}>
        <Hill color={theme.background} />
        <View style={[styles.width, styles.content, { paddingBottom: bottom + 32 }]}>
          {children}
        </View>
        <Backdrop color={theme.background} />
      </View>
    </ScrollView>
  )
}

/** Screen with a navigation header. `cover` goes edge to edge, above the content. */
export function Sheet({
  children,
  cover,
  color,
}: {
  children: ReactNode
  cover?: ReactNode
  color?: string
}) {
  const theme = useTheme()
  const { bottom } = useSafeAreaInsets()
  const scroll = (
    <ScrollView
      style={{ backgroundColor: color ?? theme.background }}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ flexGrow: 1 }}>
      {cover}
      <View style={{ flexGrow: 1, backgroundColor: theme.background }}>
        {cover ? <Hill color={theme.background} shape={1} /> : null}
        <View style={[styles.width, styles.content, { paddingBottom: bottom + 32 }]}>
          {children}
        </View>
        <Backdrop color={theme.background} />
      </View>
    </ScrollView>
  )
  // On iPhone the list must be the root, so the system fits it to the header and the keyboard.
  if (Platform.OS !== 'android') return scroll
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.background }} behavior="height">
      {scroll}
    </KeyboardAvoidingView>
  )
}

/** The primary one sinks when tapped: it can be felt even when the sun hides the screen. */
export function Button({
  title,
  onPress,
  type = 'primary',
  disabled = false,
  flex,
}: {
  title: string
  onPress: () => void
  /** `veil`: secondary button over the sky, a parcel or the soil. */
  type?: 'primary' | 'secondary' | 'veil' | 'danger'
  disabled?: boolean
  flex?: number
}) {
  const theme = useTheme()
  const background = {
    primary: theme.action,
    secondary: theme.fill,
    veil: theme.veil,
    danger: 'transparent',
  }[type]
  const color = {
    primary: theme.onAction,
    secondary: theme.ink,
    veil: theme.ink,
    danger: theme.danger,
  }[type]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        flex !== undefined && { flex },
        { backgroundColor: background },
        type === 'primary' && [styles.raised, { borderBottomColor: theme.actionBorder }],
        pressed && (type === 'primary' ? styles.sunken : { opacity: 0.6 }),
        disabled && { opacity: 0.5 },
      ]}>
      <Text style={[styles.buttonText, { color }]}>{title}</Text>
    </Pressable>
  )
}

/** Two buttons side by side. */
export function Row({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>
}

export function Section({ title, children }: { title: string, children: ReactNode }) {
  return (
    <View style={{ gap: 12 }}>
      <AppText v="subtitle">{title}</AppText>
      {children}
    </View>
  )
}

/** Rows separated by a line, without a box around them. */
export function LedgerRow({
  children,
  first = false,
  onPress,
  label,
}: {
  children: ReactNode
  first?: boolean
  onPress?: () => void
  label?: string
}) {
  const theme = useTheme()
  const buttonStyle: StyleProp<ViewStyle> = [
    styles.ledgerRow,
    !first && { borderTopWidth: 1, borderTopColor: theme.line },
  ]
  if (!onPress) return <View style={buttonStyle}>{children}</View>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [buttonStyle, pressed && { opacity: 0.55 }]}>
      {children}
    </Pressable>
  )
}

export function Label({ text, children }: { text: string, children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <AppText v="strong">{text}</AppText>
      {children}
    </View>
  )
}

/** Accounts row: name on the left and amount on the right, like in a notebook. */
export function Ledger({
  name,
  value,
  total = false,
}: {
  name: string
  value: string
  total?: boolean
}) {
  return (
    <View style={styles.ledger}>
      <AppText v={total ? 'strong' : 'body'}>{name}</AppText>
      <AppText v={total ? 'subtitle' : 'strong'} accessibilityRole="text">
        {value}
      </AppText>
    </View>
  )
}

/** For comparing at a glance. The exact value is always written next to it. */
export function Bar({ share }: { share: number }) {
  const theme = useTheme()
  return (
    <View
      accessible={false}
      aria-hidden
      style={[styles.bar, { width: `${Math.max(1, share * 100)}%`, backgroundColor: theme.leaf }]}
    />
  )
}

export function Field({
  label,
  help,
  style,
  ...rest
}: TextInputProps & { label: string, help?: string }) {
  const theme = useTheme()
  const [active, setActive] = useState(false)
  return (
    <Label text={label}>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.muted}
        selectionColor={theme.leaf}
        onFocus={() => setActive(true)}
        onBlur={() => setActive(false)}
        style={[
          styles.field,
          {
            color: theme.ink,
            backgroundColor: theme.fill,
            borderBottomColor: active ? theme.actionBorder : theme.muted,
          },
          rest.multiline && { minHeight: 96, textAlignVertical: 'top' },
          style,
        ]}
        {...rest}
      />
      {help ? <AppText v="muted">{help}</AppText> : null}
    </Label>
  )
}

export function Options<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { id: T, name: string }[]
  value: T | null
  onChange: (id: T) => void
}) {
  const theme = useTheme()
  return (
    <View accessibilityRole="radiogroup" style={styles.options}>
      {options.map((o) => {
        const selected = o.id === value
        return (
          <Pressable
            key={o.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            onPress={() => onChange(o.id)}
            style={[styles.option, { backgroundColor: selected ? theme.ink : theme.fill }]}>
            <Text style={[styles.optionText, { color: selected ? theme.background : theme.ink }]}>
              {o.name}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Three-column grid to choose by the drawing. */
export function TileGrid<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { id: T, name: string, icon: ReactNode, color?: string }[]
  value: T | null
  onChange: (id: T) => void
}) {
  const theme = useTheme()
  return (
    <View accessibilityRole="radiogroup" style={styles.tileGrid}>
      {options.map((o) => {
        const selected = o.id === value
        const background = o.color ?? (selected ? theme.ink : theme.fill)
        return (
          <View key={o.id} style={styles.cell}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              onPress={() => onChange(o.id)}
              style={({ pressed }) => [
                styles.tile,
                { backgroundColor: background, borderColor: selected ? theme.ink : background },
                pressed && { opacity: 0.6 },
              ]}>
              {o.icon}
              <Text
                // A single word does not wrap: it shrinks until it fits.
                numberOfLines={o.name.includes(' ') ? 2 : 1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                maxFontSizeMultiplier={1.25}
                style={[
                  styles.tileText,
                  { color: selected && !o.color ? theme.background : theme.ink },
                ]}>
                {o.name}
              </Text>
            </Pressable>
          </View>
        )
      })}
    </View>
  )
}

export function Checkbox({
  text,
  detail,
  checked,
  disabled = false,
  onChange,
}: {
  text: string
  detail?: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={detail ? `${text}, ${detail}` : text}
      accessibilityState={{ checked, disabled }}
      aria-checked={checked}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={[styles.checkbox, disabled && { opacity: 0.55 }]}>
      <View
        style={[styles.box, { borderColor: theme.ink }, checked && { backgroundColor: theme.ink }]}>
        {checked ? <Glyph name="done" color={theme.background} size={20} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <AppText>{text}</AppText>
        {detail ? <AppText v="muted">{detail}</AppText> : null}
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  display: { fontFamily: fonts.title, fontSize: 38, lineHeight: 43 },
  title: { fontFamily: fonts.title, fontSize: 29, lineHeight: 35 },
  subtitle: { fontFamily: fonts.title, fontSize: 23, lineHeight: 29 },
  body: { fontFamily: fonts.text, fontSize: 17, lineHeight: 24 },
  strong: { fontFamily: fonts.strong, fontSize: 17, lineHeight: 24 },
  muted: { fontFamily: fonts.text, fontSize: 15.5, lineHeight: 22 },
  caption: { fontFamily: fonts.strong, fontSize: 15.5, lineHeight: 22 },
  width: { paddingHorizontal: 20, width: '100%', maxWidth: 640, alignSelf: 'center' },
  content: { paddingTop: 16, paddingBottom: 32, gap: 28 },
  button: {
    minHeight: 56,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  raised: { minHeight: 60, borderBottomWidth: 4 },
  sunken: { borderBottomWidth: 0, minHeight: 56, marginTop: 4 },
  buttonText: { fontFamily: fonts.strong, fontSize: 18, lineHeight: 23, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 12 },
  ledgerRow: { paddingVertical: 14 },
  ledger: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  bar: { height: 10, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  field: {
    minHeight: 56,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomWidth: 3,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fonts.text,
    fontSize: 19,
  },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { minHeight: 48, borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
  optionText: { fontFamily: fonts.strong, fontSize: 17 },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', margin: -4 },
  cell: { width: `${100 / 3}%`, padding: 4 },
  tile: {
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
  tileText: { fontFamily: fonts.strong, fontSize: 16, lineHeight: 19, textAlign: 'center' },
  checkbox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 56,
    paddingVertical: 4,
  },
  box: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
