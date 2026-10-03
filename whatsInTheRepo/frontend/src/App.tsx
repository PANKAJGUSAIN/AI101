import { ChatWorkspace } from "./components/Chat";
import { CodeExplorer } from "./components/CodeExplorer";
import { RepositoryHeader } from "./components/RepositoryHeader";
import { RepositoryProvider } from "./components/RepositoryHeader/RepositoryProvider";
import { Sidebar } from "./components/Sidebar";

import "./App.scss";

function App() {
  return (
    <RepositoryProvider>
      <div className="appShell">
        <Sidebar />
        <RepositoryHeader />
        <ChatWorkspace />
        <CodeExplorer />
      </div>
    </RepositoryProvider>
  );
}

export default App;
