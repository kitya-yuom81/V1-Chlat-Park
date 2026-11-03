"use client";

import { useEffect, useState } from "react";

/** `02:38:14` since `since`, ticking every second (the prototype's "LIVE"). */
export function LiveDuration({ since }: { since: string }) {
  const start = Date.parse(since);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);
  const seconds = Math.max(0, Math.floor((now - start) / 1000));
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    <time
      className="session-time"
      dateTime={new Date(start).toISOString()}
      suppressHydrationWarning
    >
      {pad(Math.floor(seconds / 3600))}:{pad(Math.floor((seconds % 3600) / 60))}:{pad(seconds % 60)}
    </time>
  );
}

/** `04:42` until `until`, for an exit pass; calls `onEnd` once at zero. */
export function Countdown({ until, onEnd }: { until: string; onEnd?: () => void }) {
  const end = Date.parse(until);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);
  const left = Math.max(0, Math.floor((end - now) / 1000));
  useEffect(() => {
    if (left === 0) onEnd?.();
  }, [left, onEnd]);
  return (
    <strong suppressHydrationWarning>
      {String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}
    </strong>
  );
}
