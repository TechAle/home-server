import {useEffect, useState} from 'react';
import {resolveEpisodeEmbed} from '../../api/anisaturn';
import {errorMessage} from '../../lib/errors';

/**
 * Resolve the player document for an episode, or use the direct stream when the
 * download is local. Retry is an attempt counter so the effect can re-run.
 */
export function useEmbedResolution(url: string, playUrl: string | undefined) {
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);
  const [embedHeaders, setEmbedHeaders] = useState<
    Record<string, string> | undefined
  >(undefined);
  const [directMedia, setDirectMedia] = useState(false);
  const [resolving, setResolving] = useState(true);
  const [webviewLoading, setWebviewLoading] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    setResolving(true);
    setEmbedUrl(null);
    setEmbedHeaders(undefined);
    setDirectMedia(false);
    setError('');

    if (playUrl) {
      setEmbedUrl(playUrl);
      setResolving(false);
      // A local MP4 is a media document, which may never fire onLoadEnd.
      setWebviewLoading(false);
      return () => {
        cancelled = true;
      };
    }

    resolveEpisodeEmbed(url)
      .then(resolved => {
        if (!cancelled) {
          setEmbedUrl(resolved.url);
          setEmbedHeaders(resolved.headers);
          setDirectMedia(Boolean(resolved.media));
          // A media document may never fire onLoadEnd: showing a spinner until
          // then would leave the player loading forever.
          setWebviewLoading(!resolved.media);
        }
      })
      .catch(reason => {
        if (!cancelled) {
          setError(errorMessage(reason));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setResolving(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [url, playUrl, attempt]);

  return {
    embedUrl,
    embedHeaders,
    directMedia,
    resolving,
    webviewLoading,
    error,
    attempt,
    setError,
    setWebviewLoading,
    retry: () => setAttempt(value => value + 1),
  };
}
