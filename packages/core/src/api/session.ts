/**
 * Session API
 *
 * Provides methods for managing user session properties and retrieving session metadata.
 *
 * A user session is a period of user interaction with the app. It ends after a period of
 * inactivity, when it reaches its maximum duration, or when `endUserSession` is called. Each
 * user session is made up of one or more session parts, and a new part starts every time
 * the app moves between the foreground and the background.
 *
 * @see {@link https://embrace.io/docs/react-native/features/identify-users | Session Properties Documentation}
 * @see {@link https://embrace.io/docs/react-native/features/session-metadata | Session Metadata Documentation}
 */

import {safePromise} from "../utils/promiseHandler";
import {logger} from "../utils/EmbraceLogger";
import {EmbraceManagerModule} from "../EmbraceManagerModule";

type LastRunEndState = "INVALID" | "CRASH" | "CLEAN_EXIT";

/**
 * How long a user session property lasts.
 *
 * - `"userSession"` - cleared when the current user session ends. On Android it is also cleared
 *   when the app process ends, even if the user session continues in the next process.
 * - `"process"` - cleared when the app process ends, even if the user session continues in the
 *   next process. Kept across user sessions within the same process.
 * - `"permanent"` - kept across user sessions and app launches until it is removed
 */
type PropertyScope = "userSession" | "process" | "permanent";

const PROPERTY_SCOPES: readonly PropertyScope[] = [
  "userSession",
  "process",
  "permanent",
];

/**
 * Adds a key-value property to the current user session.
 *
 * User session properties are searchable in the Embrace dashboard and can be used to
 * filter and categorize sessions.
 *
 * Avoid reusing a key with a different scope: Android replaces the existing property, while iOS
 * keeps both and reports the one with the shorter scope.
 *
 * @param key - The property name
 * @param value - The property value
 * @param scope - How long the property lasts, see {@link PropertyScope}. Defaults to `"userSession"`.
 * @returns A promise that resolves to `true` if the property was successfully added, `false` otherwise
 *
 * @example
 * ```typescript
 * import { addUserSessionProperty } from '@embrace-io/react-native';
 *
 * // Cleared when the user session ends
 * addUserSessionProperty('launch_type', 'push_notification');
 *
 * // Cleared when the app process ends
 * addUserSessionProperty('cold_start', 'true', 'process');
 *
 * // Kept until removed
 * addUserSessionProperty('subscription_tier', 'premium', 'permanent');
 * ```
 */
const addUserSessionProperty = (
  key: string,
  value: string,
  scope: PropertyScope = "userSession",
): Promise<boolean> => {
  if (!PROPERTY_SCOPES.includes(scope)) {
    logger.warn(
      `addUserSessionProperty: invalid scope "${String(scope)}", expected one of ${PROPERTY_SCOPES.join(", ")}`,
    );
    return Promise.resolve(false);
  }

  return safePromise(
    EmbraceManagerModule.addUserSessionProperty(key, value, scope),
    "addUserSessionProperty",
    false,
  );
};

/**
 * Removes a previously set user session property, whatever its scope.
 *
 * @param key - The property name to remove
 * @returns A promise from the native module call
 *
 * @example
 * ```typescript
 * import { removeUserSessionProperty } from '@embrace-io/react-native';
 *
 * removeUserSessionProperty('launch_type');
 * ```
 */
const removeUserSessionProperty = (key: string) =>
  safePromise(
    EmbraceManagerModule.removeUserSessionProperty(key),
    "removeUserSessionProperty",
    false,
  );

/**
 * Manually ends the current user session and starts a new one.
 *
 * User sessions normally end after a period of inactivity or when they reach their maximum
 * duration; moving the app to the background only ends the current session part. Use this to
 * force a user session boundary at a specific point in the user flow, such as a logout.
 *
 * Calls made within 5 seconds of the previous call are ignored.
 *
 * @returns A promise from the native module call
 *
 * @example
 * ```typescript
 * import { endUserSession } from '@embrace-io/react-native';
 *
 * // End the user session when the user logs out
 * await endUserSession();
 * ```
 */
const endUserSession = () =>
  safePromise(EmbraceManagerModule.endUserSession(), "endUserSession", false);

/**
 * Retrieves the ID of the current user session.
 *
 * Must be called after the SDK has been initialized.
 *
 * @returns A promise that resolves to the current user session ID string
 *
 * @example
 * ```typescript
 * import { getCurrentUserSessionId } from '@embrace-io/react-native';
 *
 * const userSessionId = await getCurrentUserSessionId();
 * console.log('Current user session:', userSessionId);
 * ```
 */
const getCurrentUserSessionId = (): Promise<string> =>
  safePromise(
    EmbraceManagerModule.getCurrentUserSessionId(),
    "getCurrentUserSessionId",
    "",
  );

/**
 * Returns the end state of the previous app instance (cold launch).
 *
 * Use this to detect whether the app previously crashed and adjust behavior
 * or UI accordingly (e.g., show a recovery message).
 *
 * The value persists across background/foreground cycles within the same cold launch.
 * It only changes after a full app restart.
 *
 * @returns A promise that resolves to one of:
 *   - `"INVALID"` - SDK was not started when this was called
 *   - `"CRASH"` - The previous app instance ended in a crash
 *   - `"CLEAN_EXIT"` - The previous app instance exited cleanly
 *
 * @example
 * ```typescript
 * import { getLastRunEndState } from '@embrace-io/react-native';
 *
 * const lastState = await getLastRunEndState();
 * if (lastState === 'CRASH') {
 *   // Show recovery UI or send diagnostic info
 * }
 * ```
 */
const getLastRunEndState = (): Promise<LastRunEndState> =>
  safePromise(
    EmbraceManagerModule.getLastRunEndState() as Promise<LastRunEndState>,
    "getLastRunEndState",
    "INVALID",
  );

/**
 * Retrieves the Embrace device ID.
 *
 * The device ID is a stable identifier assigned by the Embrace SDK that persists
 * across user sessions. It can be used to look up all sessions from a specific device
 * in the Embrace dashboard.
 *
 * @returns A promise that resolves to the device ID string
 *
 * @example
 * ```typescript
 * import { getDeviceId } from '@embrace-io/react-native';
 *
 * const deviceId = await getDeviceId();
 * console.log('Embrace Device ID:', deviceId);
 * ```
 */
const getDeviceId = (): Promise<string> =>
  safePromise(EmbraceManagerModule.getDeviceId(), "getDeviceId", "");

export {
  addUserSessionProperty,
  removeUserSessionProperty,
  endUserSession,
  getCurrentUserSessionId,
  getLastRunEndState,
  getDeviceId,
  type LastRunEndState,
  type PropertyScope,
};
