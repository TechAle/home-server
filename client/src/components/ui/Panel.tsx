import type {ReactNode} from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {Card} from './Card';
import {useTheme} from '../../theme';

export interface PanelProps {
  eyebrow?: string;
  title: string;
  status?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * A page section with a consistent anatomy: category, title, optional status
 * and actions in the header, then a body. Card remains the raw surface.
 */
export function Panel({
  eyebrow,
  title,
  status,
  actions,
  children,
  style,
}: PanelProps) {
  const theme = useTheme();

  return (
    <Card style={[styles.panel, style]}>
      <View style={[styles.head, {borderBottomColor: theme.colors.line}]}>
        <View style={styles.copy}>
          {eyebrow ? (
            <Text style={[styles.eyebrow, {color: theme.colors.accentText}]}>
              {eyebrow}
            </Text>
          ) : null}
          <Text style={[styles.title, {color: theme.colors.ink}]}>{title}</Text>
        </View>
        {status || actions ? (
          <View style={styles.tools}>
            {status}
            {actions}
          </View>
        ) : null}
      </View>
      <View style={styles.body}>{children}</View>
    </Card>
  );
}

const styles = StyleSheet.create({
  panel: {padding: 0},
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  copy: {flexShrink: 1, gap: 2},
  eyebrow: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  title: {fontSize: 15, fontWeight: '700', letterSpacing: -0.2},
  tools: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  body: {padding: 14, gap: 6},
});
