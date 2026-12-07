import {useState} from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {usePressAnimation} from '../../hooks/usePressAnimation';
import {cursorPointer, useTheme} from '../../theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface ButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'ghost';
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
  style,
}: ButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;
  const primary = variant === 'primary';
  const [pressed, setPressed] = useState(false);
  const {scale, onPressIn, onPressOut} = usePressAnimation(0.98);

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{disabled: isDisabled, busy: loading}}
      disabled={isDisabled}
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
        styles.base,
        !isDisabled && cursorPointer,
        {
          backgroundColor: primary ? theme.colors.accent : theme.colors.card,
          borderColor: primary ? 'transparent' : theme.colors.borderStrong,
          borderWidth: primary ? 0 : 1,
          opacity: isDisabled ? 0.65 : pressed ? 0.88 : 1,
        },
        primary && {
          shadowColor: theme.colors.accent,
          shadowOpacity: 0.3,
          shadowRadius: 14,
          shadowOffset: {width: 0, height: 8},
          elevation: 3,
        },
        style,
        {transform: [{scale}]},
      ]}>
      {loading ? (
        <ActivityIndicator
          color={primary ? theme.colors.onAccent : theme.colors.accentText}
        />
      ) : (
        <Text
          pointerEvents="none"
          style={[
            styles.label,
            {color: primary ? theme.colors.onAccent : theme.colors.ink2},
          ]}>
          {label}
        </Text>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 46,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    flexDirection: 'row',
    gap: 8,
  },
  label: {fontSize: 14.5, fontWeight: '600'},
});
