import { useEffect, useState } from "react";

import { SiteFooter } from "../../components/SiteFooter";
import { SiteHeader } from "../../components/SiteHeader";
import { ThemeLink } from "../../components/ThemeLink";
import { FeatureHighlights } from "./components/FeatureHighlights";
import { LandingHero } from "./components/LandingHero";

import { auth } from "../../services/auth";

import styles from "./LandingPage.module.scss";

export function LandingPage() {
  const [signedIn, setSignedIn] = useState<boolean | null>(auth ? null : false);
  const [signOutError, setSignOutError] = useState(false);

  useEffect(() => {
    const subscription = auth?.onAuthStateChange((_event, session) => {
      setSignedIn(!!session);
      setSignOutError(false);
    }).data.subscription;

    return () => subscription?.unsubscribe();
  }, []);

  async function signOut() {
    try {
      const result = await auth?.signOut({ scope: "local" });
      setSignOutError(!!result?.error);
    } catch {
      setSignOutError(true);
    }
  }

  return (
    <main className={`rmPage ${styles.landing}`}>
      <SiteHeader>
        <nav aria-label="Main navigation" className={styles.nav}>
          <a href="#how-it-works">How it works</a>
          {signedIn && (
            <button className={styles.signUp} onClick={signOut} type="button">
              Sign out
            </button>
          )}
          {signedIn === false && (
            <>
              <ThemeLink to="/signin">Sign in</ThemeLink>
              <ThemeLink className={styles.signUp} to="/signup">Sign up</ThemeLink>
            </>
          )}
        </nav>
      </SiteHeader>
      <div className={styles.rmLandingContent}>
        {signOutError && <p role="alert">Couldn’t sign out. Please try again.</p>}
        <LandingHero />
        <FeatureHighlights />
      </div>
      <SiteFooter />
    </main>
  );
}
