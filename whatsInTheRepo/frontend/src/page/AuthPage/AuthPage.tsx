import { ArrowLeft, Info } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";

import { SiteFooter } from "../../components/SiteFooter";
import { SiteHeader } from "../../components/SiteHeader";
import { ThemeLink } from "../../components/ThemeLink";
import { BranchGraph, GitHubIcon, GoogleIcon, RepoMindMark } from "../../icons";

import { auth, startOAuth } from "../../services/auth";

import styles from "./AuthPage.module.scss";

interface AuthPageProps {
  mode: "signin" | "signup";
}

export function AuthPage({ mode }: AuthPageProps) {
  const location = useLocation();

  const [pending, setPending] = useState<"google" | "github" | null>(null);
  const [notice, setNotice] = useState(
    location.state?.oauthError ? "Sign-in didn’t finish. Please try again." : "",
  );

  const busy = pending !== null;
  const isSignUp = mode === "signup";
  const action = isSignUp ? "Sign up" : "Sign in";

  useEffect(() => {
    // A cancelled OAuth navigation can restore this page from the back/forward cache.
    const resetPending = () => setPending(null);
    window.addEventListener("pageshow", resetPending);

    const previousTitle = document.title;
    document.title = `${action} | RepoMind`;

    return () => {
      window.removeEventListener("pageshow", resetPending);
      document.title = previousTitle;
    };
  }, [action]);

  async function signIn(provider: "google" | "github") {
    if (!auth) {
      setNotice("Sign-in is unavailable on this site.");

      return;
    }

    setPending(provider);
    setNotice("");

    try {
      await startOAuth(provider);
    } catch {
      setPending(null);
      setNotice("Couldn’t start sign-in. Please try again.");
    }
  }

  function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(`Email ${isSignUp ? "sign-up" : "sign-in"} isn’t connected yet.`);
  }

  return (
    <div className={`rmPage ${styles.page}`}>
      <SiteHeader>
        <ThemeLink className={styles.back} to="/">
          <ArrowLeft aria-hidden="true" size={17} />
          Back to home
        </ThemeLink>
      </SiteHeader>

      <main className={styles.content}>
        <div className={styles.graph} aria-hidden="true">
          <BranchGraph className={styles.branch} />
          <RepoMindMark className={styles.mark} />
          <BranchGraph className={styles.branch} />
        </div>

        <h1>{isSignUp ? "Create your account" : "Sign in to RepoMind"}</h1>
        <p className={styles.description}>
          {isSignUp
            ? "Choose how you’ll sign in to RepoMind."
            : "Use the same account you signed up with."}
        </p>

        <form className={styles.emailForm} onSubmit={handleEmailSubmit}>
          <label htmlFor="auth-email">Email address</label>
          <input
            aria-describedby="auth-email-hint"
            autoComplete="email"
            id="auth-email"
            name="email"
            placeholder="you@example.com"
            required
            type="email"
          />
          <p id="auth-email-hint">We’ll email you a one-time code. No password needed.</p>
          <button type="submit">Continue with email</button>
        </form>

        <div className={styles.divider}><span>or continue with</span></div>

        <div className={styles.providers}>
          <button
            className={styles.github}
            disabled={busy}
            onClick={() => signIn("github")}
            type="button"
          >
            <GitHubIcon />
            {pending === "github" ? "Connecting to GitHub…" : `${action} with GitHub`}
          </button>
          <button className={styles.google} disabled={busy} onClick={() => signIn("google")} type="button">
            <GoogleIcon />
            {pending === "google" ? "Connecting to Google…" : `${action} with Google`}
          </button>
        </div>

        <div className={styles.notice} role="status">
          {notice && (
            <>
              <Info aria-hidden="true" size={18} />
              <span>
                {notice}{" "}
                <ThemeLink to="/">Explore repositories without an account</ThemeLink>
              </span>
            </>
          )}
        </div>

        <p className={styles.switchMode}>
          {isSignUp ? "Already have an account?" : "New to RepoMind?"}{" "}
          <ThemeLink to={isSignUp ? "/signin" : "/signup"}>
            {isSignUp ? "Sign in" : "Sign up"}
          </ThemeLink>
        </p>
      </main>

      <SiteFooter />
    </div>
  );
}
