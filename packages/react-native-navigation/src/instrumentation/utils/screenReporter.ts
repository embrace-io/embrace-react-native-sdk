import {NativeModules, Platform, TurboModule} from "react-native";
import {TurboModuleRegistry} from "react-native";

/**
 * The part of `@embrace-io/react-native`'s native module that reports screens. This package doesn't depend on
 * the core package, so it looks the module up itself and does nothing when the app doesn't link core, or links a
 * version without these methods.
 */
interface ScreenReportingModule extends TurboModule {
  startScreen?: (
    name: string,
    navigationStartMs: number | null,
  ) => Promise<boolean>;
  stopScreen?: () => Promise<boolean>;
}

const MODULE_NAME = "EmbraceManager";

let cachedModule: ScreenReportingModule | null | undefined;

const getModule = (): ScreenReportingModule | null => {
  if (cachedModule === undefined) {
    // Only the Android SDK has a screen model to report into; on iOS the native methods are no-ops
    cachedModule =
      Platform.OS === "android"
        ? (TurboModuleRegistry?.get?.<ScreenReportingModule>(MODULE_NAME) ??
          (NativeModules?.[MODULE_NAME] as ScreenReportingModule | undefined) ??
          null)
        : null;
  }
  return cachedModule;
};

const ignoreRejection = (result: Promise<boolean> | undefined) => {
  result?.catch?.(() => undefined);
};

const reportScreenStart = (name: string, navigationStartMs: number | null) => {
  const module = getModule();
  if (typeof module?.startScreen === "function") {
    ignoreRejection(module.startScreen(name, navigationStartMs));
  }
};

const reportScreenStop = () => {
  const module = getModule();
  if (typeof module?.stopScreen === "function") {
    ignoreRejection(module.stopScreen());
  }
};

// Lets tests look the module up again after changing the platform or the mocked modules
const resetScreenReporter = () => {
  cachedModule = undefined;
};

export {reportScreenStart, reportScreenStop, resetScreenReporter};
