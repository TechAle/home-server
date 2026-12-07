import {useEffect, useRef, useState} from 'react';
import {Animated, StyleSheet, View, type LayoutChangeEvent} from 'react-native';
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
 * A full-width fill revealed with a native translateX. The track clips it, so
 * the left edge stays anchored and the rounded corners survive without
 * animating width (layout) on the JS thread.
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
  const [trackWidth, setTrackWidth] = useState(0);

  useEffect(() => {
    if (reduced) {
      progress.setValue(clamped);
      return;
    }
    Animated.timing(progress, {
      toValue: clamped,
      duration,
      easing: EASE_OUT,
      useNativeDriver: true,
    }).start();
  }, [clamped, duration, progress, reduced]);

  const onLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    setTrackWidth(current => (Math.abs(current - width) > 0.5 ? width : current));
  };

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [trackWidth > 0 ? -trackWidth : 0, 0],
  });

  return (
    <View
      onLayout={onLayout}
      accessibilityRole="progressbar"
      accessibilityValue={{min: 0, max: 1, now: clamped}}
      style={[
        styles.track,
        {height, borderRadius: height / 2, backgroundColor: trackColor},
      ]}>
      <Animated.View
        style={{
          width: '100%',
          height,
          borderRadius: height / 2,
          backgroundColor: color,
          opacity: trackWidth > 0 ? 1 : 0,
          transform: [{translateX}],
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
