import {useCallback, useRef} from 'react';
import {Animated} from 'react-native';
import {EASE_OUT, MOTION} from '../lib/motion';
import {useReducedMotion} from './useReducedMotion';

/** A tiny press-in/press-out scale used by buttons and cards. */
export function usePressAnimation(scaleTo = 0.97) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(0)).current;

  const animate = useCallback(
    (toValue: number) => {
      if (reduced) {
        progress.setValue(toValue);
        return;
      }
      Animated.timing(progress, {
        toValue,
        duration: MOTION.press,
        easing: EASE_OUT,
        useNativeDriver: true,
      }).start();
    },
    [progress, reduced],
  );

  const onPressIn = useCallback(() => animate(1), [animate]);
  const onPressOut = useCallback(() => animate(0), [animate]);
  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [1, scaleTo],
  });

  return {scale, onPressIn, onPressOut};
}
