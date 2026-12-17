import {Attributes, TimeInput, Link} from "@opentelemetry/api";

import {logger} from "../utils/EmbraceLogger";

// The largest epoch millisecond value every date conversion in the Apple SDK can represent: beyond it, converting
// the date to integer nanoseconds is a fatal error in Swift.
const MAX_EPOCH_MILLISECONDS = 9_223_372_036_000;

// normalizeTime treats a number below this as a performance.now() value instead of epoch milliseconds. As epoch
// milliseconds, 1e11 is March 1973. As a performance.now() value, which React Native measures from device boot, it
// is more than three years of uptime.
const PERFORMANCE_NOW_CUTOFF = 1e11;

/**
 * Converts a number to epoch milliseconds. A number below PERFORMANCE_NOW_CUTOFF is considered a performance.now()
 * value, so this subtracts its age from Date.now() rather than relying on performance.timeOrigin, which React Native
 * lacks before 0.82. Returns 0 when performance.now() is unavailable, so normalizeTime rejects it.
 *
 * Note that performance.now() doesn't count sleep on Android, or on iOS from React Native 0.86, so if the device
 * sleeps between capturing the value and passing it in here, the result will be off by the length of the sleep.
 */
const numberToEpochMilliseconds = (time: number): number => {
  // Numbers at or above the cutoff are considered epoch milliseconds. Zero, negative and NaN values are returned
  // unchanged so normalizeTime rejects them with a warning.
  if (!(time > 0 && time < PERFORMANCE_NOW_CUTOFF)) {
    return time;
  }

  if (
    typeof performance === "undefined" ||
    typeof performance.now !== "function"
  ) {
    return 0;
  }

  return Date.now() - (performance.now() - time);
};

/**
 * Several different primitive types are valid as TimeInput, normalize to a whole number of epoch milliseconds
 * to simplify communication with the native modules. normalizeTime treats a number below 1e11 as a performance.now()
 * value, and any other number, a Date or an HrTime as epoch time. `0` means no time was given and the native side
 * uses the current time; invalid input is replaced by `0` with a warning.
 *
 * See https://reactnative.dev/docs/native-modules-android#argument-types and https://reactnative.dev/docs/native-modules-ios#argument-types
 */
const normalizeTime = (time?: TimeInput): number => {
  if (time === undefined || time === 0) {
    return 0;
  }

  // Anything that is not a number, a Date or an HrTime stays 0 and is rejected below
  let epochMilliseconds = 0;

  if (typeof time === "number") {
    epochMilliseconds = numberToEpochMilliseconds(time);
  } else if (time instanceof Date) {
    epochMilliseconds = time.getTime();
  } else if (
    Array.isArray(time) &&
    time.length === 2 &&
    typeof time[0] === "number" &&
    typeof time[1] === "number"
  ) {
    // HrTime
    epochMilliseconds = time[0] * 1000 + Math.round(time[1] / 1e6);
  }

  if (epochMilliseconds > 0 && epochMilliseconds <= MAX_EPOCH_MILLISECONDS) {
    return Math.round(epochMilliseconds);
  }

  let received: string;
  try {
    received = String(time);
  } catch {
    // An object without a usable toString must not make a span method throw
    received = typeof time;
  }
  logger.warn(
    `received invalid time input '${received}', using the current time instead`,
  );
  return 0;
};

/**
 * Parsing is handled on the native side, just need to make sure it is always defined
 */
const normalizeAttributes = (attributes?: Attributes) => {
  return attributes || {};
};

/**
 * Parsing is handled on the native side, just need to make sure it is always defined
 */
const normalizeLinks = (links?: Link[]) => {
  return links || [];
};

const isAttributes = (
  attributesOrTimeInput: Attributes | TimeInput | undefined,
): attributesOrTimeInput is Attributes => {
  return (
    typeof attributesOrTimeInput === "object" &&
    !(attributesOrTimeInput instanceof Date) &&
    !Array.isArray(attributesOrTimeInput)
  );
};

export {normalizeTime, normalizeAttributes, normalizeLinks, isAttributes};
