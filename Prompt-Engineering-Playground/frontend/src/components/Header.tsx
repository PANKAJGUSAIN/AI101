import PromptLabIcon from "../icons/PromptLabIcon";

function Header() {
  return (
    <header className="topbar">
      <a className="brand" href="#" aria-label="PromptLab home">
        <span className="brand-mark" aria-hidden="true">
          <PromptLabIcon />
        </span>
        <span className="brand-name">Prompt<span>Lab</span></span>
      </a>
      <div className="topbar-note">
        <span className="status-dot" />
        <span>Prompt workspace</span>
      </div>
    </header>
  );
}

export default Header;
