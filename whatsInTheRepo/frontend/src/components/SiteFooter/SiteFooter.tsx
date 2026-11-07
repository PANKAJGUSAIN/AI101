import { RepoMindMark } from "../../icons";

import styles from "./SiteFooter.module.scss";

export function SiteFooter() {
  return (
    <footer className={styles.rmLandingFooter}>
      <RepoMindMark className={styles.mark} />
      RepoMind
      <span>GitHub repository explorer</span>
    </footer>
  );
}
