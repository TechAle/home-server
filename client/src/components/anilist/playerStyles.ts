import {StyleSheet} from 'react-native';
import {playerColors} from '../../theme';

export const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 40,
    backgroundColor: playerColors.background,
  },
  video: {flex: 1},
  notice: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: playerColors.dangerBg,
  },
  noticeText: {fontSize: 12, color: playerColors.dangerText},
  skipButton: {
    position: 'absolute',
    left: 16,
    bottom: '25%',
    zIndex: 60,
    backgroundColor: playerColors.scrim,
    borderWidth: 1,
    borderColor: playerColors.skipBorder,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  skipText: {
    color: playerColors.onScrim,
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  loadingText: {fontSize: 12.5, color: playerColors.muted},
  action: {fontSize: 13, fontWeight: '600', color: playerColors.text},
  errorOverlay: {backgroundColor: playerColors.errorScrim},
  error: {fontSize: 13, color: playerColors.dangerText, textAlign: 'center'},
});
