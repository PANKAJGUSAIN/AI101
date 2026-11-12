import { SiteFooter } from "../../components/SiteFooter";
import { SiteHeader } from "../../components/SiteHeader";
import { ThemeLink } from "../../components/ThemeLink";
import { FeatureHighlights } from "./components/FeatureHighlights";
import { LandingHero } from "./components/LandingHero";

import styles from "./LandingPage.module.scss";

export function LandingPage() {
  return (
    <main className={`rmPage ${styles.landing}`}>
      <SiteHeader>
        <nav aria-label="Main navigation" className={styles.nav}>
          <a href="#how-it-works">How it works</a>
          <ThemeLink to="/signin">Sign in</ThemeLink>
          <ThemeLink className={styles.signUp} to="/signup">Sign up</ThemeLink>
        </nav>
      </SiteHeader>
      <div className={styles.rmLandingContent}>
        <LandingHero />
        <FeatureHighlights />
      </div>
      <SiteFooter />
    </main>
  );
}
