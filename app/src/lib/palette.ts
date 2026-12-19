/**
 * Couleurs du design system côté JavaScript : SVG, styles calculés et animations Framer Motion
 * (qui ne savent pas interpoler une variable CSS). Mêmes valeurs que les tokens de `app/globals.css` :
 * toute modification se fait des deux côtés.
 */
export const PALETTE = {
  background: "#101010",
  foreground: "#f5f5f5",
  surface: "#121214",
  control: "#1c1c1e",
  textSoft: "#d4d4d8",
  mutedForeground: "#a0a0a2",
  subtle: "#8e8e92",
  dim: "#55555c",
  track: "#3a3a3d",
  positive: "#02d05c",
  negative: "#ff6908",
  brandBlue: "#4566ff",
} as const;
