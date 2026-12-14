/**
 * The native Embrace SDK's clock, readable from JS without a bridge call per timestamp.
 *
 * The native SDK's "now" is captured as an offset from `performance.now()`, so adding the offset to a
 * `performance.now()` reading gives a time in the frame native telemetry uses, and differences between readings give
 * monotonic durations. On Android the SDK clock is sampled once per process and ignores later wall-clock changes,
 * so it can differ from `Date.now()`; on iOS it is `Date()`, the same frame as `Date.now()`.
 *
 * The offset is captured at init and whenever the app becomes active. Sleep, the main thing that moves it, happens
 * in the background, so the foreground capture covers it; a wall-clock step or NTP slew while the app stays in the
 * foreground leaves it off by that amount until the next foreground.
 *
 * Internal to this repository's packages: not part of the public API.
 */
import {AppState} from "react-native";

import {EmbraceManagerModule} from "../EmbraceManagerModule";

const MAX_CAPTURE_ATTEMPTS = 3;
// A bracket this tight is already well under the native clock's 1 ms resolution on Android
const GOOD_ENOUGH_HALF_WIDTH_MS = 0.1;

// Native-frame milliseconds minus performance.now(), or null when there is no anchor
let offset: number | null = null;
let captures = 0;
let appStateListenerInstalled = false;

const perfNow = (): number | null =>
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : null;

const readNativeNowMs = (): number | null => {
  const getClockAnchor = EmbraceManagerModule.getClockAnchor;
  // Absent when a newer JS bundle runs on an older native module
  if (typeof getClockAnchor !== "function") {
    return null;
  }

  const nativeNowMs = getClockAnchor()?.nativeNowMs;
  return typeof nativeNowMs === "number" &&
    Number.isFinite(nativeNowMs) &&
    nativeNowMs > 0
    ? nativeNowMs
    : null;
};

/**
 * Brackets the synchronous native read with two `performance.now()` reads and takes the native time as having been
 * read at the bracket's midpoint, so the error is at most half the bracket. Keeps the tightest of a few attempts.
 */
const measureOffset = (): number | null => {
  let best: {offset: number; halfWidth: number} | null = null;

  for (let i = 0; i < MAX_CAPTURE_ATTEMPTS; i++) {
    const p0 = perfNow();
    if (p0 === null) {
      return null;
    }

    const nativeNowMs = readNativeNowMs();
    const p1 = perfNow() as number;

    if (nativeNowMs === null) {
      return null;
    }

    const halfWidth = (p1 - p0) / 2;
    if (!best || halfWidth < best.halfWidth) {
      best = {offset: nativeNowMs - (p0 + p1) / 2, halfWidth};
    }

    if (halfWidth < GOOD_ENOUGH_HALF_WIDTH_MS) {
      break;
    }
  }

  return best && best.offset;
};

// A missing or throwing native method leaves no anchor, and the clock falls back to Date.now()-based time
const capture = () => {
  captures++;

  try {
    offset = measureOffset();
  } catch {
    offset = null;
  }
};

/**
 * The current time in the native SDK's clock frame, in fractional milliseconds since the epoch.
 */
const now = (): number => {
  const p = offset === null ? null : perfNow();
  return offset !== null && p !== null ? offset + p : Date.now();
};

/**
 * A `performance.now()` value in the native SDK's clock frame. Exact for a value captured since the anchor was last
 * captured; without an anchor it is placed by its age relative to `Date.now()`.
 */
const fromPerformanceNow = (p: number): number => {
  if (offset !== null) {
    return offset + p;
  }

  const current = perfNow();
  return current === null ? Date.now() : Date.now() - (current - p);
};

/**
 * A wall-clock epoch time in the native SDK's clock frame. On iOS the correction is about zero; on Android it removes
 * any wall-clock step since the SDK's clock was sampled. Unchanged without an anchor.
 */
const fromEpoch = (ms: number): number =>
  offset === null ? ms : ms + (now() - Date.now());

/**
 * Increments on every capture, so a measurement whose start and end were taken in different epochs is known to
 * have spanned a re-anchor.
 */
const epoch = (): number => captures;

/**
 * Captures the first anchor and installs the listener that re-captures whenever the app becomes active. Called once
 * the native SDK has been initialized. Returns the new epoch.
 */
const init = (): number => {
  capture();

  if (!appStateListenerInstalled) {
    appStateListenerInstalled = true;
    AppState.addEventListener("change", appState => {
      if (appState === "active") {
        capture();
      }
    });
  }

  return captures;
};

const clock = {now, fromPerformanceNow, fromEpoch, epoch, init};

export {clock};
