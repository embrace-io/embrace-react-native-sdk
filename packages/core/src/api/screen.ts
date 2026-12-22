/**
 * Screen API
 *
 * Reports the app's JS screens to the native SDK's screen model, so native screen telemetry follows the JS
 * screen rather than the host Activity. Android only for now; on iOS both calls resolve `false` and do nothing.
 */

import {safePromise} from "../utils/promiseHandler";
import {EmbraceManagerModule} from "../EmbraceManagerModule";

/**
 * Reports that a JS screen is now shown, stopping the screen reported before it.
 *
 * @param name - The screen's name, such as the route name
 * @param navigationStartMs - When the navigation to this screen began, in epoch milliseconds from `Date.now()`.
 * Pass `null` when the screen was returned to (a back navigation, or a tab visited before) or at launch.
 * @returns A promise that resolves to `true` if the screen was reported, `false` otherwise
 */
const startScreen = (
  name: string,
  navigationStartMs: number | null = null,
): Promise<boolean> =>
  safePromise(
    EmbraceManagerModule.startScreen(name, navigationStartMs),
    "startScreen",
    false,
  );

/**
 * Reports that the current JS screen is no longer shown, with no screen replacing it.
 *
 * @returns A promise that resolves to `true` if the screen was stopped, `false` otherwise
 */
const stopScreen = (): Promise<boolean> =>
  safePromise(EmbraceManagerModule.stopScreen(), "stopScreen", false);

export {startScreen, stopScreen};
