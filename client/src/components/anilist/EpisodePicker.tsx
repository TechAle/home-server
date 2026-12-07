import {Animated, ScrollView, StyleSheet, Text} from 'react-native';
import {useEnterAnimation} from '../../hooks/useEnterAnimation';
import {Button} from '../ui/Button';
import {Card} from '../ui/Card';
import {PressableScale} from '../ui/PressableScale';
import {cursorPointer, useTheme} from '../../theme';

export function EpisodePicker({
  current,
  total,
  onSelect,
  onClose,
}: {
  current: number;
  total: number;
  onSelect: (episode: number) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const {opacity, scale} = useEnterAnimation({
    duration: 220,
    offset: 0,
    scaleFrom: 0.96,
  });
  const numbers = Array.from(
    {length: Math.max(1, total)},
    (_, index) => index + 1,
  );

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        styles.overlay,
        {backgroundColor: theme.colors.scrimStrong, opacity},
      ]}
      accessibilityViewIsModal>
      <Animated.View style={[styles.cardWrap, {transform: [{scale}]}]}>
        <Card style={styles.card}>
        <Text style={[styles.eyebrow, {color: theme.colors.accentText}]}>
          Episodi
        </Text>
        <Text style={[styles.title, {color: theme.colors.ink}]}>
          Scegli episodio
        </Text>
        <Text style={[styles.hint, {color: theme.colors.muted}]}>
          Episodio {current} di {total}
        </Text>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.grid}>
          {numbers.map(number => {
            const selected = number === current;
            return (
              <PressableScale
                key={number}
                accessibilityRole="button"
                accessibilityState={{selected}}
                onPress={() => onSelect(number)}
                style={[
                  styles.number,
                  cursorPointer,
                  {
                    borderColor: selected
                      ? theme.colors.accent
                      : theme.colors.borderStrong,
                    backgroundColor: selected
                      ? theme.colors.accent
                      : theme.colors.card,
                  },
                ]}>
                <Text
                  pointerEvents="none"
                  style={[
                    styles.numberText,
                    {
                      color: selected
                        ? theme.colors.onAccent
                        : theme.colors.ink2,
                      fontWeight: selected ? '800' : '700',
                    },
                  ]}>
                  {number}
                </Text>
              </PressableScale>
            );
          })}
        </ScrollView>
        <Button label="Chiudi" variant="ghost" onPress={onClose} />
      </Card>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    zIndex: 60,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  cardWrap: {width: '100%', maxWidth: 520},
  card: {width: '100%', maxHeight: '82%', gap: 10},
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  title: {fontSize: 18, fontWeight: '700', letterSpacing: -0.3},
  hint: {fontSize: 12},
  scroll: {maxHeight: 420, flexShrink: 1},
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 4},
  number: {
    width: 46,
    height: 42,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: {fontSize: 13.5, fontWeight: '700'},
});
