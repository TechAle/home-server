import type {ReactNode} from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {cursorPointer, useTheme} from '../../theme';

export function time(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function DebugRow({label, value}: {label: string; value: string}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, {color: theme.colors.muted}]}>{label}</Text>
      <Text selectable style={[styles.rowValue, {color: theme.colors.ink}]}>
        {value}
      </Text>
    </View>
  );
}

export function DebugField({
  label,
  value,
  onChangeText,
  placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, {color: theme.colors.muted}]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.inputPlaceholder}
        autoCapitalize="none"
        autoCorrect={false}
        style={[
          styles.rowInput,
          {
            color: theme.colors.ink,
            backgroundColor: theme.colors.inputBg,
            borderColor: theme.colors.line,
          },
        ]}
      />
    </View>
  );
}

export function DebugAction({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.action,
        disabled ? undefined : cursorPointer,
        {borderColor: theme.colors.accent, opacity: disabled ? 0.45 : 1},
      ]}>
      <Text pointerEvents="none" style={[styles.actionText, {color: theme.colors.accent}]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function DebugPill({
  online,
  label,
}: {
  online: boolean;
  label: string;
}) {
  const theme = useTheme();
  const color = online ? theme.colors.ok : theme.colors.muted;
  return (
    <View style={styles.pill}>
      <View style={[styles.dot, {backgroundColor: color}]} />
      <Text style={[styles.pillText, {color}]}>{label}</Text>
    </View>
  );
}

export function DebugNotice({
  children,
  tone = 'muted',
}: {
  children: ReactNode;
  tone?: 'muted' | 'danger' | 'ok';
}) {
  const theme = useTheme();
  const color =
    tone === 'danger'
      ? theme.colors.danger
      : tone === 'ok'
        ? theme.colors.ok
        : theme.colors.muted;
  return <Text style={[styles.notice, {color}]}>{children}</Text>;
}

const styles = StyleSheet.create({
  row: {flexDirection: 'row', gap: 8, alignItems: 'baseline'},
  rowLabel: {
    width: 92,
    fontSize: 10.5,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  rowValue: {flex: 1, fontSize: 12.5},
  rowInput: {
    flex: 1,
    minHeight: 30,
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 12.5,
  },
  action: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionText: {fontSize: 11.5, fontWeight: '700'},
  pill: {flexDirection: 'row', alignItems: 'center', gap: 6},
  dot: {width: 8, height: 8, borderRadius: 4},
  pillText: {fontSize: 11.5, fontWeight: '700'},
  notice: {fontSize: 11.5, lineHeight: 16},
});
