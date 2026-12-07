import {useState} from 'react';
import {Animated, Pressable, StyleSheet, Text, View} from 'react-native';
import {usePressAnimation} from '../../hooks/usePressAnimation';
import {cursorPointer, useTheme} from '../../theme';
import {Card} from '../ui/Card';
import {StatusBadge, type StatusTone} from '../ui/StatusBadge';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Stat {
  label: string;
  value: string;
}

interface ServiceCardProps {
  icon: string;
  title: string;
  subtitle: string;
  status: {tone: StatusTone; label: string};
  stats: Stat[];
  footer?: string;
  loading?: boolean;
  onPress?: () => void;
}

export function ServiceCard({
  icon,
  title,
  subtitle,
  status,
  stats,
  footer,
  loading = false,
  onPress,
}: ServiceCardProps) {
  const theme = useTheme();
  const [pressed, setPressed] = useState(false);
  const {scale, onPressIn, onPressOut} = usePressAnimation(0.985);

  const content = (
    <Card
      pointerEvents={onPress ? 'none' : undefined}
      style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.icon, {backgroundColor: theme.colors.accentSoft}]}>
          <Text style={[styles.iconText, {color: theme.colors.accentText}]}>
            {icon}
          </Text>
        </View>
        <View style={styles.titles}>
          <Text style={[styles.title, {color: theme.colors.ink}]}>{title}</Text>
          <Text
            numberOfLines={1}
            style={[styles.subtitle, {color: theme.colors.muted}]}>
            {subtitle}
          </Text>
        </View>
        <StatusBadge tone={status.tone} label={status.label} />
      </View>

      <View style={[styles.stats, loading && styles.loading]}>
        {stats.map((stat, index) => {
          const right = index % 2 === 1;
          return (
            <View key={stat.label} style={[styles.stat, right && styles.statRight]}>
              <Text style={[styles.statLabel, {color: theme.colors.muted}]}>
                {stat.label}
              </Text>
              <Text style={[styles.statValue, {color: theme.colors.ink}]}>
                {stat.value}
              </Text>
            </View>
          );
        })}
      </View>

      {footer ? (
        <Text
          numberOfLines={2}
          style={[styles.footer, {color: theme.colors.muted}]}>
          {footer}
        </Text>
      ) : null}
    </Card>
  );

  if (!onPress) {return content;}

  return (
    <AnimatedPressable
      accessibilityRole="button"
      onPress={onPress}
      onPressIn={() => {
        setPressed(true);
        onPressIn();
      }}
      onPressOut={() => {
        setPressed(false);
        onPressOut();
      }}
      style={[
        styles.pressable,
        cursorPointer,
        {opacity: pressed ? 0.96 : 1, transform: [{scale}]},
      ]}>
      {content}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  card: {gap: 16, flexGrow: 1},
  pressable: {flexGrow: 1},
  head: {flexDirection: 'row', alignItems: 'center', gap: 11},
  icon: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {fontSize: 16},
  titles: {flex: 1, minWidth: 0},
  title: {fontSize: 14.5, fontWeight: '700', letterSpacing: -0.2},
  subtitle: {fontSize: 12, marginTop: 1},
  stats: {flexDirection: 'row', flexWrap: 'wrap', rowGap: 12},
  loading: {opacity: 0.5},
  stat: {width: '50%'},
  statRight: {alignItems: 'flex-end'},
  statLabel: {fontSize: 11.5, fontWeight: '600'},
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginTop: 2,
  },
  footer: {fontSize: 12},
});
