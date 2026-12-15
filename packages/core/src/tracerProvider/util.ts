import {Attributes, TimeInput, Link} from "@opentelemetry/api";

import {logger} from "../utils/EmbraceLogger";

// The largest epoch millisecond value every date conversion in the Apple SDK can represent: beyond it, converting
// the date to integer nanoseconds is a fatal error in Swift.
const MAX_EPOCH_MILLISECONDS = 9_223_372_036_000;

/**
 * Several different primitive types are valid as TimeInput, normalize to a whole number of epoch milliseconds
 * to simplify communication with the native modules. `0` means no time was given and the native side uses the
 * current time; invalid input is replaced by `0` with a warning.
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
    epochMilliseconds = time;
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
