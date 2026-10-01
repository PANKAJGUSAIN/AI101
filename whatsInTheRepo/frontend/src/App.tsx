import { ChatWorkspace } from "./components/Chat/ChatWorkspace";
import { CodeExplorer } from "./components/CodeExplorer/CodeExplorer";
import { Sidebar } from "./components/Sidebar/Sidebar";

import "./App.scss";

function App() {
  return (
    <div className="app-shell">
      <Sidebar />
      <ChatWorkspace />
      <CodeExplorer />
    </div>
  );
}

export default App;
