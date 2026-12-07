import {Pressable, StyleSheet, Text, View} from 'react-native';
import {cursorPointer, playerColors} from '../../theme';

export function PlayerToolbar({
  title,
  episode,
  episodes,
  nextLoading,
  hasLocalFile,
  onFullscreen,
  onOpenBrowser,
  onClose,
  onPrev,
  onNext,
  onPick,
}: {
  title: string;
  episode: number;
  episodes: number;
  nextLoading: boolean;
  hasLocalFile: boolean;
  onFullscreen: () => void;
  onOpenBrowser: () => void;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onPick: () => void;
}) {
  return (
    <>
      <View style={styles.bar}>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Schermo intero"
          onPress={onFullscreen}
          style={cursorPointer}>
          <Text pointerEvents="none" style={styles.action}>
            ⛶
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onOpenBrowser}
          style={cursorPointer}>
          <Text
            pointerEvents="none"
            style={[styles.action, {color: playerColors.accent}]}>
            Browser
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Chiudi"
          onPress={onClose}
          style={cursorPointer}>
          <Text pointerEvents="none" style={styles.action}>
            ✕
          </Text>
        </Pressable>
      </View>

      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          disabled={episode <= 1 || nextLoading}
          onPress={onPrev}
          style={episode <= 1 ? undefined : cursorPointer}>
          <Text
            pointerEvents="none"
            style={[
              styles.controlText,
              {color: playerColors.accent, opacity: episode <= 1 ? 0.4 : 1},
            ]}>
            ‹ Prec.
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Scegli episodio"
          onPress={onPick}
          style={[styles.episodeButton, cursorPointer]}>
          <Text pointerEvents="none" style={styles.controlText}>
            Ep. {episode}
            {episodes > 0 ? ` / ${episodes}` : ''}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Prossimo episodio"
          disabled={nextLoading}
          onPress={onNext}
          style={nextLoading ? undefined : cursorPointer}>
          <Text
            pointerEvents="none"
            style={[
              styles.controlText,
              {color: playerColors.accent, opacity: nextLoading ? 0.6 : 1},
            ]}>
            {nextLoading ? '…' : 'Pross. ›'}
          </Text>
        </Pressable>
        {hasLocalFile ? <Text style={styles.keyHint}>Spazio · ←/→ 5s</Text> : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: playerColors.background,
  },
  title: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: playerColors.text,
  },
  keyHint: {fontSize: 11, fontWeight: '600', color: playerColors.muted},
  action: {fontSize: 13, fontWeight: '600', color: playerColors.text},
  controls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: playerColors.background,
    borderBottomWidth: 1,
    borderBottomColor: playerColors.surface,
  },
  controlText: {fontSize: 12.5, fontWeight: '600', color: playerColors.text},
  episodeButton: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: playerColors.border,
  },
});
