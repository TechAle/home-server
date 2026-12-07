import {StyleSheet, Text, View} from 'react-native';
import {useTheme} from '../../theme';

export type StatusTone = 'ok' | 'warn' | 'danger' | 'muted';

export function StatusBadge({
  tone,
  label,
}: {
  tone: StatusTone;
  label: string;
}) {
  const theme = useTheme();
  const palette = {
    ok: {text: theme.colors.okText, bg: theme.colors.okSoft, dot: theme.colors.ok},
    warn: {
      text: theme.colors.warnText,
      bg: theme.colors.warnSoft,
      dot: theme.colors.warn,
    },
    danger: {
      text: theme.colors.dangerText,
      bg: theme.colors.dangerSoft,
      dot: theme.colors.danger,
    },
    muted: {
      text: theme.colors.muted,
      bg: theme.colors.mutedSoft,
      dot: theme.colors.muted,
    },
  }[tone];

  return (
    <View style={[styles.pill, {backgroundColor: palette.bg}]}>
      <View style={[styles.dot, {backgroundColor: palette.dot}]} />
      <Text style={[styles.text, {color: palette.text}]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  dot: {width: 6, height: 6, borderRadius: 3},
  text: {fontSize: 11, fontWeight: '700'},
});
