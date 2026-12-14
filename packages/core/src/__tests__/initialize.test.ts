import {version as REACT_NATIVE_VERSION} from "react-native/package.json";
import {waitFor} from "@testing-library/react-native";

import {version as SDK_VERSION} from "../../package.json";

const mockInitializeReactNativeSDK = jest.fn();
const mockLogUnhandledJSException = jest.fn().mockResolvedValue(true);
const mockEnableRejectionTracking = jest.fn();
const mockEnableOrientationTracking = jest.fn();
const mockRegisterTracerProvider = jest.fn();
const mockClockInit = jest.fn();

jest.mock("../EmbraceManagerModule", () => ({
  EmbraceManagerModule: {
    initializeReactNativeSDK: mockInitializeReactNativeSDK,
    logUnhandledJSException: mockLogUnhandledJSException,
  },
}));

jest.mock("promise/setimmediate/rejection-tracking", () => ({
  enable: mockEnableRejectionTracking,
}));

jest.mock("../utils/orientation", () => ({
  enableOrientationTracking: mockEnableOrientationTracking,
}));

jest.mock("../tracerProvider/register", () => ({
  registerTracerProvider: mockRegisterTracerProvider,
}));

jest.mock("../utils/clock", () => ({
  clock: {init: mockClockInit},
}));

const mockIsDev = (isDev: boolean) =>
  // @ts-expect-error __DEV__ isn't expected on `global`'s type, but it does exist here since jest adds it to
  // simulate a React Native environment
  jest.replaceProperty(global, "__DEV__", isDev);

