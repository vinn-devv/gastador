import { Easing } from "react-native";

export const motion = {
  press: 120,
  chip: 160,
  enter: 220,
  screen: 240,
  number: 400,
  ring: 700,
  stagger: 40,
  easeOut: Easing.bezier(0.2, 0, 0, 1),
  easeIn: Easing.bezier(0.4, 0, 1, 1),
} as const;
