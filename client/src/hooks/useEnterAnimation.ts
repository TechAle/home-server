import {useEffect, useRef} from 'react';
import {Animated} from 'react-native';
import {EASE_OUT, MOTION} from '../lib/motion';
import {useReducedMotion} from './useReducedMotion';

/** Mount-only fade/slide/scale for a surface that appears once. */
export function useEnterAnimation({
  duration = MOTION.enter,
  offset = 8,
  scaleFrom = 0.98,
}: {
  duration?: number;
  offset?: number;
  scaleFrom?: number;
} = {}) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;

  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    Animated.timing(progress, {
      toValue: 1,
      duration,
      easing: EASE_OUT,
      useNativeDriver: true,
    }).start();
  }, [duration, progress, reduced]);

  return {
    progress,
    opacity: progress,
    translateY: progress.interpolate({
      inputRange: [0, 1],
      outputRange: [offset, 0],
    }),
    scale: progress.interpolate({
      inputRange: [0, 1],
      outputRange: [scaleFrom, 1],
    }),
  };
}
