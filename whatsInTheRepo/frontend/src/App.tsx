import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { RepositoryContextProvider } from "./context/RepositoryContextProvider";

import { RepositoryWorkspace } from "./components/RepositoryWorkspace";
import { IndexingPage } from "./page/IndexingPage";
import { LandingPage } from "./page/LandingPage";

import "./App.module.scss";

function App() {
  return (
    <BrowserRouter>
      <RepositoryContextProvider>
        <Routes>
          <Route element={<LandingPage />} path="/" />
          <Route element={<IndexingPage />} path="/indexing" />
          <Route element={<RepositoryWorkspace />} path="/repo/:repoHash" />
          <Route element={<Navigate replace to="/" />} path="*" />
        </Routes>
      </RepositoryContextProvider>
    </BrowserRouter>
  );
}

export default App;
