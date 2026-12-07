import {useEffect, useState} from 'react';
import {Animated, Pressable, StyleSheet, Text} from 'react-native';
import {useVisibilityAnimation} from '../../hooks/useVisibilityAnimation';
import {Button} from '../ui/Button';
import {Card} from '../ui/Card';
import {useTheme} from '../../theme';

interface EpisodeActionsProps {
  visible: boolean;
  title: string;
  episode: number;
  onClose: () => void;
  onStream: () => void;
  onDownload: () => void;
}

export function EpisodeActions({
  visible,
  title,
  episode,
  onClose,
  onStream,
  onDownload,
}: EpisodeActionsProps) {
  const theme = useTheme();
  const {rendered, progress} = useVisibilityAnimation(visible, {
    enter: 220,
    exit: 160,
  });
  const [lastContent, setLastContent] = useState({title, episode});
  // The parent clears its selection before the exit animation ends, so keep
  // the last visible values instead of flashing "Episodio 0" while fading out.
  useEffect(() => {
    if (visible) {
      setLastContent({title, episode});
    }
  }, [episode, title, visible]);
  const shownTitle = visible ? title : lastContent.title;
  const shownEpisode = visible ? episode : lastContent.episode;
  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1],
  });
  // Keep the scrim opaque until the card is almost gone; the download sheet
  // opens above it, so the grey background never dips during the handoff.
  const scrimOpacity = progress.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 1, 1],
  });

  if (!rendered) {return null;}

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        styles.overlay,
        {opacity: scrimOpacity},
      ]}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityViewIsModal>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Chiudi"
        onPress={onClose}
        style={[StyleSheet.absoluteFill, {backgroundColor: theme.colors.scrim}]}
      />

      <Animated.View
        style={[
          styles.cardWrap,
          {opacity: progress, transform: [{scale}]},
        ]}>
        <Card style={styles.card}>
          <Text style={[styles.eyebrow, {color: theme.colors.accentText}]}>
            Episodio {shownEpisode}
          </Text>
          <Text
            numberOfLines={2}
            style={[styles.title, {color: theme.colors.ink}]}>
            {shownTitle}
          </Text>
          <Text style={[styles.hint, {color: theme.colors.muted}]}>
            Come vuoi guardarlo?
          </Text>

          <Button label="Stream esegui" onPress={onStream} />
          <Button
            label="Scarica ed esegui"
            variant="ghost"
            onPress={onDownload}
          />

          <Button label="Annulla" variant="ghost" onPress={onClose} />
        </Card>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {zIndex: 30, justifyContent: 'center', alignItems: 'center', padding: 20},
  cardWrap: {width: '100%', maxWidth: 380},
  card: {width: '100%', gap: 12},
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  title: {fontSize: 18, fontWeight: '700', letterSpacing: -0.3},
  hint: {fontSize: 13, marginBottom: 2},
});
