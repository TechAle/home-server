import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {useTheme} from '../../theme';
import {Background} from './Background';
import {Brand} from './Brand';
import {Card} from './Card';
import {FadeIn} from './FadeIn';

export function Splash() {
  const theme = useTheme();

  return (
    <View style={styles.root}>
      <Background variant="login" />
      <View style={styles.center}>
        <FadeIn style={styles.cardWrap} offset={8} scaleFrom={0.98}>
          <Card style={styles.card}>
            <Brand size={17} />
            <ActivityIndicator color={theme.colors.accent} />
            <Text style={[styles.text, {color: theme.colors.muted}]}>
              Verifica della sessione…
            </Text>
          </Card>
        </FadeIn>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1},
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  cardWrap: {width: '100%', maxWidth: 360},
  card: {width: '100%', alignItems: 'center', gap: 16},
  text: {fontSize: 13},
});
