import { useCallback, useLayoutEffect, useMemo, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";

import { DEFAULT_THEME, ThemeContext } from "./ThemeContext";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const theme = searchParams.get("theme");
  const currentTheme = theme?.trim() ? theme : DEFAULT_THEME;

  const changeTheme = useCallback((theme: string | null) => {
    setSearchParams((params) => {
      const nextParams = new URLSearchParams(params);

      if (theme?.trim()) {
        nextParams.set("theme", theme);
      } else {
        nextParams.delete("theme");
      }

      return nextParams;
    });
  }, [setSearchParams]);

  useLayoutEffect(() => {
    document.body.setAttribute("data-theme", currentTheme);

    return () => {
      document.body.removeAttribute("data-theme");
    };
  }, [currentTheme]);

  const value = useMemo(() => ({ currentTheme, changeTheme }), [currentTheme, changeTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
