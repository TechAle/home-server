import {useEffect, useState} from 'react';
import {AccessibilityInfo} from 'react-native';

const FORCE_REDUCED = process.env.NODE_ENV === 'test';

/**
 * Tracks the platform reduce-motion setting. Jest runs with motion reduced so
 * animations resolve immediately instead of leaving timers open.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(FORCE_REDUCED);

  useEffect(() => {
    if (FORCE_REDUCED) {
      return;
    }

    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(value => {
        if (active) {
          setReduced(value);
        }
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      value => setReduced(value),
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return reduced;
}
