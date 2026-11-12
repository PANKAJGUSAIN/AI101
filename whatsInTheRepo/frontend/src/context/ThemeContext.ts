import { createContext, useContext } from "react";

export const DEFAULT_THEME = "default";

interface ThemeContextValue {
  currentTheme: string;
  changeTheme: (theme: string | null) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);

  if (context === null) {
    throw new Error("useTheme must be used within a ThemeProvider.");
  }

  return context;
}
