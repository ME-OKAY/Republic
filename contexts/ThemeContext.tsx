import React, { createContext, useContext, useState } from 'react';

export const lightTheme = {
  background: '#E8F4F8',
  card: '#f0f7f9',
  border: '#c4dde3',
  text: '#013340',
  textMuted: '#4a7582',
  primary: '#0C9CCF',
  primaryText: '#fff',
  accent: '#0083B0',
  mapFrame: '#eff5f7',
  feedProgress: '#dcebee',
  success: '#34C759',
  error: '#FF3B30',
  warning: '#FFCC00',
  shadow: 'rgba(1, 51, 64, 0.1)',
  glassBackground: 'rgba(255, 255, 255, 0.7)',
  mapOccupied: '#508D4E',
  mapEmpty: '#7BB661',
  mapStroke: 'rgba(0, 0, 0, 0.15)',
  mapHighlight: '#FFD700',
  mapBackground: '#0077BE',
};

export const darkTheme = {
  background: '#013340',
  card: '#024759',
  border: '#035c73',
  text: '#E8F4F8',
  textMuted: '#a3cad6',
  primary: '#55BADD',
  primaryText: '#013340',
  accent: '#7ACBE7',
  mapFrame: '#012833',
  feedProgress: '#024759',
  success: '#30D158',
  error: '#FF453A',
  warning: '#FFD60A',
  shadow: 'rgba(0, 0, 0, 0.3)',
  glassBackground: 'rgba(1, 40, 51, 0.8)',
  mapOccupied: '#1B4D3E',
  mapEmpty: '#2D5A27',
  mapStroke: 'rgba(255, 255, 255, 0.15)',
  mapHighlight: '#FFE66D',
  mapBackground: '#003366',
};

const ThemeContext = createContext({
  isDark: false,
  theme: lightTheme,
  toggleTheme: () => {},
});

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const [isDark, setIsDark] = useState(false);
  const theme = isDark ? darkTheme : lightTheme;

  return (
    <ThemeContext.Provider value={{ isDark, theme, toggleTheme: () => setIsDark(!isDark) }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
