import { ChatWorkspace } from "../Chat";
import { CodeExplorer } from "../CodeExplorer";
import { RepositoryHeader } from "../RepositoryHeader";
import { RepositoryProvider } from "../RepositoryHeader/RepositoryProvider";
import { Sidebar } from "../Sidebar";

export function RepositoryWorkspace() {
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
