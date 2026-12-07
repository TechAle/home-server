import type {cardShadow, radius, spacing} from '../theme/tokens';

export interface ThemeColors {
  background: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  topbar: string;
  ink: string;
  ink2: string;
  muted: string;
  mutedSoft: string;
  line: string;
  card: string;
  cardBorder: string;
  borderStrong: string;
  scrim: string;
  scrimStrong: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  onAccent: string;
  ok: string;
  okText: string;
  okSoft: string;
  warn: string;
  warnText: string;
  warnSoft: string;
  danger: string;
  dangerText: string;
  dangerSoft: string;
  inputBg: string;
  inputBorder: string;
  inputText: string;
  inputPlaceholder: string;
  brandText: string;
  brandDim: string;
  dot: string;
  sun: string;
  moon: string;
  cloud: string;
  star: string;
}

export interface Theme {
  mode: 'light' | 'dark';
  colors: ThemeColors;
  spacing: typeof spacing;
  radius: typeof radius;
  cardShadow: typeof cardShadow;
}
