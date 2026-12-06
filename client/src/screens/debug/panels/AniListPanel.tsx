import {useEffect, useRef, useState} from 'react';
import {Linking, StyleSheet, View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import {useQueryClient} from '@tanstack/react-query';
import {Panel} from '../../../components/ui/Panel';
import {errorMessage} from '../../../lib/errors';
import {
  useAniListStatus,
  useClearAniListToken,
  useStartAniListOAuth,
  useUpdateAniListToken,
} from '../../../queries/anilist';
import {queryKeys} from '../../../queries/keys';
import {useAuthStore} from '../../../store/auth';
import {
  DebugAction,
  DebugField,
  DebugNotice,
  DebugPill,
  DebugRow,
} from '../parts';

export function AniListPanel({style}: {style?: StyleProp<ViewStyle>}) {
  const queryClient = useQueryClient();
  const aniListStatus = useAniListStatus();
  const aniList = aniListStatus.data;
  const updateAniList = useUpdateAniListToken();
  const removeAniListToken = useClearAniListToken();
  const startOAuth = useStartAniListOAuth();
  const offline = useAuthStore(state => state.offline);
  const [aniListDraft, setAniListDraft] = useState('');
  const [aniListFeedback, setAniListFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [oauthPending, setOauthPending] = useState(false);
  const oauthBaseline = useRef<string | null>(null);

  const runAniList = async (task: () => Promise<void>) => {
    setBusy(true);
    setAniListFeedback('');
    try {
      await task();
    } catch (error) {
      setAniListFeedback(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const saveAniList = () =>
    runAniList(async () => {
      const result = await updateAniList.mutateAsync({
        token: aniListDraft.trim(),
      });
      setAniListDraft('');
      setAniListFeedback(
        result.verified
          ? 'Token AniList salvato e verificato.'
          : `Token AniList salvato, ma non verificato: ${
              result.verifyError || 'errore sconosciuto'
            }`,
      );
    });

  const removeAniList = () =>
    runAniList(async () => {
      await removeAniListToken.mutateAsync();
      setAniListDraft('');
      setAniListFeedback('Token AniList rimosso: uso quello del file .env.');
    });

  const startAniList = () =>
    runAniList(async () => {
      const result = await startOAuth.mutateAsync();
      oauthBaseline.current = aniListStatus.data?.tokenUpdatedAt ?? null;
      setOauthPending(true);
      setAniListFeedback(
        'Autorizza AniList nel browser: il token verrà salvato automaticamente.',
      );
      await Linking.openURL(result.authorizeUrl);
    });

  const refetchAniListRef = useRef(aniListStatus.refetch);
  refetchAniListRef.current = aniListStatus.refetch;

  useEffect(() => {
    if (!oauthPending) {
      return;
    }
    const started = Date.now();
    const id = setInterval(() => {
      void refetchAniListRef.current().then(result => {
        const updatedAt = result.data?.tokenUpdatedAt ?? null;
        if (updatedAt && updatedAt !== oauthBaseline.current) {
          setOauthPending(false);
          setAniListFeedback('Token AniList salvato e verificato.');
          void queryClient.invalidateQueries({
            queryKey: queryKeys.anilist.toWatch,
          });
        } else if (Date.now() - started > 180_000) {
          setOauthPending(false);
          setAniListFeedback('Autorizzazione non completata: riprova da Debug.');
        }
      });
    }, 2000);
    return () => clearInterval(id);
  }, [oauthPending, queryClient]);

  const configured = Boolean(aniList?.configured);

  return (
    <Panel
      eyebrow="AniList"
      title="Token e accesso"
      status={
        <DebugPill
          online={configured}
          label={
            aniListStatus.isPending
              ? 'carico'
              : configured
                ? 'configurato'
                : 'token mancante'
          }
        />
      }
      style={style}>
      <DebugRow
        label="Sorgente"
        value={
          aniList?.tokenSource === 'runtime'
            ? 'Debug'
            : aniList?.tokenSource === 'env'
              ? '.env'
              : '—'
        }
      />
      <DebugRow label="Token" value={aniList?.tokenPreview || '—'} />
      <DebugRow label="Client ID" value={aniList?.clientId || '—'} />
      <DebugRow label="Redirect" value={aniList?.redirectUri || '—'} />
      <DebugRow
        label="Secret"
        value={aniList?.clientSecretConfigured ? 'presente' : 'mancante'}
      />
      <DebugField
        label="Token/codice"
        value={aniListDraft}
        onChangeText={setAniListDraft}
        placeholder="eyJ... oppure codice OAuth"
      />
      <View style={styles.actions}>
        <DebugAction
          label="Salva token"
          onPress={saveAniList}
          disabled={busy || offline || !aniListDraft.trim()}
        />
        <DebugAction
          label="Genera token"
          onPress={startAniList}
          disabled={
            busy ||
            offline ||
            oauthPending ||
            !aniList?.clientId ||
            !aniList?.clientSecretConfigured ||
            !aniList?.redirectUri
          }
        />
        <DebugAction
          label="Rimuovi"
          onPress={removeAniList}
          disabled={busy || offline || !configured}
        />
      </View>
      {aniListStatus.isError ? (
        <DebugNotice tone="danger">
          {errorMessage(aniListStatus.error)}
        </DebugNotice>
      ) : null}
      {aniListFeedback ? (
        <DebugNotice>{aniListFeedback}</DebugNotice>
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6},
});