describe("SDK initialization", () => {
  let core: typeof import("../initialize");
  let originalGlobalHandler: ReturnType<typeof ErrorUtils.getGlobalHandler>;
  let setGlobalHandler: jest.SpyInstance;

  beforeEach(() => {
    mockIsDev(false);
    mockInitializeReactNativeSDK.mockReturnValue(true);

    originalGlobalHandler = ErrorUtils.getGlobalHandler();
    setGlobalHandler = jest.spyOn(ErrorUtils, "setGlobalHandler");

    jest.resetModules();
    core = require("../initialize");
  });

  afterEach(() => {
    jest.restoreAllMocks();
    ErrorUtils.setGlobalHandler(originalGlobalHandler);
  });

  describe("on success", () => {
    test("sends the JS metadata to native in a single call", () => {
      expect(core.initialize({patch: "v1"})).toBe(true);

      expect(mockInitializeReactNativeSDK).toHaveBeenCalledTimes(1);
      expect(mockInitializeReactNativeSDK).toHaveBeenCalledWith({
        reactNativeVersion: REACT_NATIVE_VERSION,
        sdkVersion: SDK_VERSION,
        javaScriptPatchNumber: "v1",
        resolveDefaultBundlePath: true,
      });
    });

    test("omits the patch and skips the default bundle path in dev", () => {
      mockIsDev(true);

      expect(core.initialize()).toBe(true);

      expect(mockInitializeReactNativeSDK).toHaveBeenCalledWith({
        reactNativeVersion: REACT_NATIVE_VERSION,
        sdkVersion: SDK_VERSION,
        resolveDefaultBundlePath: false,
      });
    });

    test("omits an empty patch", () => {
      expect(core.initialize({patch: ""})).toBe(true);

      expect(mockInitializeReactNativeSDK).toHaveBeenCalledWith({
        reactNativeVersion: REACT_NATIVE_VERSION,
        sdkVersion: SDK_VERSION,
        resolveDefaultBundlePath: true,
      });
    });

    test("anchors the JS clock right after the native call returns", () => {
      mockInitializeReactNativeSDK.mockImplementation(() => {
        expect(mockClockInit).not.toHaveBeenCalled();
        return true;
      });
      mockRegisterTracerProvider.mockImplementation(() => {
        expect(mockClockInit).toHaveBeenCalledTimes(1);
      });

      expect(core.initialize()).toBe(true);

      expect(mockClockInit).toHaveBeenCalledTimes(1);
      expect(mockRegisterTracerProvider).toHaveBeenCalledTimes(1);
    });

    test("ignores a second call and installs everything once", () => {
      expect(core.initialize()).toBe(true);
      expect(core.initialize({patch: "v2"})).toBe(true);

      expect(mockInitializeReactNativeSDK).toHaveBeenCalledTimes(1);
      expect(mockClockInit).toHaveBeenCalledTimes(1);
      expect(setGlobalHandler).toHaveBeenCalledTimes(1);
      expect(console.warn).toHaveBeenCalledWith(
        "[Embrace] `initialize` has already been called, ignoring this call.",
      );
    });

    test("continues without a global handler when ErrorUtils is not defined", () => {
      // @ts-expect-error ErrorUtils is declared as always defined
      jest.replaceProperty(global, "ErrorUtils", undefined);

      expect(core.initialize()).toBe(true);

      expect(console.warn).toHaveBeenCalledWith(
        "[Embrace] ErrorUtils is not defined, not capturing unhandled exceptions.",
      );
    });
  });

  test("logs an error, returns false and installs nothing when the native call throws", () => {
    mockInitializeReactNativeSDK.mockImplementation(() => {
      throw new Error("native call failed");
    });

    expect(
      core.initialize({
        trackUnhandledRejections: true,
        trackScreenOrientation: true,
      }),
    ).toBe(false);

    expect(console.error).toHaveBeenCalledWith(
      "[Embrace] Failed to initialize the SDK: Error: native call failed",
    );
    expect(setGlobalHandler).not.toHaveBeenCalled();
    expect(mockEnableRejectionTracking).not.toHaveBeenCalled();
    expect(mockEnableOrientationTracking).not.toHaveBeenCalled();
    expect(mockRegisterTracerProvider).not.toHaveBeenCalled();
    expect(mockClockInit).not.toHaveBeenCalled();
  });

  describe("when the native SDK is not started", () => {
    beforeEach(() => {
      mockInitializeReactNativeSDK.mockReturnValue(false);
    });

    test("throws in dev", () => {
      mockIsDev(true);

      expect(() => core.initialize()).toThrow(
        "The Embrace native SDK has not been started",
      );
    });

    test("logs an error, returns false and installs nothing in release", () => {
      expect(
        core.initialize({
          trackUnhandledRejections: true,
          trackScreenOrientation: true,
        }),
      ).toBe(false);

      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("The Embrace native SDK has not been started"),
      );
      expect(setGlobalHandler).not.toHaveBeenCalled();
      expect(mockEnableRejectionTracking).not.toHaveBeenCalled();
      expect(mockEnableOrientationTracking).not.toHaveBeenCalled();
      expect(mockRegisterTracerProvider).not.toHaveBeenCalled();
      expect(mockClockInit).not.toHaveBeenCalled();
    });

    test("tries again on the next call", () => {
      expect(core.initialize()).toBe(false);

      mockInitializeReactNativeSDK.mockReturnValue(true);

      expect(core.initialize()).toBe(true);
    });
  });

  describe("logLevel", () => {
    test("prints warnings from the rest of the SDK by default", async () => {
      const session = require("../api/session");

      expect(core.initialize()).toBe(true);
      await session.addUserSessionProperty("foo", "bar", "invalid");

      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining("addUserSessionProperty: invalid scope"),
      );
    });

    test("silences warnings from the rest of the SDK when set to error", async () => {
      const session = require("../api/session");

      expect(core.initialize({logLevel: "error"})).toBe(true);
      await session.addUserSessionProperty("foo", "bar", "invalid");

      expect(console.warn).not.toHaveBeenCalled();
    });

    test("keeps the level from the first call", async () => {
      const session = require("../api/session");

      expect(core.initialize({logLevel: "error"})).toBe(true);
      expect(core.initialize({logLevel: "info"})).toBe(true);
      await session.addUserSessionProperty("foo", "bar", "invalid");

      expect(console.warn).not.toHaveBeenCalled();
    });
  });

  describe("global error handler", () => {
    test("logs an unhandled exception and forwards it to the previous handler", async () => {
      const mockPreviousHandler = jest.fn();
      ErrorUtils.setGlobalHandler(mockPreviousHandler);

      core.initialize();

      const err = Error("My custom error message");
      ErrorUtils.getGlobalHandler()(err, true);

      await waitFor(() => {
        expect(mockPreviousHandler).toHaveBeenCalledWith(err, true);
        expect(mockLogUnhandledJSException).toHaveBeenCalledWith(
          "Error",
          "My custom error message",
          "Error",
          expect.any(String),
        );
      });
    });
  });

  describe("unhandled promise rejection tracking", () => {
    test("is enabled when the option is set", () => {
      expect(core.initialize({trackUnhandledRejections: true})).toBe(true);

      expect(mockEnableRejectionTracking).toHaveBeenCalledTimes(1);
    });

    test("is not enabled by default", () => {
      expect(core.initialize()).toBe(true);

      expect(mockEnableRejectionTracking).not.toHaveBeenCalled();
    });
  });

  describe("screen orientation tracking", () => {
    test("is enabled when the option is set", () => {
      expect(core.initialize({trackScreenOrientation: true})).toBe(true);

      expect(mockEnableOrientationTracking).toHaveBeenCalledTimes(1);
    });

    test("is not enabled by default", () => {
      expect(core.initialize()).toBe(true);

      expect(mockEnableOrientationTracking).not.toHaveBeenCalled();
    });
  });

  describe("tracer provider", () => {
    test("is registered with the default config by default", () => {
      expect(core.initialize()).toBe(true);

      expect(mockRegisterTracerProvider).toHaveBeenCalledTimes(1);
      expect(mockRegisterTracerProvider).toHaveBeenCalledWith(undefined);
    });

    test("is registered with the given config", () => {
      expect(
        core.initialize({tracerProviderConfig: {registerGlobally: false}}),
      ).toBe(true);

      expect(mockRegisterTracerProvider).toHaveBeenCalledWith({
        registerGlobally: false,
      });
    });

    test("is not registered when setupTracerProvider is false", () => {
      expect(
        core.initialize({
          setupTracerProvider: false,
          tracerProviderConfig: {registerGlobally: false},
        }),
      ).toBe(true);

      expect(mockRegisterTracerProvider).not.toHaveBeenCalled();
    });
  });
});
