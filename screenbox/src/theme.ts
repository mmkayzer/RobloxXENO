import { useColorScheme } from 'react-native';

export type Theme = {
  dark: boolean;
  bg: string; card: string; cardAlt: string; border: string;
  text: string; secondary: string;
  /** brand lime used as a fill (buttons, bars) */
  accent: string;
  /** text/icons placed on accent fills */
  onAccent: string;
  /** brand lime for text and icons on the page background (darker in light mode for contrast) */
  accentInk: string;
  danger: string;
};

const dark: Theme = {
  dark: true,
  bg: '#101114', card: '#1A1C21', cardAlt: '#23262D', border: 'rgba(255,255,255,0.08)',
  text: '#FFFFFF', secondary: '#92949B',
  accent: '#B5F36D', onAccent: '#101114', accentInk: '#B5F36D', danger: '#FF6B6B',
};

const light: Theme = {
  dark: false,
  bg: '#F3F4F6', card: '#FFFFFF', cardAlt: '#ECEEF1', border: 'rgba(16,17,20,0.08)',
  text: '#101114', secondary: '#6A6D75',
  accent: '#B5F36D', onAccent: '#101114', accentInk: '#4B8A0A', danger: '#D93636',
};

export function useTheme(): Theme {
  return useColorScheme() === 'light' ? light : dark;
}

export const radius = { card: 20, chip: 14, thumb: 10 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
