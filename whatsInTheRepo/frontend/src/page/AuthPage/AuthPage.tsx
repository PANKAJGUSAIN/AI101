import { ArrowLeft, Info } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { SiteFooter } from "../../components/SiteFooter";
import { SiteHeader } from "../../components/SiteHeader";
import { ThemeLink } from "../../components/ThemeLink";
import { BranchGraph, GitHubIcon, GoogleIcon, RepoMindMark } from "../../icons";

import styles from "./AuthPage.module.scss";

interface AuthPageProps {
  mode: "signin" | "signup";
}

export function AuthPage({ mode }: AuthPageProps) {
  const [provider, setProvider] = useState<"Email" | "GitHub" | "Google" | null>(null);

  const isSignUp = mode === "signup";
  const action = isSignUp ? "Sign up" : "Sign in";

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${action} | RepoMind`;

    return () => {
      document.title = previousTitle;
    };
  }, [action]);

  function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProvider("Email");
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
          <button className={styles.github} onClick={() => setProvider("GitHub")} type="button">
            <GitHubIcon />
            {action} with GitHub
          </button>
          <button className={styles.google} onClick={() => setProvider("Google")} type="button">
            <GoogleIcon />
            {action} with Google
          </button>
        </div>

        <div className={styles.notice} role="status">
          {provider && (
            <>
              <Info aria-hidden="true" size={18} />
              <span>
                {provider} {isSignUp ? "sign-up" : "sign-in"} isn’t connected yet.{" "}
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
