/**
 * The player is always a dark surface, even in the light theme: the video
 * chrome must not switch to white while watching.
 *
 * Keeping these values in one object avoids the drift between the toolbar,
 * the WebView overlays and the fullscreen controls.
 */
export const playerColors = {
  background: '#0b1420',
  surface: '#152238',
  border: '#607a99',
  text: '#e8f0fc',
  muted: '#93a9c9',
  accent: '#8ab4ff',
  dangerText: '#ffc2c5',
  dangerBg: '#2a1214',
  scrim: 'rgba(0, 0, 0, 0.72)',
  errorScrim: 'rgba(0, 0, 0, 0.82)',
  onScrim: '#ffffff',
  skipBorder: 'rgba(255, 255, 255, 0.45)',
} as const;
