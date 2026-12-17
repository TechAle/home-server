import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import type {SkillUpdates} from '../../../api/skills';
import {DebugAction, DebugNotice, DebugPill} from '../parts';

export interface SkillDescriptionRequest {
  slug: string;
  name: string;
  description: string;
  onSave: (description: string) => Promise<void>;
}

const DEBOUNCE_MS = 5000;

function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

function sameEntry(a: SkillEntry, b: SkillEntry): boolean {
  return (
    a.score === b.score &&
    a.favourite === b.favourite &&
    a.description === b.description
  );
}

const SkillRow = memo(
  function SkillRow({
    slug,
    entry,
    offline,
    onScore,
    onClear,
    onToggleFavourite,
    onOpenDescription,
  }: {
    slug: string;
    entry: SkillEntry;
    offline: boolean;
    onScore: (slug: string, delta: number) => void;
    onClear: (slug: string) => void;
    onToggleFavourite: (slug: string) => void;
    onOpenDescription: (slug: string) => void;
  }) {
    const theme = useTheme();
    const canDecrease =
      !offline && entry.score !== null && entry.score > 1;
    const canIncrease =
      !offline && (entry.score === null || entry.score < 5);

    return (
      <View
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
            disabled={!canDecrease}
            onPress={() => onScore(slug, -0.5)}
            style={[
              styles.step,
              cursorPointer,
              {
                borderColor: theme.colors.borderStrong,
                opacity: canDecrease ? 1 : 0.35,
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
                color: entry.score === null ? theme.colors.muted : theme.colors.ink,
              },
            ]}>
            {entry.score === null ? '—' : formatScore(entry.score)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Aumenta voto di ${entry.name}`}
            disabled={!canIncrease}
            onPress={() => onScore(slug, 0.5)}
            style={[
              styles.step,
              cursorPointer,
              {
                borderColor: theme.colors.borderStrong,
                opacity: canIncrease ? 1 : 0.35,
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
            disabled={offline || entry.score === null}
            onPress={() => onClear(slug)}
            style={[
              styles.step,
              cursorPointer,
              {
                borderColor: theme.colors.borderStrong,
                opacity: offline || entry.score === null ? 0.35 : 1,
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
            onPress={() => onOpenDescription(slug)}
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
            disabled={offline}
            onPress={() => onToggleFavourite(slug)}
            style={[
              styles.favourite,
              cursorPointer,
              {opacity: offline ? 0.35 : 1},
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
    );
  },
  (previous, next) =>
    previous.slug === next.slug &&
    previous.offline === next.offline &&
    previous.entry.name === next.entry.name &&
    previous.entry.score === next.entry.score &&
    previous.entry.favourite === next.entry.favourite &&
    previous.entry.description === next.entry.description &&
    previous.onScore === next.onScore &&
    previous.onClear === next.onClear &&
    previous.onToggleFavourite === next.onToggleFavourite &&
    previous.onOpenDescription === next.onOpenDescription,
);

export function SkillsPanel({
  style,
  onEditDescription,
}: {
  style?: StyleProp<ViewStyle>;
  onEditDescription?: (request: SkillDescriptionRequest) => void;
}) {
  const offline = useAuthStore(state => state.offline);
  const skillsQuery = useSkills();
  const updateSkills = useUpdateSkills();
  const syncProjects = useSyncProjects();
  const [drafts, setDrafts] = useState<SkillsCatalog>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState('');

  const serverSkills = skillsQuery.data ?? {};
  const merged = useMemo(
    () => ({...serverSkills, ...drafts}),
    [serverSkills, drafts],
  );
  const entries = useMemo(
    () =>
      Object.entries(merged)
        .map(([slug, entry]) => ({slug, ...entry}))
        .sort((a, b) => a.name.localeCompare(b.name, 'it')),
    [merged],
  );
  const rated = entries.filter(entry => entry.score !== null).length;
  const favourites = entries.filter(entry => entry.favourite).length;

  const serverRef = useRef<SkillsCatalog>(serverSkills);
  const draftsRef = useRef<SkillsCatalog>(drafts);
  const mergedRef = useRef<SkillsCatalog>(merged);
  const offlineRef = useRef(offline);
  const onEditDescriptionRef = useRef(onEditDescription);
  const pendingRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef<Promise<void> | null>(null);
  const mutateRef = useRef(updateSkills.mutateAsync);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  serverRef.current = serverSkills;
  draftsRef.current = drafts;
  mergedRef.current = merged;
  offlineRef.current = offline;
  onEditDescriptionRef.current = onEditDescription;
  mutateRef.current = updateSkills.mutateAsync;

  const flush = useCallback(async (): Promise<void> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    while (savingRef.current) {
      await savingRef.current.catch(() => {});
    }
    if (pendingRef.current.size === 0) {
      return;
    }

    const slugs = [...pendingRef.current];
    pendingRef.current.clear();
    const updates: SkillUpdates = {};
    const sent: SkillsCatalog = {};
    for (const slug of slugs) {
      const entry = draftsRef.current[slug] ?? serverRef.current[slug];
      if (!entry) continue;
      updates[slug] = {
        score: entry.score,
        favourite: entry.favourite,
        description: entry.description,
      };
      sent[slug] = entry;
    }
    if (Object.keys(updates).length === 0) {
      setDirty(false);
      return;
    }

    setSaving(true);
    const task = (async () => {
      try {
        await mutateRef.current(updates);
        setDrafts(previous => {
          const next = {...previous};
          for (const [slug, sentEntry] of Object.entries(sent)) {
            const current = next[slug];
            if (current && sameEntry(current, sentEntry)) {
              delete next[slug];
            }
          }
          return next;
        });
        if (pendingRef.current.size === 0) {
          setDirty(false);
          setFeedback('Modifiche salvate.');
        }
      } catch (error) {
        for (const slug of slugs) {
          pendingRef.current.add(slug);
        }
        setDirty(true);
        setFeedback(errorMessage(error));
        throw error;
      } finally {
        setSaving(false);
      }
    })();
    savingRef.current = task;
    try {
      await task;
    } finally {
      if (savingRef.current === task) {
        savingRef.current = null;
      }
    }
  }, []);
  flushRef.current = flush;

  const scheduleFlush = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void flushRef.current().catch(() => {});
    }, DEBOUNCE_MS);
  }, []);

  const editDraft = useCallback(
    (slug: string, patch: Partial<Pick<SkillEntry, 'score' | 'favourite'>>) => {
      if (offlineRef.current) {
        return;
      }
      const base = draftsRef.current[slug] ?? serverRef.current[slug];
      if (!base) {
        return;
      }
      const nextDrafts = {...draftsRef.current, [slug]: {...base, ...patch}};
      draftsRef.current = nextDrafts;
      setDrafts(nextDrafts);
      pendingRef.current.add(slug);
      setDirty(true);
      setFeedback('');
      scheduleFlush();
    },
    [scheduleFlush],
  );

  const handleScore = useCallback(
    (slug: string, delta: number) => {
      const base = draftsRef.current[slug] ?? serverRef.current[slug];
      if (!base) {
        return;
      }
      if (base.score === null) {
        if (delta > 0) {
          editDraft(slug, {score: 1});
        }
        return;
      }
      const score = Math.min(5, Math.max(1, base.score + delta));
      if (score !== base.score) {
        editDraft(slug, {score});
      }
    },
    [editDraft],
  );

  const handleClear = useCallback(
    (slug: string) => {
      const base = draftsRef.current[slug] ?? serverRef.current[slug];
      if (base && base.score !== null) {
        editDraft(slug, {score: null});
      }
    },
    [editDraft],
  );

  const handleToggleFavourite = useCallback(
    (slug: string) => {
      const base = draftsRef.current[slug] ?? serverRef.current[slug];
      if (!base) {
        return;
      }
      editDraft(slug, {favourite: !base.favourite});
    },
    [editDraft],
  );

  const saveDescription = useCallback(
    async (slug: string, description: string): Promise<void> => {
      const base = draftsRef.current[slug] ?? serverRef.current[slug];
      if (!base) {
        throw new Error('Competenza non più disponibile.');
      }
      const nextDrafts = {...draftsRef.current, [slug]: {...base, description}};
      draftsRef.current = nextDrafts;
      setDrafts(nextDrafts);
      pendingRef.current.add(slug);
      setDirty(true);
      setFeedback('');
      await flush();
    },
    [flush],
  );

  const handleOpenDescription = useCallback(
    (slug: string) => {
      const current = mergedRef.current[slug];
      if (!current) {
        return;
      }
      onEditDescriptionRef.current?.({
        slug,
        name: current.name,
        description: current.description,
        onSave: description => saveDescription(slug, description),
      });
    },
    [saveDescription],
  );

  useEffect(
    () => () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (pendingRef.current.size > 0) {
        void flushRef.current().catch(() => {});
      }
    },
    [],
  );

  const refreshProjects = async () => {
    if (syncing || offline) {
      return;
    }
    setSyncing(true);
    setFeedback('');
    try {
      await flush();
      const summary = await syncProjects.mutateAsync();
      await skillsQuery.refetch();
      setFeedback(
        `Progetti aggiornati: ${summary.count} (${summary.removed} rimossi, ${summary.skipped.length} saltati).`,
      );
    } catch (error) {
      setFeedback(errorMessage(error));
    } finally {
      setSyncing(false);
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
                : `${rated}/${entries.length} valutate · ${favourites} preferite${
                    saving ? ' · salvo' : dirty ? ' · locale' : ''
                  }`
          }
        />
      }
      actions={
        <DebugAction
          label="Aggiorna progetti"
          onPress={refreshProjects}
          disabled={syncing || offline}
        />
      }
      style={style}>
      <DebugNotice>
        Valuta ogni stack da 1 a 5 (passo 0,5), segna i preferiti e scrivi una
        descrizione. Le modifiche restano locali e vengono inviate al backend
        dopo 5 secondi senza altre modifiche.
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
          <SkillRow
            key={entry.slug}
            slug={entry.slug}
            entry={entry}
            offline={offline}
            onScore={handleScore}
            onClear={handleClear}
            onToggleFavourite={handleToggleFavourite}
            onOpenDescription={handleOpenDescription}
          />
        ))}
      </View>
      {saving ? (
        <DebugNotice>Salvataggio in corso…</DebugNotice>
      ) : dirty ? (
        <DebugNotice>
          Modifiche in locale: salvataggio automatico tra 5 secondi.
        </DebugNotice>
      ) : null}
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
