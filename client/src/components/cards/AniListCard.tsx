import {useNow} from '../../hooks/useNow';
import {errorMessage} from '../../lib/errors';
import {formatAgo} from '../../lib/format';
import {useAnimeLinks} from '../../queries/anilist';
import type {StatusTone} from '../ui/StatusBadge';
import {ServiceCard} from './ServiceCard';

interface AniListCardProps {
  anime: ReturnType<typeof useAnimeLinks>;
  watching: number;
  planning: number;
  waiting: number;
  onOpen: () => void;
}

export function AniListCard({
  anime,
  watching,
  planning,
  waiting,
  onOpen,
}: AniListCardProps) {
  const now = useNow();
  const status: {tone: StatusTone; label: string} = anime.isError
    ? {tone: 'danger', label: 'errore'}
    : anime.isPending
      ? {tone: 'muted', label: 'carico'}
      : {tone: 'ok', label: 'online'};

  return (
    <ServiceCard
      icon="◈"
      title="AniList"
      subtitle="Bot · sincronizzazione lista"
      status={status}
      loading={anime.isPending}
      onPress={onOpen}
      stats={[
        {label: 'In visione', value: String(watching)},
        {label: 'Pianificati', value: String(planning)},
        {label: 'In attesa', value: String(waiting)},
        {label: 'Aggiornato', value: formatAgo(anime.dataUpdatedAt, now)},
      ]}
      footer={anime.isError ? errorMessage(anime.error) : undefined}
    />
  );
}
