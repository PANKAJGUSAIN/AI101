import { ArrowLeft, Info } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";

import { SiteFooter } from "../../components/SiteFooter";
import { SiteHeader } from "../../components/SiteHeader";
import { ThemeLink } from "../../components/ThemeLink";
import { BranchGraph, GitHubIcon, GoogleIcon, RepoMindMark } from "../../icons";

import { useEmailCooldown } from "../../hooks/useEmailCooldown";
import { useThemeNavigation } from "../../hooks/useThemeNavigation";

import { auth, requestEmailCode, startOAuth, verifyEmailCode } from "../../services/auth";

import styles from "./AuthPage.module.scss";

interface AuthPageProps {
  mode: "signin" | "signup";
}

export function AuthPage({ mode }: AuthPageProps) {
  const location = useLocation();

  const { navigateWithTheme } = useThemeNavigation();

  const [pending, setPending] = useState<"google" | "github" | "send" | "verify" | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [notice, setNotice] = useState(
    location.state?.oauthError ? "Sign-in didn’t finish. Please try again." : "",
  );

  const { seconds, startCooldown } = useEmailCooldown(email);
  const resendLabel = seconds ? `Resend code in ${seconds}s` : "Resend code";
  const continueLabel = seconds ? "Enter existing code" : "Continue with email";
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

  async function submitEmail(operation: "send" | "verify") {
    if (operation === "send" && seconds > 0) {
      setSent(true);
      setNotice("");

      return;
    }

    if (!auth) {
      setNotice("Email sign-in is unavailable on this site.");

      return;
    }

    setPending(operation);
    setNotice("");

    try {
      if (operation === "send") {
        await requestEmailCode(email.trim());
        startCooldown();
        setCode("");
        setSent(true);
        setNotice("Check your inbox for a new code.");

        return;
      }

      await verifyEmailCode(email.trim(), code.trim());
      navigateWithTheme("/", { replace: true });
    } catch (error) {
      if (error instanceof Error && "status" in error && error.status === 429) {
        setNotice("Too many attempts. Please wait before trying again.");
      } else if (operation === "send") {
        setNotice("Couldn’t send a code. Check your email address and try again.");
      } else {
        setNotice("Couldn’t verify that code. Try again or request a new code.");
      }
    } finally {
      setPending(null);
    }
  }

  function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitEmail(sent ? "verify" : "send");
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
          {sent ? (
            <>
              <label htmlFor="auth-code">One-time code</label>
              <input
                aria-describedby="auth-code-hint"
                autoComplete="one-time-code"
                autoFocus
                disabled={busy}
                id="auth-code"
                inputMode="numeric"
                onChange={(event) => setCode(event.target.value)}
                pattern="[0-9]+"
                required
                type="text"
                value={code}
              />
              <p id="auth-code-hint">Enter the code sent to {email}.</p>
              <button disabled={busy} type="submit">
                {pending === "verify" ? "Verifying…" : "Verify code"}
              </button>
              <div className={styles.codeActions}>
                <button disabled={busy || seconds > 0} onClick={() => submitEmail("send")} type="button">
                  {pending === "send" ? "Sending…" : resendLabel}
                </button>
                <button disabled={busy} onClick={() => {
                  setSent(false);
                  setCode("");
                  setNotice("");
                }} type="button">
                  Change email
                </button>
              </div>
            </>
          ) : (
            <>
              <label htmlFor="auth-email">Email address</label>
              <input
                aria-describedby="auth-email-hint"
                autoComplete="email"
                disabled={busy}
                id="auth-email"
                name="email"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
                type="email"
                value={email}
              />
              <p id="auth-email-hint">We’ll email you a one-time code. No password needed.</p>
              <button disabled={busy} type="submit">
                {pending === "send" ? "Sending…" : continueLabel}
              </button>
            </>
          )}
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
                {!sent && <ThemeLink to="/">Explore repositories without an account</ThemeLink>}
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
