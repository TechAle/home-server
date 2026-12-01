/**
 * Highest episode that has aired for a tracked anime.
 *
 * AniList exposes the *next* episode (`nextAiringEpisode`). Episodes before it
 * have aired. When its airing time has passed but AniList has not advanced yet,
 * the next episode itself has just aired too.
 */
export function computeAiredEpisode(
  lastNotified: number,
  nextEpisode: number,
  airingAtSeconds?: number | null,
  now = Date.now(),
): number {
  const next = Number(nextEpisode);
  if (!Number.isFinite(next) || next <= 0) return lastNotified;

  let aired = Math.max(lastNotified, next - 1);
  const airingAt = Number(airingAtSeconds);
  if (Number.isFinite(airingAt) && airingAt > 0 && airingAt * 1000 <= now) {
    aired = Math.max(aired, next);
  }

  return aired;
}
