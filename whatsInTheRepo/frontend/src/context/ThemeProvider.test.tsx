// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, expect, it } from "vitest";

import { ThemeLink } from "../components/ThemeLink";
import { useThemeNavigation } from "../hooks/useThemeNavigation";
import { DEFAULT_THEME, useTheme } from "./ThemeContext";
import { ThemeProvider } from "./ThemeProvider";

function ThemeProbe() {
  const { currentTheme, changeTheme } = useTheme();
  const { navigateWithTheme } = useThemeNavigation();
  const location = useLocation();

  return (
    <>
      <p data-testid="theme">{currentTheme}</p>
      <p data-testid="location">{location.pathname}{location.search}</p>
      <button onClick={() => changeTheme("h&m")} type="button">Set theme</button>
      <button onClick={() => changeTheme(null)} type="button">Reset theme</button>
      <button onClick={() => navigateWithTheme("/next")} type="button">Navigate</button>
      <ThemeLink to="/next">Next</ThemeLink>
    </>
  );
}

function renderTheme(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <Routes>
          <Route path="/" element={<ThemeProbe />} />
          <Route path="/next" element={<ThemeProbe />} />
        </Routes>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

it.each(["/", "/?theme=", "/?theme=%20"])("uses the default for %s", (path) => {
  renderTheme(path);

  expect(screen.getByTestId("theme").textContent).toBe(DEFAULT_THEME);
  expect(document.body.getAttribute("data-theme")).toBe(DEFAULT_THEME);
});

it("applies and preserves a theme from the URL across internal navigation", () => {
  renderTheme("/?theme=h%26m&other=1");

  expect(screen.getByTestId("theme").textContent).toBe("h&m");
  expect(document.body.getAttribute("data-theme")).toBe("h&m");
  expect(screen.getByRole("link", { name: "Next" }).getAttribute("href")).toBe("/next?theme=h%26m");

  fireEvent.click(screen.getByRole("link", { name: "Next" }));

  expect(screen.getByTestId("location").textContent).toBe("/next?theme=h%26m");
  expect(document.body.getAttribute("data-theme")).toBe("h&m");
});

it("updates the URL and body from the context without replacing unrelated parameters", () => {
  renderTheme("/?other=1");

  fireEvent.click(screen.getByRole("button", { name: "Set theme" }));

  expect(screen.getByTestId("location").textContent).toBe("/?other=1&theme=h%26m");
  expect(screen.getByTestId("theme").textContent).toBe("h&m");
  expect(document.body.getAttribute("data-theme")).toBe("h&m");

  fireEvent.click(screen.getByRole("button", { name: "Navigate" }));

  expect(screen.getByTestId("location").textContent).toBe("/next?theme=h%26m");

  fireEvent.click(screen.getByRole("button", { name: "Reset theme" }));

  expect(screen.getByTestId("location").textContent).toBe("/next");
  expect(document.body.getAttribute("data-theme")).toBe(DEFAULT_THEME);
});

it("does not persist a previous theme when the URL no longer includes one", () => {
  renderTheme("/?theme=custom");
  fireEvent.click(screen.getByRole("button", { name: "Navigate" }));

  expect(document.body.getAttribute("data-theme")).toBe("custom");

  fireEvent.click(screen.getByRole("button", { name: "Reset theme" }));

  expect(document.body.getAttribute("data-theme")).toBe(DEFAULT_THEME);
  expect(screen.getByTestId("location").textContent).toBe("/next");
});
