import type { EmbeddingFailure } from "./types";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function parseRetryAfter(
  value: string | null | undefined,
  now = Date.now(),
): number | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const text = value.trim();

  if (/^[0-9]+$/.test(text)) {
    const seconds = Number(text);

    if (!Number.isSafeInteger(seconds) || seconds > Math.floor(Number.MAX_SAFE_INTEGER / 1000)) {
      return undefined;
    }

    return seconds * 1000;
  }

  if (!Number.isFinite(now)) {
    return undefined;
  }

  const date = parseHttpDate(text, now);

  if (date === undefined) {
    return undefined;
  }

  const delay = Math.max(0, date - now);

  return Number.isSafeInteger(delay) ? delay : undefined;
}

export function providerFailure(response: Response, failure: EmbeddingFailure): EmbeddingFailure {
  if (Number.isInteger(response.status) && response.status >= 100 && response.status <= 599) {
    failure.providerStatusCode = response.status;
  }

  const retryAfterMs = parseRetryAfter(response.headers?.get("Retry-After"));

  if (retryAfterMs !== undefined) {
    failure.retryAfterMs = retryAfterMs;
  }

  return failure;
}

function parseHttpDate(text: string, now: number): number | undefined {
  const currentYear = new Date(now).getUTCFullYear();

  if (!Number.isFinite(currentYear)) {
    return undefined;
  }

  let weekday: string;
  let day: number;
  let month: number;
  let year: number;
  let time: string;
  let obsolete = false;
  let match =
    /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}:\d{2}:\d{2}) GMT$/.exec(
      text,
    );

  if (match) {
    weekday = match[1];
    day = Number(match[2]);
    month = months.indexOf(match[3]);
    year = Number(match[4]);
    time = match[5];
  } else if (
    (match =
      /^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday), (\d{2})-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d{2}) (\d{2}:\d{2}:\d{2}) GMT$/.exec(
        text,
      ))
  ) {
    weekday = match[1].slice(0, 3);
    day = Number(match[2]);
    month = months.indexOf(match[3]);
    time = match[5];
    year = Number(match[4]);
    obsolete = true;
  } else if (
    (match =
      /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) ( [1-9]|\d{2}) (\d{2}:\d{2}:\d{2}) (\d{4})$/.exec(
        text,
      ))
  ) {
    weekday = match[1];
    month = months.indexOf(match[2]);
    day = Number(match[3]);
    time = match[4];
    year = Number(match[5]);
  } else {
    return undefined;
  }

  const [hours, minutes, seconds] = time.split(":").map(Number);

  if (day < 1 || day > 31 || hours > 23 || minutes > 59 || seconds > 59) {
    return undefined;
  }

  if (obsolete) {
    const future = new Date(now);

    future.setUTCFullYear(currentYear + 50);
    year += Math.floor(future.getUTCFullYear() / 100) * 100;
    if (
      year > future.getUTCFullYear() ||
      (year === future.getUTCFullYear() &&
        utcTimestamp(year, month, day, hours, minutes, seconds) > future.getTime())
    ) {
      year -= 100;
    }
  }

  if (year < 0 || year > 9999) {
    return undefined;
  }

  const timestamp = utcTimestamp(year, month, day, hours, minutes, seconds);
  const date = new Date(timestamp);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day ||
    weekdays[date.getUTCDay()] !== weekday
  ) {
    return undefined;
  }

  return timestamp;
}

function utcTimestamp(
  year: number,
  month: number,
  day: number,
  hours: number,
  minutes: number,
  seconds: number,
): number {
  const date = new Date(0);

  date.setUTCFullYear(year, month, day);
  date.setUTCHours(hours, minutes, seconds, 0);

  return date.getTime();
}
