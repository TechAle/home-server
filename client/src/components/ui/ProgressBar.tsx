import {useEffect, useRef} from 'react';
import {Animated, StyleSheet, View} from 'react-native';
import {useReducedMotion} from '../../hooks/useReducedMotion';
import {EASE_OUT} from '../../lib/motion';

interface ProgressBarProps {
  /** 0..1 */
  value: number;
  color: string;
  trackColor: string;
  height?: number;
  duration?: number;
}

/**
 * A small, childless fill. Animating its width keeps the rounded corners and
 * the left anchor on every platform; the sibling layout is unaffected.
 */
export function ProgressBar({
  value,
  color,
  trackColor,
  height = 7,
  duration = 300,
}: ProgressBarProps) {
  const reduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(1, value));
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduced) {
      progress.setValue(clamped);
      return;
    }
    Animated.timing(progress, {
      toValue: clamped,
      duration,
      easing: EASE_OUT,
      useNativeDriver: false,
    }).start();
  }, [clamped, duration, progress, reduced]);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{min: 0, max: 1, now: clamped}}
      style={[
        styles.track,
        {height, borderRadius: height / 2, backgroundColor: trackColor},
      ]}>
      <Animated.View
        style={{
          height,
          borderRadius: height / 2,
          backgroundColor: color,
          width: progress.interpolate({
            inputRange: [0, 1],
            outputRange: ['0%', '100%'],
          }),
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    overflow: 'hidden',
  },
});
