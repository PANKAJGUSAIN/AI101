import { ChatWorkspace } from "./components/Chat";
import { CodeExplorer } from "./components/CodeExplorer";
import { Sidebar } from "./components/Sidebar";

import "./App.scss";

function App() {
  return (
    <div className="appShell">
      <Sidebar />
      <ChatWorkspace />
      <CodeExplorer />
    </div>
  );
}

export default App;
