import React, { createContext, useState, useContext, useMemo, useEffect } from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';

const SettingsContext = createContext();

export const useSettings = () => useContext(SettingsContext);

export const SettingsProvider = ({ children }) => {
  // Load preferences from local storage, or default to light mode / standard text
  const [isDarkMode, setIsDarkMode] = useState(() => localStorage.getItem('themeMode') === 'dark');
  const [textSize, setTextSize] = useState(() => localStorage.getItem('textSize') || 'standard');

  // Save to local storage whenever they change
  useEffect(() => {
    localStorage.setItem('themeMode', isDarkMode ? 'dark' : 'light');
    localStorage.setItem('textSize', textSize);
  }, [isDarkMode, textSize]);

  // Dynamically generate the palette based on Light/Dark mode
  const palette = useMemo(() => {
    return isDarkMode ? {
      ink: "#F6F4EF",       // Reversed: Text is now light
      inkSoft: "#A1A7B3",   // Reversed: Soft text is medium gray
      paper: "#121418",     // Reversed: Background is deep black/blue
      surface: "#1E2430",   // Reversed: Cards are dark slate
      brass: "#D4A373",     // Slightly brightened brass for dark mode visibility
      brassSoft: "#5A4222", // Darkened brass background
      sage: "#81A281",      // Brightened sage for visibility
      rule: "#333C4D"       // Darkened borders
    } : {
      ink: "#1E2430", inkSoft: "#4A5164", paper: "#F6F4EF", surface: "#FFFFFF", 
      brass: "#B8843D", brassSoft: "#EFE2CC", sage: "#5C7C5C", rule: "#E3DFD5"
    };
  }, [isDarkMode]);

  // Calculate the font size multiplier
  const getFontSize = () => {
    if (textSize === 'large') return 16;
    if (textSize === 'xlarge') return 18;
    return 14; // standard
  };

  // Generate the global Material UI theme
  const theme = useMemo(() => createTheme({
    palette: {
      mode: isDarkMode ? 'dark' : 'light',
      background: { default: palette.paper, paper: palette.surface },
      text: { primary: palette.ink, secondary: palette.inkSoft },
      primary: { main: palette.brass },
    },
    typography: {
      fontFamily: "'Inter', system-ui, sans-serif",
      fontSize: getFontSize(),
    },
    components: {
      MuiCard: { styleOverrides: { root: { backgroundColor: palette.surface, backgroundImage: 'none' } } },
      MuiDialog: { styleOverrides: { paper: { backgroundColor: palette.surface, backgroundImage: 'none' } } }
    }
  }), [isDarkMode, textSize, palette]);

  return (
    <SettingsContext.Provider value={{ isDarkMode, setIsDarkMode, textSize, setTextSize, palette }}>
      <ThemeProvider theme={theme}>
        {children}
      </ThemeProvider>
    </SettingsContext.Provider>
  );
};