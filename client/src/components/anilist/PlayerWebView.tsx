import type {ElementRef, RefObject} from 'react';
import {StyleSheet} from 'react-native';
import {WebView} from 'react-native-webview';
import {DOWNLOADS_DIR} from '../../downloads';
import {ANISATURN_USER_AGENT} from '../../api/anisaturn';
import {NO_POPUPS_JS, isAllowedEmbedRequest} from './playerScripts';

export type PlayerWebViewRef = ElementRef<typeof WebView>;

export function PlayerWebView({
  webViewRef,
  embedUrl,
  embedHeaders,
  playUrl,
  direct,
  injectedScript,
  onLoadStart,
  onLoadEnd,
  onError,
  onHttpError,
  onMessage,
}: {
  webViewRef: RefObject<PlayerWebViewRef | null>;
  embedUrl: string;
  /** Headers required by the player host (VixCloud needs an AnimeUnity referer). */
  embedHeaders?: Record<string, string>;
  playUrl?: string;
  /** Direct HLS/MP4 stream: keep the native WebKit user agent. */
  direct?: boolean;
  injectedScript: string;
  onLoadStart: () => void;
  onLoadEnd: () => void;
  onError: (description?: string) => void;
  onHttpError: (statusCode: number) => void;
  onMessage: (data: string) => void;
}) {
  const localFile = Boolean(playUrl?.startsWith('file://'));

  return (
    <WebView
      ref={webViewRef}
      source={
        playUrl
          ? {uri: playUrl}
          : {
              uri: embedUrl,
              ...(embedHeaders && Object.keys(embedHeaders).length > 0
                ? {headers: embedHeaders}
                : null),
            }
      }
      style={styles.webview}
      userAgent={direct ? undefined : ANISATURN_USER_AGENT}
      originWhitelist={['*']}
      javaScriptEnabled
      domStorageEnabled
      allowsInlineMediaPlayback
      allowFileAccess={localFile}
      allowFileAccessFromFileURLs={localFile}
      allowingReadAccessToURL={localFile ? encodeURI(`file://${DOWNLOADS_DIR}`) : undefined}
      mediaPlaybackRequiresUserAction={false}
      allowsFullscreenVideo
      setSupportMultipleWindows={false}
      javaScriptCanOpenWindowsAutomatically={false}
      onShouldStartLoadWithRequest={request =>
        playUrl ? true : isAllowedEmbedRequest(request.url, embedUrl)
      }
      injectedJavaScriptBeforeContentLoaded={NO_POPUPS_JS}
      injectedJavaScript={injectedScript}
      injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
      injectedJavaScriptForMainFrameOnly={false}
      sharedCookiesEnabled
      thirdPartyCookiesEnabled
      onLoadStart={onLoadStart}
      onLoadEnd={onLoadEnd}
      onError={event => onError(event.nativeEvent.description)}
      onHttpError={event => onHttpError(event.nativeEvent.statusCode)}
      onMessage={event => onMessage(event.nativeEvent.data)}
    />
  );
}

const styles = StyleSheet.create({
  webview: {flex: 1, backgroundColor: '#000'},
});
