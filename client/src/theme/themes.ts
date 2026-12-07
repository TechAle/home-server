/**
 * Design tokens ported from `mockup/styles.css`.
 *
 * Light is the home palette; dark mirrors the `[data-theme="dark"]` block.
 * Text and solid accents are separate roles: `accent` is the fill, `accentText`
 * is the foreground. Status colors follow the same split.
 */
import type {Theme, ThemeColors} from '../types/theme';
import {cardShadow, radius, spacing} from './tokens';

const lightColors: ThemeColors = {
  background: '#f4f8fd',
  skyTop: '#d2e7ff',
  skyMid: '#e7f3ff',
  skyBottom: '#f4faff',
  topbar: 'rgba(255, 255, 255, 0.82)',
  ink: '#0d1b2a',
  ink2: '#3d4f63',
  muted: '#52657a',
  mutedSoft: 'rgba(82, 101, 122, 0.12)',
  line: '#e3eaf2',
  card: '#ffffff',
  cardBorder: 'rgba(13, 27, 42, 0.06)',
  borderStrong: '#6f839a',
  scrim: 'rgba(4, 9, 18, 0.55)',
  scrimStrong: 'rgba(4, 9, 18, 0.65)',
  accent: '#2563eb',
  accentText: '#1d4ed8',
  accentSoft: 'rgba(37, 99, 235, 0.10)',
  onAccent: '#ffffff',
  ok: '#0f7a42',
  okText: '#0f7a42',
  okSoft: 'rgba(24, 160, 88, 0.12)',
  warn: '#b45309',
  warnText: '#92400e',
  warnSoft: 'rgba(217, 131, 36, 0.14)',
  danger: '#e5484d',
  dangerText: '#b91c1c',
  dangerSoft: 'rgba(229, 72, 77, 0.12)',
  inputBg: '#ffffff',
  inputBorder: '#6f839a',
  inputText: '#0d1b2a',
  inputPlaceholder: '#64788f',
  brandText: '#0d1b2a',
  brandDim: '#52657a',
  dot: '#2563eb',
  sun: '#ffe9a3',
  moon: '#eef4ff',
  cloud: '#ffffff',
  star: '#c7ddff',
};

const darkColors: ThemeColors = {
  background: '#0b1420',
  skyTop: '#050a17',
  skyMid: '#071022',
  skyBottom: '#0b1420',
  topbar: 'rgba(13, 22, 36, 0.82)',
  ink: '#e8f0fc',
  ink2: '#a9bcd6',
  muted: '#93a7c0',
  mutedSoft: 'rgba(147, 167, 192, 0.16)',
  line: '#22324a',
  card: '#111c2c',
  cardBorder: '#22324a',
  borderStrong: '#5a718e',
  scrim: 'rgba(4, 9, 18, 0.55)',
  scrimStrong: 'rgba(4, 9, 18, 0.65)',
  accent: '#2563eb',
  accentText: '#8ab4ff',
  accentSoft: 'rgba(138, 180, 255, 0.16)',
  onAccent: '#ffffff',
  ok: '#31d07f',
  okText: '#31d07f',
  okSoft: 'rgba(49, 208, 127, 0.16)',
  warn: '#e9a13b',
  warnText: '#e9a13b',
  warnSoft: 'rgba(233, 161, 59, 0.18)',
  danger: '#ff6b70',
  dangerText: '#ff6b70',
  dangerSoft: 'rgba(255, 107, 112, 0.18)',
  inputBg: '#0f1a2a',
  inputBorder: '#5a718e',
  inputText: '#e8f0fc',
  inputPlaceholder: '#8aa0b8',
  brandText: '#e8f0fc',
  brandDim: '#93a7c0',
  dot: '#8ab4ff',
  sun: '#ffe9a3',
  moon: '#eef4ff',
  cloud: '#8fb0d8',
  star: '#bcd7ff',
};

export const lightTheme: Theme = {
  mode: 'light',
  colors: lightColors,
  spacing,
  radius,
  cardShadow,
};

export const darkTheme: Theme = {
  mode: 'dark',
  colors: darkColors,
  spacing,
  radius,
  cardShadow,
};

export const themes: Record<Theme['mode'], Theme> = {
  light: lightTheme,
  dark: darkTheme,
};
