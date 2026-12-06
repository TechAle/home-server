import {Animated, Pressable, StyleSheet, Text, View} from 'react-native';
import {cursorNone, cursorPointer} from '../../theme';

export function FullscreenChrome({
  controlsOpacity,
  controlsVisible,
  nextLoading,
  nextError,
  onNext,
  onExit,
}: {
  controlsOpacity: Animated.Value;
  controlsVisible: boolean;
  nextLoading: boolean;
  nextError: string;
  onNext: () => void;
  onExit: () => void;
}) {
  return (
    <>
      <Animated.View
        pointerEvents={controlsVisible ? 'box-none' : 'none'}
        style={[StyleSheet.absoluteFill, {opacity: controlsOpacity}]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Prossimo episodio"
          disabled={nextLoading}
          onPress={onNext}
          style={[
            styles.next,
            nextLoading ? styles.nextLoading : cursorPointer,
          ]}>
          <Text pointerEvents="none" style={styles.nextText}>
            {nextLoading ? '…' : '→'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Esci da schermo intero"
          onPress={onExit}
          style={[styles.exit, cursorPointer]}>
          <Text pointerEvents="none" style={styles.exitText}>
            ✕
          </Text>
        </Pressable>
        {nextError ? <Text style={styles.error}>{nextError}</Text> : null}
      </Animated.View>

      {!controlsVisible ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, cursorNone]} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  next: {
    position: 'absolute',
    right: 10,
    top: 10,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 52,
  },
  nextLoading: {opacity: 0.6},
  nextText: {color: '#fff', fontSize: 16, fontWeight: '700', lineHeight: 18},
  exit: {
    position: 'absolute',
    top: 10,
    right: 42,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 52,
  },
  exitText: {color: '#fff', fontSize: 13},
  error: {
    position: 'absolute',
    top: 44,
    left: 20,
    right: 20,
    color: '#ff8f95',
    textAlign: 'center',
    fontSize: 12.5,
    zIndex: 51,
  },
});
