import {useEffect, useMemo, useState} from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import {Button} from '../../../components/ui/Button';
import {Panel} from '../../../components/ui/Panel';
import {errorMessage} from '../../../lib/errors';
import {
  useSkills,
  useSyncProjects,
  useUpdateSkills,
} from '../../../queries/skills';
import {useAuthStore} from '../../../store/auth';
import {cursorPointer, useTheme} from '../../../theme';
import type {SkillEntry, SkillsCatalog} from '../../../types/api';
import {DebugAction, DebugNotice, DebugPill} from '../parts';

const MAX_DESCRIPTION = 2000;

function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

export function SkillsPanel({style}: {style?: StyleProp<ViewStyle>}) {
  const theme = useTheme();
  const offline = useAuthStore(state => state.offline);
  const skillsQuery = useSkills();
  const updateSkills = useUpdateSkills();
  const syncProjects = useSyncProjects();
  const [skills, setSkills] = useState<SkillsCatalog>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [descriptionSlug, setDescriptionSlug] = useState<string | null>(null);
  const [descriptionDraft, setDescriptionDraft] = useState('');
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  const [descriptionError, setDescriptionError] = useState('');

  useEffect(() => {
    if (skillsQuery.data) {
      setSkills(skillsQuery.data);
    }
  }, [skillsQuery.data]);

  const entries = useMemo(
    () =>
      Object.entries(skills)
        .map(([slug, entry]) => ({slug, ...entry}))
        .sort((a, b) => a.name.localeCompare(b.name, 'it')),
    [skills],
  );
  const rated = entries.filter(entry => entry.score !== null).length;
  const favourites = entries.filter(entry => entry.favourite).length;
  const descriptionSkill = descriptionSlug ? skills[descriptionSlug] : undefined;

  const save = async (
    slug: string,
    patch: Partial<Pick<SkillEntry, 'score' | 'favourite'>>,
  ) => {
    if (busy || offline) {
      return;
    }
    const current = skills[slug];
    if (!current) {
      return;
    }
    const next = {...current, ...patch};
    setSkills(previous => ({...previous, [slug]: next}));
    setBusy(true);
    setFeedback('');
    try {
      const catalog = await updateSkills.mutateAsync({
        [slug]: {
          score: next.score,
          favourite: next.favourite,
          description: next.description,
        },
      });
      setSkills(catalog);
      setFeedback(`${next.name}: salvato.`);
    } catch (error) {
      setFeedback(errorMessage(error));
      setSkills(previous => ({...previous, [slug]: current}));
    } finally {
      setBusy(false);
    }
  };

  const changeScore = (slug: string, delta: number) => {
    const current = skills[slug];
    if (!current) {
      return;
    }
    if (current.score === null) {
      if (delta > 0) {
        void save(slug, {score: 1});
      }
      return;
    }
    const score = Math.min(5, Math.max(1, current.score + delta));
    if (score !== current.score) {
      void save(slug, {score});
    }
  };

  const openDescription = (slug: string) => {
    const current = skills[slug];
    if (!current) {
      return;
    }
    setDescriptionSlug(slug);
    setDescriptionDraft(current.description);
    setDescriptionError('');
  };

  const closeDescription = () => {
    if (descriptionBusy) {
      return;
    }
    setDescriptionSlug(null);
    setDescriptionError('');
  };

  const saveDescription = async () => {
    const slug = descriptionSlug;
    if (!slug || descriptionBusy || offline) {
      return;
    }
    const current = skills[slug];
    if (!current) {
      setDescriptionSlug(null);
      return;
    }
    const next = {...current, description: descriptionDraft};
    setDescriptionBusy(true);
    setDescriptionError('');
    setSkills(previous => ({...previous, [slug]: next}));
    try {
      const catalog = await updateSkills.mutateAsync({
        [slug]: {description: descriptionDraft},
      });
      setSkills(catalog);
      setDescriptionSlug(null);
      setFeedback(`${current.name}: descrizione salvata.`);
    } catch (error) {
      setDescriptionError(errorMessage(error));
      setSkills(previous => ({...previous, [slug]: current}));
    } finally {
      setDescriptionBusy(false);
    }
  };

  const refreshProjects = async () => {
    if (busy || offline) {
      return;
    }
    setBusy(true);
    setFeedback('');
    try {
      const summary = await syncProjects.mutateAsync();
      const refreshed = await skillsQuery.refetch();
      if (refreshed.data) {
        setSkills(refreshed.data);
      }
      setFeedback(
        `Progetti aggiornati: ${summary.count} (${summary.removed} rimossi, ${summary.skipped.length} saltati).`,
      );
    } catch (error) {
      setFeedback(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Panel
        eyebrow="Portfolio"
        title="Competenze"
        status={
          <DebugPill
            online={!offline && !skillsQuery.isError}
            label={
              offline
                ? 'offline'
                : skillsQuery.isPending
                  ? 'carico'
                  : `${rated}/${entries.length} valutate · ${favourites} preferite`
            }
          />
        }
        actions={
          <DebugAction
            label="Aggiorna progetti"
            onPress={refreshProjects}
            disabled={busy || offline}
          />
        }
        style={style}>
        <DebugNotice>
          Valuta ogni stack da 1 a 5 (passo 0,5), segna i preferiti e scrivi una
          descrizione. Il salvataggio è immediato.
        </DebugNotice>
        {skillsQuery.isError ? (
          <DebugNotice tone="danger">
            {errorMessage(skillsQuery.error)}
          </DebugNotice>
        ) : null}
        {!skillsQuery.isPending && entries.length === 0 && !skillsQuery.isError ? (
          <DebugNotice>
            Nessuno stack disponibile. Premi “Aggiorna progetti” per sincronizzare
            i portfolio.
          </DebugNotice>
        ) : null}
        <View style={styles.grid}>
          {entries.map(entry => (
            <View
              key={entry.slug}
              style={[
                styles.row,
                {borderColor: theme.colors.line, backgroundColor: theme.colors.inputBg},
              ]}>
              <Text
                numberOfLines={1}
                style={[styles.name, {color: theme.colors.ink}]}>
                {entry.name}
              </Text>
              <View style={styles.controls}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Diminuisci voto di ${entry.name}`}
                  disabled={
                    busy ||
                    offline ||
                    entry.score === null ||
                    entry.score <= 1
                  }
                  onPress={() => changeScore(entry.slug, -0.5)}
                  style={[
                    styles.step,
                    cursorPointer,
                    {
                      borderColor: theme.colors.borderStrong,
                      opacity:
                        busy ||
                        offline ||
                        entry.score === null ||
                        entry.score <= 1
                          ? 0.35
                          : 1,
                    },
                  ]}>
                  <Text
                    pointerEvents="none"
                    style={[styles.stepText, {color: theme.colors.ink}]}>
                    −
                  </Text>
                </Pressable>
                <Text
                  style={[
                    styles.score,
                    {
                      color:
                        entry.score === null ? theme.colors.muted : theme.colors.ink,
                    },
                  ]}>
                  {entry.score === null ? '—' : formatScore(entry.score)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Aumenta voto di ${entry.name}`}
                  disabled={
                    busy ||
                    offline ||
                    (entry.score !== null && entry.score >= 5)
                  }
                  onPress={() => changeScore(entry.slug, 0.5)}
                  style={[
                    styles.step,
                    cursorPointer,
                    {
                      borderColor: theme.colors.borderStrong,
                      opacity:
                        busy ||
                        offline ||
                        (entry.score !== null && entry.score >= 5)
                          ? 0.35
                          : 1,
                    },
                  ]}>
                  <Text
                    pointerEvents="none"
                    style={[styles.stepText, {color: theme.colors.ink}]}>
                    +
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Azzera voto di ${entry.name}`}
                  disabled={busy || offline || entry.score === null}
                  onPress={() => void save(entry.slug, {score: null})}
                  style={[
                    styles.step,
                    cursorPointer,
                    {
                      borderColor: theme.colors.borderStrong,
                      opacity:
                        busy || offline || entry.score === null ? 0.35 : 1,
                    },
                  ]}>
                  <Text
                    pointerEvents="none"
                    style={[styles.stepText, {color: theme.colors.muted}]}>
                    ×
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Descrizione di ${entry.name}`}
                  accessibilityState={{selected: Boolean(entry.description)}}
                  disabled={busy}
                  onPress={() => openDescription(entry.slug)}
                  style={[
                    styles.step,
                    cursorPointer,
                    {
                      borderColor: entry.description
                        ? theme.colors.accentText
                        : theme.colors.borderStrong,
                      backgroundColor: entry.description
                        ? theme.colors.accentSoft
                        : 'transparent',
                      opacity: busy ? 0.35 : 1,
                    },
                  ]}>
                  <Text
                    pointerEvents="none"
                    style={[
                      styles.stepText,
                      {
                        color: entry.description
                          ? theme.colors.accentText
                          : theme.colors.muted,
                      },
                    ]}>
                    ≡
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    entry.favourite
                      ? `Rimuovi ${entry.name} dai preferiti`
                      : `Aggiungi ${entry.name} ai preferiti`
                  }
                  accessibilityState={{selected: entry.favourite}}
                  disabled={busy || offline}
                  onPress={() =>
                    void save(entry.slug, {favourite: !entry.favourite})
                  }
                  style={[
                    styles.favourite,
                    cursorPointer,
                    {opacity: busy || offline ? 0.35 : 1},
                  ]}>
                  <Text
                    pointerEvents="none"
                    style={[
                      styles.favouriteText,
                      {color: entry.favourite ? theme.colors.warn : theme.colors.muted},
                    ]}>
                    {entry.favourite ? '★' : '☆'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
        {feedback ? <DebugNotice>{feedback}</DebugNotice> : null}
      </Panel>

      <Modal
        visible={descriptionSlug !== null}
        transparent
        animationType="fade"
        onRequestClose={closeDescription}>
        <View style={[styles.modalBackdrop, {backgroundColor: theme.colors.scrim}]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Chiudi descrizione"
            onPress={closeDescription}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.cardBorder,
                shadowColor: theme.colors.ink,
              },
            ]}>
            <View style={styles.modalHead}>
              <View style={styles.modalTitleWrap}>
                <Text style={[styles.modalEyebrow, {color: theme.colors.accentText}]}>
                  Descrizione
                </Text>
                <Text
                  numberOfLines={2}
                  style={[styles.modalTitle, {color: theme.colors.ink}]}>
                  {descriptionSkill?.name ?? 'Competenza'}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chiudi"
                disabled={descriptionBusy}
                onPress={closeDescription}
                style={[styles.modalClose, cursorPointer]}>
                <Text
                  pointerEvents="none"
                  style={[styles.modalCloseText, {color: theme.colors.muted}]}>
                  ×
                </Text>
              </Pressable>
            </View>
            <TextInput
              value={descriptionDraft}
              onChangeText={setDescriptionDraft}
              placeholder="Scrivi una descrizione…"
              placeholderTextColor={theme.colors.inputPlaceholder}
              editable={!descriptionBusy}
              multiline
              maxLength={MAX_DESCRIPTION}
              textAlignVertical="top"
              style={[
                styles.descriptionInput,
                {
                  color: theme.colors.ink,
                  backgroundColor: theme.colors.inputBg,
                  borderColor: theme.colors.borderStrong,
                },
              ]}
            />
            <View style={styles.modalMeta}>
              <Text style={[styles.modalCount, {color: theme.colors.muted}]}>
                {descriptionDraft.length}/{MAX_DESCRIPTION}
              </Text>
              {offline ? (
                <Text style={[styles.modalCount, {color: theme.colors.warnText}]}>
                  Offline: salvataggio disabilitato
                </Text>
              ) : null}
            </View>
            {descriptionError ? (
              <DebugNotice tone="danger">{descriptionError}</DebugNotice>
            ) : null}
            <View style={styles.modalActions}>
              <Button
                label="Salva"
                onPress={() => void saveDescription()}
                loading={descriptionBusy}
                disabled={descriptionBusy || offline}
              />
              <Button
                label="Annulla"
                variant="ghost"
                onPress={closeDescription}
                disabled={descriptionBusy}
              />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 4},
  row: {
    flexGrow: 1,
    flexBasis: 260,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  name: {flex: 1, fontSize: 12.5, fontWeight: '600'},
  controls: {flexDirection: 'row', alignItems: 'center', gap: 3},
  step: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {fontSize: 12, fontWeight: '700', lineHeight: 15},
  score: {
    minWidth: 22,
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  favourite: {width: 24, height: 22, alignItems: 'center', justifyContent: 'center'},
  favouriteText: {fontSize: 16, lineHeight: 19},
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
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
  modalHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  modalTitleWrap: {flexShrink: 1, gap: 2},
  modalEyebrow: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  modalTitle: {fontSize: 18, fontWeight: '700', letterSpacing: -0.3},
  modalClose: {paddingHorizontal: 6, paddingVertical: 2},
  modalCloseText: {fontSize: 20, fontWeight: '600', lineHeight: 22},
  descriptionInput: {
    minHeight: 150,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    lineHeight: 19,
  },
  modalMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  modalCount: {fontSize: 11},
  modalActions: {flexDirection: 'row', justifyContent: 'flex-end', gap: 8},
});
