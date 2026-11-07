import { Link } from "react-router-dom";

import { SiteFooter } from "../../components/SiteFooter";
import { SiteHeader } from "../../components/SiteHeader";
import { FeatureHighlights } from "./components/FeatureHighlights";
import { LandingHero } from "./components/LandingHero";
import { RecentlyExplored } from "./components/RecentlyExplored";

import styles from "./LandingPage.module.scss";

export function LandingPage() {
  return (
    <main className={`rmPage ${styles.landing}`}>
      <SiteHeader>
        <nav aria-label="Main navigation" className={styles.nav}>
          <a href="#how-it-works">How it works</a>
          <Link to="/signin">Sign in</Link>
          <Link className={styles.signUp} to="/signup">Sign up</Link>
        </nav>
      </SiteHeader>
      <div className={styles.rmLandingContent}>
        <LandingHero />
        <FeatureHighlights />
        <RecentlyExplored />
      </div>
      <SiteFooter />
    </main>
  );
}
