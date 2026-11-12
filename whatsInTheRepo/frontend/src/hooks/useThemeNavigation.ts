import { useCallback } from "react";
import { useLocation, useNavigate, type NavigateOptions, type To } from "react-router-dom";

export function useThemeNavigation() {
  const location = useLocation();
  const navigate = useNavigate();

  const withTheme = useCallback((to: To): To => {
    const theme = new URLSearchParams(location.search).get("theme");

    if (theme === null) {
      return to;
    }

    if (typeof to === "string") {
      const hashIndex = to.indexOf("#");
      const path = hashIndex === -1 ? to : to.slice(0, hashIndex);
      const hash = hashIndex === -1 ? "" : to.slice(hashIndex);
      const searchIndex = path.indexOf("?");
      const pathname = searchIndex === -1 ? path : path.slice(0, searchIndex);
      const search = searchIndex === -1 ? "" : path.slice(searchIndex);
      const params = new URLSearchParams(search);

      if (params.has("theme")) {
        return to;
      }

      params.set("theme", theme);

      return `${pathname}?${params}${hash}`;
    }

    const params = new URLSearchParams(to.search);

    if (params.has("theme")) {
      return to;
    }

    params.set("theme", theme);

    return { ...to, search: `?${params}` };
  }, [location.search]);

  const navigateWithTheme = useCallback((to: To, options?: NavigateOptions) => {
    void navigate(withTheme(to), options);
  }, [navigate, withTheme]);

  return { navigateWithTheme, withTheme };
}
