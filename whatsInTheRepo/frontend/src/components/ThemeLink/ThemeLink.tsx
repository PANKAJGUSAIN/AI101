import { Link, type LinkProps } from "react-router-dom";

import { useThemeNavigation } from "../../hooks/useThemeNavigation";

export function ThemeLink({ to, ...props }: LinkProps) {
  const { withTheme } = useThemeNavigation();

  return <Link {...props} to={withTheme(to)} />;
}
