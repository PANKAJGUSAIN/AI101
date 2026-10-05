import { Link } from "react-router-dom";

import { SiteFooter } from "../../components/SiteFooter";
import { SiteHeader } from "../../components/SiteHeader";
import { DEFAULT_DEMO_REPOSITORY } from "../../constants";
import { repositoryPath } from "../../helper";
import { FeatureHighlights } from "./components/FeatureHighlights";
import { LandingHero } from "./components/LandingHero";
import { RecentlyExplored } from "./components/RecentlyExplored";

import "./LandingPage.scss";

export function LandingPage() {
  return (
    <main className="rmPage rmLanding">
      <SiteHeader>
        <nav aria-label="Main navigation" className="rmTopNav">
          <a className="rmNavLink" href="#how-it-works">
            How it works
          </a>
          <span className="rmNavLink rmNavStatic">Sign in</span>
          <Link
            className="rmNavAction"
            to={repositoryPath(DEFAULT_DEMO_REPOSITORY)}
          >
            Open workspace
            <span aria-hidden="true">↗</span>
          </Link>
        </nav>
      </SiteHeader>
      <div className="rmLandingContent">
        <LandingHero />
        <FeatureHighlights />
        <RecentlyExplored />
      </div>
      <SiteFooter />
    </main>
  );
}
