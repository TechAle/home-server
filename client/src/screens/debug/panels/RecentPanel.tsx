import {StyleSheet, Text, View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import {Panel} from '../../../components/ui/Panel';
import {useNotificationStatus} from '../../../queries/notifications';
import {useTheme} from '../../../theme';
import {DebugNotice, time} from '../parts';

export function RecentPanel({style}: {style?: StyleProp<ViewStyle>}) {
  const theme = useTheme();
  const status = useNotificationStatus().data;
  const recent = status?.recent ?? [];

  return (
    <Panel
      eyebrow="Registro"
      title={`Ultimi inviati (${recent.length})`}
      style={style}>
      {recent.length ? (
        recent.map(item => (
          <View
            key={item.id}
            style={[styles.item, {borderColor: theme.colors.line}]}>
            <View style={styles.head}>
              <Text
                numberOfLines={1}
                style={[styles.title, {color: theme.colors.ink}]}>
                {item.title}
              </Text>
              <Text style={[styles.time, {color: theme.colors.muted}]}>
                {time(item.createdAt)}
              </Text>
            </View>
            <Text style={[styles.body, {color: theme.colors.ink2}]}>
              {item.body}
            </Text>
          </View>
        ))
      ) : (
        <DebugNotice>
          Nessuna notifica pubblicata in questa sessione.
        </DebugNotice>
      )}
    </Panel>
  );
}

const styles = StyleSheet.create({
  item: {borderWidth: 1, borderRadius: 9, padding: 10, gap: 3},
  head: {flexDirection: 'row', gap: 8, alignItems: 'baseline'},
  title: {fontSize: 12.5, fontWeight: '700', flex: 1},
  time: {fontSize: 10.5},
  body: {fontSize: 12, lineHeight: 16},
});
