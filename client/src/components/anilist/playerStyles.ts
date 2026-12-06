import {StyleSheet} from 'react-native';

export const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 40,
    backgroundColor: '#000',
  },
  video: {flex: 1},
  notice: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: 'rgba(229, 72, 77, 0.16)',
  },
  noticeText: {fontSize: 12, color: '#ff8f95'},
  skipButton: {
    position: 'absolute',
    left: 16,
    bottom: '25%',
    zIndex: 60,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  skipText: {
    color: '#fff',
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
  loadingText: {fontSize: 12.5, color: '#93a9c9'},
  action: {fontSize: 13, fontWeight: '600', color: '#e8f0fc'},
  errorOverlay: {backgroundColor: 'rgba(0, 0, 0, 0.82)'},
  error: {fontSize: 13, color: '#ff8f95', textAlign: 'center'},
});
