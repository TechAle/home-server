import {Easing} from 'react-native';

/** Shared motion timing. Keep UI transitions short; sheets get a little more. */
export const MOTION = {
  press: 120,
  enter: 240,
  exit: 180,
  sheet: 260,
} as const;

export const EASE_OUT = Easing.out(Easing.cubic);
export const EASE_IN_OUT = Easing.inOut(Easing.cubic);
