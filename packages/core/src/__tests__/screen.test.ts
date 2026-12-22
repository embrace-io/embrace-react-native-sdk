import {startScreen, stopScreen} from "../api/screen";

const mockStartScreen = jest.fn().mockReturnValue(Promise.resolve(true));
const mockStopScreen = jest.fn().mockReturnValue(Promise.resolve(true));

jest.mock("../EmbraceManagerModule", () => ({
  EmbraceManagerModule: {
    startScreen: (name: string, navigationStartMs: number | null) =>
      mockStartScreen(name, navigationStartMs),
    stopScreen: () => mockStopScreen(),
  },
}));

describe("screens", () => {
  test("startScreen passes the navigation start", async () => {
    expect(await startScreen("home", 1718386928001)).toBe(true);
    expect(mockStartScreen).toHaveBeenCalledWith("home", 1718386928001);
  });

  test("startScreen without a navigation start sends null", async () => {
    await startScreen("home");
    expect(mockStartScreen).toHaveBeenCalledWith("home", null);
  });

  test("startScreen resolves false when native rejects", async () => {
    mockStartScreen.mockReturnValueOnce(Promise.reject(new Error("failed")));
    expect(await startScreen("home", null)).toBe(false);
  });

  test("stopScreen", async () => {
    expect(await stopScreen()).toBe(true);
    expect(mockStopScreen).toHaveBeenCalled();
  });
});
