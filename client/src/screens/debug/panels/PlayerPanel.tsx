import {StyleSheet, View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import {Panel} from '../../../components/ui/Panel';
import {useSettingsStore} from '../../../store/settings';
import {DebugAction, DebugNotice} from '../parts';

export function PlayerPanel({style}: {style?: StyleProp<ViewStyle>}) {
  const autoSkipIntro = useSettingsStore(state => state.autoSkipIntro);
  const autoSkipOutro = useSettingsStore(state => state.autoSkipOutro);
  const autoNextEpisode = useSettingsStore(state => state.autoNextEpisode);
  const toggleAutoSkipIntro = useSettingsStore(
    state => state.toggleAutoSkipIntro,
  );
  const toggleAutoSkipOutro = useSettingsStore(
    state => state.toggleAutoSkipOutro,
  );
  const toggleAutoNextEpisode = useSettingsStore(
    state => state.toggleAutoNextEpisode,
  );

  return (
    <Panel eyebrow="Player" title="Preferenze" style={style}>
      <View style={styles.actions}>
        <DebugAction
          label={`Auto skip intro: ${autoSkipIntro ? 'ON' : 'OFF'}`}
          onPress={toggleAutoSkipIntro}
        />
        <DebugAction
          label={`Auto skip outro: ${autoSkipOutro ? 'ON' : 'OFF'}`}
          onPress={toggleAutoSkipOutro}
        />
        <DebugAction
          label={`Auto next episode: ${autoNextEpisode ? 'ON' : 'OFF'}`}
          onPress={toggleAutoNextEpisode}
        />
      </View>
      <DebugNotice>
        Solo video scaricati. Auto next va al successivo a fine episodio o dopo
        il salto dell’outro.
      </DebugNotice>
    </Panel>
  );
}

const styles = StyleSheet.create({
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6},
});
