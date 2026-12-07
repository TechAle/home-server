import {useEffect, useRef, useState} from 'react';
import {Animated} from 'react-native';
import {EASE_OUT, MOTION} from '../lib/motion';
import {useReducedMotion} from './useReducedMotion';

/**
 * Keeps a surface mounted while it animates out. `progress` goes 0 → 1 when
 * visible and back to 0 before the component is removed.
 */
export function useVisibilityAnimation(
  visible: boolean,
  {
    enter = MOTION.enter,
    exit = MOTION.exit,
  }: {enter?: number; exit?: number} = {},
) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const [rendered, setRendered] = useState(visible);

  useEffect(() => {
    progress.stopAnimation();

    if (visible) {
      setRendered(true);
      if (reduced) {
        progress.setValue(1);
        return;
      }
      Animated.timing(progress, {
        toValue: 1,
        duration: enter,
        easing: EASE_OUT,
        useNativeDriver: true,
      }).start();
      return;
    }

    if (reduced) {
      progress.setValue(0);
      setRendered(false);
      return;
    }

    Animated.timing(progress, {
      toValue: 0,
      duration: exit,
      easing: EASE_OUT,
      useNativeDriver: true,
    }).start(({finished}) => {
      if (finished) {
        setRendered(false);
      }
    });
  }, [enter, exit, progress, reduced, visible]);

  return {rendered, progress};
}
