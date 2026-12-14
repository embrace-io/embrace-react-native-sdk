const mockAppStateListener = jest.fn();
const mockModule: {getClockAnchor?: jest.Mock} = {};

jest.mock("react-native", () => ({
  AppState: {
    addEventListener: (type: string, listener: (state: string) => void) =>
      mockAppStateListener(type, listener),
  },
}));

jest.mock("../EmbraceManagerModule", () => ({
  EmbraceManagerModule: mockModule,
}));

const WALL_START = 1_765_000_000_000;
// How far the native SDK clock is from the wall clock, as after an Android wall-clock change
const NATIVE_MINUS_WALL = 3_000;

describe("clock", () => {
  let clock: typeof import("../utils/clock").clock;
  let perf: number;
  let wall: number;
  // Readings performance.now() returns, in order, before falling back to `perf`
  let perfQueue: number[];

  const nativeNow = () => ({nativeNowMs: wall + NATIVE_MINUS_WALL});

  // Moves both clocks forward together, as when nothing has disturbed them
  const advance = (ms: number) => {
    perf += ms;
    wall += ms;
  };

  const appStateListener = (): ((state: string) => void) =>
    mockAppStateListener.mock.calls[0][1];

  beforeEach(() => {
    perf = 1_000;
    wall = WALL_START;
    perfQueue = [];

    jest
      .spyOn(performance, "now")
      .mockImplementation(() =>
        perfQueue.length ? (perfQueue.shift() as number) : perf,
      );
    jest.spyOn(Date, "now").mockImplementation(() => wall);

    mockModule.getClockAnchor = jest.fn(nativeNow);

    jest.resetModules();
    clock = require("../utils/clock").clock;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("capture", () => {
    test("takes the native time as read at the midpoint of the bracket", () => {
      perfQueue = [100, 100.06];
      perf = 100.06;
      mockModule.getClockAnchor?.mockReturnValueOnce({nativeNowMs: 50_000});

      clock.init();

      expect(mockModule.getClockAnchor).toHaveBeenCalledTimes(1);
      expect(clock.fromPerformanceNow(100.03)).toBeCloseTo(50_000, 6);
    });

    test("keeps the tightest of three brackets", () => {
      perfQueue = [0, 10, 20, 22, 30, 36];
      perf = 36;
      mockModule
        .getClockAnchor!.mockReturnValueOnce({nativeNowMs: 10_000})
        .mockReturnValueOnce({nativeNowMs: 20_000})
        .mockReturnValueOnce({nativeNowMs: 30_000});

      clock.init();

      expect(mockModule.getClockAnchor).toHaveBeenCalledTimes(3);
      // The second bracket, [20, 22], is the tightest
      expect(clock.fromPerformanceNow(21)).toBeCloseTo(20_000, 6);
    });

    test("stops early once a bracket is under 0.1 ms", () => {
      perfQueue = [0, 10, 20, 20.1];
      perf = 20.1;
      mockModule
        .getClockAnchor!.mockReturnValueOnce({nativeNowMs: 10_000})
        .mockReturnValueOnce({nativeNowMs: 20_000});

      clock.init();

      expect(mockModule.getClockAnchor).toHaveBeenCalledTimes(2);
      expect(clock.fromPerformanceNow(20.05)).toBeCloseTo(20_000, 6);
    });
  });

  describe("AppState", () => {
    test("becoming active re-captures and increments the epoch, other states do not", () => {
      expect(clock.init()).toBe(1);
      expect(clock.epoch()).toBe(1);
      expect(mockModule.getClockAnchor).toHaveBeenCalledTimes(1);

      expect(mockAppStateListener).toHaveBeenCalledTimes(1);
      expect(mockAppStateListener.mock.calls[0][0]).toBe("change");

      appStateListener()("background");
      appStateListener()("inactive");
      expect(mockModule.getClockAnchor).toHaveBeenCalledTimes(1);
      expect(clock.epoch()).toBe(1);

      appStateListener()("active");
      expect(mockModule.getClockAnchor).toHaveBeenCalledTimes(2);
      expect(clock.epoch()).toBe(2);
    });

    test("the re-capture picks up a sleep", () => {
      clock.init();
      const before = clock.now();

      // A 60 second sleep in the background: the native clock and the wall clock move, performance.now() does not
      wall += 60_000;
      advance(10);
      appStateListener()("active");

      expect(clock.now()).toBe(wall + NATIVE_MINUS_WALL);
      expect(clock.now() - before).toBe(60_010);
    });

    test("nothing but AppState re-captures", () => {
      clock.init();

      wall += 60_000;
      advance(10);
      clock.now();
      clock.fromPerformanceNow(perf);
      clock.fromEpoch(wall);

      expect(mockModule.getClockAnchor).toHaveBeenCalledTimes(1);
      expect(clock.epoch()).toBe(1);
    });

    test("installs the listener only once", () => {
      clock.init();
      clock.init();

      expect(mockAppStateListener).toHaveBeenCalledTimes(1);
    });
  });

  describe("with an anchor", () => {
    let offset: number;

    beforeEach(() => {
      clock.init();
      offset = wall + NATIVE_MINUS_WALL - perf;
      advance(250);
    });

    test("now is offset + performance.now()", () => {
      expect(clock.now()).toBe(offset + perf);
      expect(clock.now()).toBe(wall + NATIVE_MINUS_WALL);
    });

    test("fromPerformanceNow is offset + p", () => {
      expect(clock.fromPerformanceNow(perf - 100)).toBe(offset + perf - 100);
    });

    test("fromEpoch is ms + (now - Date.now())", () => {
      expect(clock.fromEpoch(wall - 100)).toBe(
        wall - 100 + (clock.now() - wall),
      );
      expect(clock.fromEpoch(wall - 100)).toBe(wall - 100 + NATIVE_MINUS_WALL);
    });
  });

  describe("without an anchor", () => {
    const expectFallbacks = () => {
      advance(100);

      expect(clock.now()).toBe(wall);
      expect(clock.fromPerformanceNow(perf - 40)).toBe(wall - 40);
      expect(clock.fromEpoch(wall - 100)).toBe(wall - 100);
    };

    test("before init", () => {
      expectFallbacks();
      expect(clock.epoch()).toBe(0);
    });

    test.each([
      ["missing", () => delete mockModule.getClockAnchor],
      [
        "throwing",
        () =>
          mockModule.getClockAnchor?.mockImplementation(() => {
            throw new Error("boom");
          }),
      ],
      [
        "returning nothing",
        () => mockModule.getClockAnchor?.mockReturnValue(undefined),
      ],
      [
        "returning NaN",
        () => mockModule.getClockAnchor?.mockReturnValue({nativeNowMs: NaN}),
      ],
      [
        "returning a string",
        () => mockModule.getClockAnchor?.mockReturnValue({nativeNowMs: "1"}),
      ],
    ])("getClockAnchor %s", (_, breakNative) => {
      breakNative();

      expect(() => clock.init()).not.toThrow();
      expect(clock.epoch()).toBe(1);
      expectFallbacks();
    });

    test("a native module that is not linked", () => {
      // The unlinked module is a Proxy that throws on every property read
      Object.defineProperty(mockModule, "getClockAnchor", {
        configurable: true,
        get() {
          throw new Error("not linked");
        },
      });

      try {
        expect(() => clock.init()).not.toThrow();
        expectFallbacks();
      } finally {
        delete mockModule.getClockAnchor;
      }
    });

    test("a failed re-capture drops the anchor until the next one succeeds", () => {
      clock.init();
      expect(clock.now()).toBe(wall + NATIVE_MINUS_WALL);

      mockModule.getClockAnchor?.mockImplementation(() => {
        throw new Error("boom");
      });
      appStateListener()("active");
      expect(clock.epoch()).toBe(2);
      expectFallbacks();

      mockModule.getClockAnchor?.mockImplementation(nativeNow);
      appStateListener()("active");
      expect(clock.epoch()).toBe(3);
      expect(clock.now()).toBe(wall + NATIVE_MINUS_WALL);
    });
  });
});
