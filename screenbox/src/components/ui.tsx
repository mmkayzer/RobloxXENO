import React, { useEffect } from 'react';
import {
  ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, TextProps, TextStyle, View, ViewStyle,
} from 'react-native';
import Animated, {
  FadeInDown, useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import { Image } from 'expo-image';
import { SymbolView, SFSymbol } from 'expo-symbols';
import * as Haptics from 'expo-haptics';
import { radius, space, useTheme } from '../theme';

/* ---------- text ---------- */
type Variant = 'largeTitle' | 'title' | 'headline' | 'body' | 'caption' | 'mono';
const VARIANTS: Record<Variant, TextStyle> = {
  largeTitle: { fontSize: 34, fontWeight: '700', letterSpacing: 0.3 },
  title: { fontSize: 22, fontWeight: '700' },
  headline: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 15, fontWeight: '400', lineHeight: 21 },
  caption: { fontSize: 13, fontWeight: '500' },
  mono: { fontSize: 15, fontVariant: ['tabular-nums'] },
};

export function Txt({ variant = 'body', secondary, accent, style, ...rest }: TextProps & {
  variant?: Variant; secondary?: boolean; accent?: boolean;
}) {
  const t = useTheme();
  return (
    <Text
      {...rest}
      style={[{ color: accent ? t.accentInk : secondary ? t.secondary : t.text }, VARIANTS[variant], style]}
    />
  );
}

/* ---------- icons ---------- */
export function Icon({ name, size = 22, color, weight = 'medium' }: {
  name: SFSymbol; size?: number; color?: string; weight?: 'regular' | 'medium' | 'semibold' | 'bold';
}) {
  const t = useTheme();
  return <SymbolView name={name} size={size} tintColor={color ?? t.text} weight={weight} />;
}

/* ---------- pressable with spring scale ---------- */
export function PressableScale({ onPress, onLongPress, style, children, haptic, disabled, scaleTo = 0.96 }: {
  onPress?: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>;
  children: React.ReactNode; haptic?: boolean; disabled?: boolean; scaleTo?: number;
}) {
  const s = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Pressable
      disabled={disabled}
      onPressIn={() => { s.value = withSpring(scaleTo, { damping: 18, stiffness: 320 }); }}
      onPressOut={() => { s.value = withSpring(1, { damping: 14, stiffness: 260 }); }}
      onPress={() => { if (haptic) Haptics.selectionAsync(); onPress?.(); }}
      onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); onLongPress?.(); }}
    >
      <Animated.View style={[anim, style]}>{children}</Animated.View>
    </Pressable>
  );
}

/* ---------- surfaces ---------- */
export function Card({ children, style, index = 0 }: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; index?: number;
}) {
  const t = useTheme();
  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 8) * 50).springify().damping(16)}
      style={[{ backgroundColor: t.card, borderRadius: radius.card, padding: space.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border }, style]}
    >
      {children}
    </Animated.View>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionRow}>
      <Txt variant="headline">{title}</Txt>
      {action ? <Pressable onPress={onAction} hitSlop={10}><Txt variant="caption" accent>{action}</Txt></Pressable> : null}
    </View>
  );
}

export function Button({ title, onPress, icon, kind = 'primary', disabled, loading }: {
  title: string; onPress: () => void; icon?: SFSymbol; kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean; loading?: boolean;
}) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.accent : kind === 'danger' ? t.danger : t.cardAlt;
  const fg = kind === 'secondary' ? t.text : kind === 'danger' ? '#fff' : t.onAccent;
  return (
    <PressableScale onPress={onPress} disabled={disabled || loading} haptic style={[styles.button, { backgroundColor: bg, opacity: disabled ? 0.45 : 1 }]}>
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={18} color={fg} weight="semibold" /> : null}
      <Text style={{ color: fg, fontSize: 16, fontWeight: '600' }}>{title}</Text>
    </PressableScale>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress: () => void; icon?: SFSymbol }) {
  const t = useTheme();
  return (
    <PressableScale onPress={onPress} haptic scaleTo={0.94}
      style={[styles.chip, { backgroundColor: active ? t.accent : t.card, borderColor: active ? t.accent : t.border }]}>
      {icon ? <Icon name={icon} size={14} color={active ? t.onAccent : t.secondary} /> : null}
      <Text style={{ color: active ? t.onAccent : t.text, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </PressableScale>
  );
}

export function ProgressBar({ value }: { value: number }) {
  const t = useTheme();
  const w = useSharedValue(0);
  useEffect(() => { w.value = withTiming(Math.max(0, Math.min(1, value)), { duration: 400 }); }, [value, w]);
  const bar = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: t.cardAlt, overflow: 'hidden' }}>
      <Animated.View style={[{ height: 6, borderRadius: 3, backgroundColor: t.accent }, bar]} />
    </View>
  );
}

export function Banner({ icon, title, text, children }: {
  icon: SFSymbol; title: string; text?: string; children?: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <Card style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <Icon name={icon} size={24} color={t.accentInk} />
        <Txt variant="headline" style={{ flex: 1 }}>{title}</Txt>
      </View>
      {text ? <Txt secondary>{text}</Txt> : null}
      {children}
    </Card>
  );
}

export function EmptyState({ icon, title, text }: { icon: SFSymbol; title: string; text?: string }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', padding: space.xl * 1.5, gap: space.md }}>
      <Icon name={icon} size={44} color={t.secondary} weight="regular" />
      <Txt variant="headline" style={{ textAlign: 'center' }}>{title}</Txt>
      {text ? <Txt secondary style={{ textAlign: 'center' }}>{text}</Txt> : null}
    </View>
  );
}

/* ---------- image thumbnail (lazy, recycled; decoded at small size) ---------- */
export function Thumb({ uri, width, ratio = 0.5, style, selected, favorite }: {
  uri: string; width?: number; ratio?: number; style?: StyleProp<ViewStyle>; selected?: boolean; favorite?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={[{ width, aspectRatio: ratio, borderRadius: radius.thumb, overflow: 'hidden', backgroundColor: t.cardAlt }, style]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={uri} transition={120}
        cachePolicy="memory-disk" />
      {favorite ? <View style={styles.favBadge}><Icon name="heart.fill" size={12} color="#fff" /></View> : null}
      {selected ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)', borderWidth: 3, borderColor: t.accent, borderRadius: radius.thumb }]}>
          <View style={[styles.check, { backgroundColor: t.accent }]}><Icon name="checkmark" size={14} color={t.onAccent} weight="bold" /></View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.xl, marginBottom: space.md },
  button: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, paddingHorizontal: 18, borderRadius: 16 },
  chip: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.chip, borderWidth: StyleSheet.hairlineWidth },
  favBadge: { position: 'absolute', right: 5, bottom: 5, width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  check: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
