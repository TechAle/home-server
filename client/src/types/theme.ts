import type {cardShadow, radius, spacing} from '../theme/tokens';

export interface ThemeColors {
  background: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  veil: string;
  topbar: string;
  ink: string;
  ink2: string;
  muted: string;
  mutedSoft: string;
  line: string;
  card: string;
  cardBorder: string;
  accent: string;
  accent2: string;
  accentSoft: string;
  onAccent: string;
  ok: string;
  okSoft: string;
  warn: string;
  warnSoft: string;
  danger: string;
  dangerSoft: string;
  glass: string;
  glassBorder: string;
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
