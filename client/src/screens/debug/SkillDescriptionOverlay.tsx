import {useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {Button} from '../../components/ui/Button';
import {cursorPointer, useTheme} from '../../theme';
import {DebugNotice} from './parts';

const MAX_DESCRIPTION = 2000;

export function SkillDescriptionOverlay({
  title,
  initialDescription,
  busy,
  error,
  offline,
  onSave,
  onClose,
}: {
  title: string;
  initialDescription: string;
  busy: boolean;
  error: string;
  offline: boolean;
  onSave: (description: string) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [draft, setDraft] = useState(initialDescription);

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.overlay]}
      accessibilityViewIsModal>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Chiudi descrizione"
        disabled={busy}
        onPress={onClose}
        style={[StyleSheet.absoluteFill, {backgroundColor: theme.colors.scrim}]}
      />
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.cardBorder,
            shadowColor: theme.colors.ink,
          },
        ]}>
        <View style={styles.head}>
          <View style={styles.titleWrap}>
            <Text style={[styles.eyebrow, {color: theme.colors.accentText}]}>
              Descrizione
            </Text>
            <Text
              numberOfLines={2}
              style={[styles.title, {color: theme.colors.ink}]}>
              {title}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Chiudi"
            disabled={busy}
            onPress={onClose}
            style={[styles.close, cursorPointer]}>
            <Text
              pointerEvents="none"
              style={[styles.closeText, {color: theme.colors.muted}]}>
              ×
            </Text>
          </Pressable>
        </View>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Scrivi una descrizione…"
          placeholderTextColor={theme.colors.inputPlaceholder}
          editable={!busy}
          multiline
          maxLength={MAX_DESCRIPTION}
          textAlignVertical="top"
          style={[
            styles.input,
            {
              color: theme.colors.ink,
              backgroundColor: theme.colors.inputBg,
              borderColor: theme.colors.borderStrong,
            },
          ]}
        />
        <View style={styles.meta}>
          <Text style={[styles.count, {color: theme.colors.muted}]}>
            {draft.length}/{MAX_DESCRIPTION}
          </Text>
          {offline ? (
            <Text style={[styles.count, {color: theme.colors.warnText}]}>
              Offline: salvataggio disabilitato
            </Text>
          ) : null}
        </View>
        {error ? <DebugNotice tone="danger">{error}</DebugNotice> : null}
        <View style={styles.actions}>
          <Button
            label="Salva"
            onPress={() => onSave(draft)}
            loading={busy}
            disabled={busy || offline}
          />
          <Button
            label="Annulla"
            variant="ghost"
            onPress={onClose}
            disabled={busy}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    zIndex: 40,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 520,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 10,
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: {width: 0, height: 12},
  },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleWrap: {flexShrink: 1, gap: 2},
  eyebrow: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  title: {fontSize: 18, fontWeight: '700', letterSpacing: -0.3},
  close: {paddingHorizontal: 6, paddingVertical: 2},
  closeText: {fontSize: 20, fontWeight: '600', lineHeight: 22},
  input: {
    minHeight: 150,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    lineHeight: 19,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  count: {fontSize: 11},
  actions: {flexDirection: 'row', justifyContent: 'flex-end', gap: 8},
});
