import styles from "./Sidebar.module.scss"

export function Sidebar() {
  return (
    <aside className={`${styles.sidebar} panel`} aria-label="Repository sidebar">
      <p className="panelKicker">RepoMind</p>
      <h2 className="panelTitle">What's in the Repo?</h2>
      <p className="placeholderCopy">
        Repository navigation will appear here.
      </p>
    </aside>
  )
}
