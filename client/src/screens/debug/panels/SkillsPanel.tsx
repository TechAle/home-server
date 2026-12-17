import {useEffect, useMemo, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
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

export interface SkillDescriptionRequest {
  slug: string;
  name: string;
  description: string;
  onSave: (description: string) => Promise<void>;
}

function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

export function SkillsPanel({
  style,
  onEditDescription,
}: {
  style?: StyleProp<ViewStyle>;
  onEditDescription?: (request: SkillDescriptionRequest) => void;
}) {
  const theme = useTheme();
  const offline = useAuthStore(state => state.offline);
  const skillsQuery = useSkills();
  const updateSkills = useUpdateSkills();
  const syncProjects = useSyncProjects();
  const [skills, setSkills] = useState<SkillsCatalog>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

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

  const saveDescription = async (slug: string, description: string) => {
    const current = skills[slug];
    if (!current) {
      throw new Error('Competenza non più disponibile.');
    }
    const next = {...current, description};
    setSkills(previous => ({...previous, [slug]: next}));
    try {
      const catalog = await updateSkills.mutateAsync({
        [slug]: {description},
      });
      setSkills(catalog);
      setFeedback(`${current.name}: descrizione salvata.`);
    } catch (error) {
      setSkills(previous => ({...previous, [slug]: current}));
      throw error;
    }
  };

  const openDescription = (slug: string) => {
    const current = skills[slug];
    if (!current) {
      return;
    }
    onEditDescription?.({
      slug,
      name: current.name,
      description: current.description,
      onSave: description => saveDescription(slug, description),
    });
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
});
