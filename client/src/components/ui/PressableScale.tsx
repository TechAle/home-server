import type {ReactNode} from 'react';
import {
  Animated,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {usePressAnimation} from '../../hooks/usePressAnimation';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style' | 'onPressIn' | 'onPressOut'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  onPressIn?: (event: GestureResponderEvent) => void;
  onPressOut?: (event: GestureResponderEvent) => void;
};

/** Pressable with a 120ms scale feedback; no JS re-render per frame. */
export function PressableScale({
  children,
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  ...props
}: Props) {
  const {scale, onPressIn: animateIn, onPressOut: animateOut} =
    usePressAnimation(scaleTo);

  return (
    <AnimatedPressable
      {...props}
      onPressIn={event => {
        animateIn();
        onPressIn?.(event);
      }}
      onPressOut={event => {
        animateOut();
        onPressOut?.(event);
      }}
      style={[style, {transform: [{scale}]}]}>
      {children}
    </AnimatedPressable>
  );
}
