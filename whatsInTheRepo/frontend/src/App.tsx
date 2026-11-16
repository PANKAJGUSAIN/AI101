import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { RepositoryContextProvider } from "./context/RepositoryContextProvider";
import { ThemeProvider } from "./context/ThemeProvider";

import { RepositoryWorkspace } from "./components/RepositoryWorkspace";
import { AuthCallback } from "./page/AuthCallback";
import { AuthPage } from "./page/AuthPage";
import { IndexingPage } from "./page/IndexingPage";
import { LandingPage } from "./page/LandingPage";

import { useThemeNavigation } from "./hooks/useThemeNavigation";

import "./App.scss";

function AppRoutes() {
  const { withTheme } = useThemeNavigation();

  return (
    <Routes>
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route element={<LandingPage />} path="/" />
      <Route path="/signin" element={<AuthPage key="signin" mode="signin" />} />
      <Route path="/signup" element={<AuthPage key="signup" mode="signup" />} />
      <Route element={<IndexingPage />} path="/indexing" />
      <Route element={<RepositoryWorkspace />} path="/repo/:repoHash" />
      <Route element={<Navigate replace to={withTheme("/")} />} path="*" />
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <RepositoryContextProvider>
          <AppRoutes />
        </RepositoryContextProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}

export default App;
