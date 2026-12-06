import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  NativeEventEmitter,
  NativeModules,
  Platform,
} from 'react-native';

/** Fullscreen chrome: hide the controls after inactivity, reveal on activity. */
export function usePlayerChrome(fullscreen: boolean) {
  const controlsOpacity = useRef(new Animated.Value(1)).current;
  const controlsVisibleRef = useRef(true);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mouseEmitter = useMemo(() => {
    if (Platform.OS !== 'macos' || !NativeModules.MouseActivity) {
      return null;
    }
    return new NativeEventEmitter(NativeModules.MouseActivity);
  }, []);

  const hideControls = useCallback(() => {
    controlsVisibleRef.current = false;
    setControlsVisible(false);
    Animated.timing(controlsOpacity, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [controlsOpacity]);

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
    }
    hideTimer.current = setTimeout(hideControls, 5000);
  }, [hideControls]);

  const showControls = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    if (!controlsVisibleRef.current) {
      controlsVisibleRef.current = true;
      setControlsVisible(true);
      Animated.timing(controlsOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();
    }
    scheduleHide();
  }, [controlsOpacity, scheduleHide]);

  const onActivity = useCallback(() => {
    if (fullscreen) {
      showControls();
    }
  }, [fullscreen, showControls]);

  // Stop the native-driven opacity before the view detaches.
  useLayoutEffect(
    () => () => {
      controlsOpacity.stopAnimation();
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
    },
    [controlsOpacity],
  );

  useEffect(() => {
    if (!fullscreen) {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      controlsOpacity.setValue(1);
      controlsVisibleRef.current = true;
      setControlsVisible(true);
      return;
    }

    showControls();
    return () => {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
    };
  }, [fullscreen, controlsOpacity, showControls]);

  useEffect(() => {
    if (!fullscreen || !mouseEmitter) {
      return;
    }
    const subscription = mouseEmitter.addListener('mouseMoved', onActivity);
    return () => subscription.remove();
  }, [fullscreen, mouseEmitter, onActivity]);

  return {controlsOpacity, controlsVisible, onActivity};
}
