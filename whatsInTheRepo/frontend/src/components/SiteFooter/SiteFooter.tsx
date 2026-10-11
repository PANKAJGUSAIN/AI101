import styles from "./SiteFooter.module.scss"

export function SiteFooter() {
  return (
    <footer className={styles.rmLandingFooter}>
      <span>Make the unfamiliar feel familiar.</span>
      <span>
        RepoMind <span aria-hidden="true">·</span> Repository intelligence
      </span>
    </footer>
  )
}
