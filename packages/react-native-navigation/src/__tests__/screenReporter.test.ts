import {NativeModules, Platform, TurboModuleRegistry} from "react-native";

import {
  reportScreenStart,
  reportScreenStop,
  resetScreenReporter,
} from "../instrumentation/utils/screenReporter";

describe("screenReporter", () => {
  const originalOS = Platform.OS;
  const mockStartScreen = jest.fn().mockResolvedValue(true);
  const mockStopScreen = jest.fn().mockResolvedValue(true);
  let getModule: jest.SpyInstance;

  const setPlatform = (os: typeof Platform.OS) => {
    Object.defineProperty(Platform, "OS", {value: os, configurable: true});
  };

  beforeEach(() => {
    resetScreenReporter();
    getModule = jest.spyOn(TurboModuleRegistry, "get").mockReturnValue({
      startScreen: mockStartScreen,
      stopScreen: mockStopScreen,
    } as never);
  });

  afterEach(() => {
    setPlatform(originalOS);
    getModule.mockRestore();
    delete NativeModules.EmbraceManager;
  });

  it("reports screens through EmbraceManager on Android", () => {
    setPlatform("android");

    reportScreenStart("home", 1234);
    reportScreenStart("back", null);
    reportScreenStop();

    expect(getModule).toHaveBeenCalledWith("EmbraceManager");
    expect(mockStartScreen).toHaveBeenNthCalledWith(1, "home", 1234);
    expect(mockStartScreen).toHaveBeenNthCalledWith(2, "back", null);
    expect(mockStopScreen).toHaveBeenCalledTimes(1);
  });

  it("falls back to the legacy native module", () => {
    setPlatform("android");
    getModule.mockReturnValue(null);
    NativeModules.EmbraceManager = {startScreen: mockStartScreen};

    reportScreenStart("home", null);
    // a module without stopScreen is skipped
    reportScreenStop();

    expect(mockStartScreen).toHaveBeenCalledWith("home", null);
    expect(mockStopScreen).not.toHaveBeenCalled();
  });

  it("does nothing on iOS", () => {
    setPlatform("ios");

    reportScreenStart("home", 1234);
    reportScreenStop();

    expect(getModule).not.toHaveBeenCalled();
    expect(mockStartScreen).not.toHaveBeenCalled();
    expect(mockStopScreen).not.toHaveBeenCalled();
  });

  it("does nothing when core is not linked", () => {
    setPlatform("android");
    getModule.mockReturnValue(null);

    expect(() => reportScreenStart("home", 1234)).not.toThrow();
    expect(() => reportScreenStop()).not.toThrow();
  });

  it("swallows a native rejection", async () => {
    setPlatform("android");
    mockStartScreen.mockRejectedValueOnce(new Error("not started"));

    reportScreenStart("home", 1234);
    await Promise.resolve();

    expect(mockStartScreen).toHaveBeenCalled();
  });
});
