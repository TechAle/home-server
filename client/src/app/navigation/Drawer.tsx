import {Animated, Pressable, StyleSheet, Text, View} from 'react-native';
import {Brand} from '../../components/ui/Brand';
import {PressableScale} from '../../components/ui/PressableScale';
import {useVisibilityAnimation} from '../../hooks/useVisibilityAnimation';
import {cursorPointer, useTheme} from '../../theme';
import {MAIN_NAV} from './routes';
import type {MainRoute} from '../../types/navigation';

interface DrawerProps {
  open: boolean;
  active: MainRoute;
  onNavigate: (route: MainRoute) => void;
  onClose: () => void;
  onLogout: () => void;
  offline?: boolean;
}

export function Drawer({
  open,
  active,
  onNavigate,
  onClose,
  onLogout,
  offline = false,
}: DrawerProps) {
  const theme = useTheme();
  const {rendered, progress} = useVisibilityAnimation(open, {
    enter: 260,
    exit: 180,
  });
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-320, 0],
  });

  if (!rendered) {return null;}

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.overlay, {opacity: progress}]}
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityViewIsModal>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Chiudi menu"
        onPress={onClose}
        style={[
          StyleSheet.absoluteFill,
          {backgroundColor: theme.colors.scrim},
        ]}
      />

      <Animated.View
        style={[
          styles.panel,
          {
            backgroundColor: theme.colors.card,
            borderRightColor: theme.colors.line,
            transform: [{translateX}],
          },
        ]}>
        <View style={styles.head}>
          <Brand />
          <PressableScale
            accessibilityRole="button"
            onPress={onClose}
            hitSlop={8}
            style={cursorPointer}>
            <Text pointerEvents="none" style={[styles.close, {color: theme.colors.muted}]}>✕</Text>
          </PressableScale>
        </View>

        <View style={styles.items}>
          {MAIN_NAV.map(item => {
            const selected = item.id === active;
            const disabled = offline && item.id !== 'anilist';
            return (
              <PressableScale
                key={item.id}
                disabled={disabled}
                accessibilityState={{disabled, selected}}
                onPress={() => onNavigate(item.id)}
                style={[
                  styles.item,
                  !disabled && cursorPointer,
                  selected && {backgroundColor: theme.colors.accentSoft},
                  disabled && {opacity: 0.35},
                ]}>
                <Text
                  pointerEvents="none"
                  style={[
                    styles.itemText,
                    {
                      color: selected
                        ? theme.colors.accentText
                        : theme.colors.ink2,
                      fontWeight: selected ? '700' : '600',
                    },
                  ]}>
                  {item.label}
                </Text>
              </PressableScale>
            );
          })}
        </View>

        <PressableScale
          accessibilityRole="button"
          onPress={onLogout}
          style={[styles.logout, cursorPointer, {borderTopColor: theme.colors.line}]}>
          <Text pointerEvents="none" style={[styles.logoutText, {color: theme.colors.dangerText}]}>
            Esci
          </Text>
        </PressableScale>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {zIndex: 30},
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 290,
    maxWidth: '82%',
    padding: 18,
    gap: 12,
    borderRightWidth: 1,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  close: {fontSize: 16},
  items: {gap: 4},
  item: {paddingHorizontal: 12, paddingVertical: 11, borderRadius: 10},
  itemText: {fontSize: 13.5, fontWeight: '600'},
  logout: {marginTop: 'auto', paddingTop: 14, borderTopWidth: 1},
  logoutText: {fontSize: 13, fontWeight: '600'},
});
