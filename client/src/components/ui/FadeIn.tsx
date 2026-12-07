import type {ReactNode} from 'react';
import {Animated, type StyleProp, type ViewStyle} from 'react-native';
import {useEnterAnimation} from '../../hooks/useEnterAnimation';

/**
 * Mount-only entrance. Keep it for occasional surfaces (splash, cards, skip
 * buttons), not for rows that remount on every tab switch.
 */
export function FadeIn({
  children,
  style,
  duration,
  offset = 8,
  scaleFrom = 1,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  duration?: number;
  offset?: number;
  scaleFrom?: number;
}) {
  const {opacity, translateY, scale} = useEnterAnimation({
    duration,
    offset,
    scaleFrom,
  });

  return (
    <Animated.View
      style={[
        style,
        {
          opacity,
          transform: [{translateY}, {scale}],
        },
      ]}>
      {children}
    </Animated.View>
  );
}
