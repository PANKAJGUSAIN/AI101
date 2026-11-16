import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";

import { finishOAuth } from "../../services/auth";

export function AuthCallback() {
  const navigate = useNavigate();

  const exchange = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    let active = true;

    // React Strict Mode replays effects, but the OAuth code is single-use.
    exchange.current ??= finishOAuth(new URL(window.location.href));
    exchange.current.then((success) => {
      if (active) {
        navigate(success ? "/" : "/signin", {
          replace: true,
          state: { oauthError: !success },
        });
      }
    });

    return () => {
      active = false;
    };
  }, [navigate]);

  return <main role="status">Completing sign-in…</main>;
}
