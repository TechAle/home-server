import {useEffect, useRef} from 'react';
import {Animated, Easing, StyleSheet, Text, View} from 'react-native';
import {useNow} from '../../hooks/useNow';
import {useReducedMotion} from '../../hooks/useReducedMotion';
import {formatAgo} from '../../lib/format';
import {cursorPointer, useTheme} from '../../theme';
import {PressableScale} from './PressableScale';

export interface PageHeadProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  status?: {online: boolean; updatedAt?: number};
  onRefresh?: () => void;
  refreshing?: boolean;
}

export function PageHead({
  eyebrow,
  title,
  subtitle,
  status,
  onRefresh,
  refreshing = false,
}: PageHeadProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const spin = useRef(new Animated.Value(0)).current;
  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  useEffect(() => {
    if (!refreshing || reduced) {
      spin.stopAnimation();
      spin.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, refreshing, spin]);

  return (
    <View style={styles.head}>
      <View style={styles.copy}>
        {eyebrow ? (
          <Text style={[styles.eyebrow, {color: theme.colors.accentText}]}>
            {eyebrow}
          </Text>
        ) : null}
        <Text style={[styles.title, {color: theme.colors.ink}]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.sub, {color: theme.colors.muted}]}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {status || onRefresh ? (
        <View style={styles.actions}>
          {status ? <StatusPill {...status} /> : null}

          {onRefresh ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Aggiorna i dati"
              onPress={onRefresh}
              style={[
                styles.refresh,
                cursorPointer,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.borderStrong,
                },
              ]}>
              <Animated.Text
                pointerEvents="none"
                style={[
                  styles.refreshIcon,
                  {
                    color: theme.colors.ink2,
                    transform: [{rotate}],
                  },
                ]}>
                ⟳
              </Animated.Text>
            </PressableScale>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function StatusPill({
  online,
  updatedAt,
}: {
  online: boolean;
  updatedAt?: number;
}) {
  const theme = useTheme();
  const now = useNow();

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.line,
        },
      ]}>
      <View
        style={[
          styles.dot,
          {
            backgroundColor: online ? theme.colors.ok : theme.colors.danger,
          },
        ]}
      />
      <Text style={[styles.pillText, {color: theme.colors.ink2}]}>
        {online ? 'Online' : 'Offline'} ·{' '}
        <Text style={{color: theme.colors.ink, fontWeight: '700'}}>
          {formatAgo(updatedAt, now)}
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 16,
  },
  copy: {flex: 1, minWidth: 200},
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  title: {fontSize: 30, fontWeight: '700', letterSpacing: -0.6},
  sub: {fontSize: 14, marginTop: 4},
  actions: {flexDirection: 'row', alignItems: 'center', gap: 10},
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  dot: {width: 7, height: 7, borderRadius: 4},
  pillText: {fontSize: 12.5},
  refresh: {
    width: 38,
    height: 38,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshIcon: {fontSize: 16},
});
