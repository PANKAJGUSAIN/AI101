import { useEffect, useState } from "react";

import { EMAIL_RESEND_SECONDS } from "../constants";

export function useEmailCooldown(email: string) {
  const [deadlines, setDeadlines] = useState(new Map<string, number>());
  const [now, setNow] = useState(Date.now);

  const address = email.trim().toLowerCase();
  const deadline = deadlines.get(address) ?? 0;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const active = Array.from(deadlines.values()).some((expiry) => expiry > now);

  useEffect(() => {
    if (!active) {
      return;
    }

    const timer = window.setInterval(() => setNow(Date.now()), 1000);

    return () => window.clearInterval(timer);
  }, [active, deadlines]);

  function startCooldown() {
    const time = Date.now();

    setNow(time);
    setDeadlines((previous) => new Map(previous).set(address, time + EMAIL_RESEND_SECONDS * 1000));
  }

  return { seconds, startCooldown };
}
