import { SiteFooter } from "../../components/SiteFooter";
import { SiteHeader } from "../../components/SiteHeader";
import { FeatureHighlights } from "./components/FeatureHighlights";
import { LandingHero } from "./components/LandingHero";
import { RecentlyExplored } from "./components/RecentlyExplored";

import styles from "./LandingPage.module.scss";

export function LandingPage() {
  return (
    <main className="rmPage rmLanding">
      <SiteHeader>
        <nav aria-label="Main navigation" className="rmTopNav">
          <a className="rmNavLink" href="#how-it-works">
            How it works
          </a>
          <span className="rmNavLink rmNavStatic">Sign in</span>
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
