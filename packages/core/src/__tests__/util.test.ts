import {HrTime, TimeInput} from "@opentelemetry/api";

import {isAttributes, normalizeTime} from "../tracerProvider/util";

describe("normalizeTime", () => {
  const NOW = 1765987200000;

  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(Date, "now").mockReturnValue(NOW);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([undefined, 0])(
    "uses the current time when given %p",
    (timeInput?: TimeInput) => {
      expect(normalizeTime(timeInput)).toBe(NOW);
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it.each([
    {timeInput: 1718306365001, expected: 1718306365001},
    {
      timeInput: new Date(Date.UTC(2024, 5, 13, 19, 19, 25, 1)),
      expected: 1718306365001,
    },
    {timeInput: [1718306365, 1000000] as HrTime, expected: 1718306365001},
    {timeInput: 1718306365001.5, expected: 1718306365002},
    {timeInput: [1718306365, 499900] as HrTime, expected: 1718306365000},
    {timeInput: [1718306365, 500000] as HrTime, expected: 1718306365001},
  ])(
    "accepts %p",
    ({timeInput, expected}: {timeInput?: TimeInput; expected: number}) => {
      expect(normalizeTime(timeInput)).toBe(expected);
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it.each([
    NaN,
    Infinity,
    -Infinity,
    -5,
    9_223_372_036_001,
    new Date(NaN),
    new Date(0),
    [0, 0],
    [NaN, 0],
    [1718306365, 1000000, 0],
    ["1718306365", "1000000"],
    "1718306365001",
    BigInt(1718306365001),
  ])(
    "rejects %p with a warning and uses the current time",
    (timeInput: unknown) => {
      expect(normalizeTime(timeInput as TimeInput)).toBe(NOW);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        `[Embrace] received invalid time input '${String(timeInput)}', using the current time instead`,
      );
    },
  );

  it("rejects a value that cannot be converted to a string with a warning", () => {
    expect(normalizeTime(Object.create(null) as TimeInput)).toBe(NOW);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      "[Embrace] received invalid time input 'object', using the current time instead",
    );
  });
});

describe("normalizeTime with performance.now() values", () => {
  // jest.useFakeTimers sets performance.now() to 0 and Date.now() to BOOT_TIME, and advanceTimersByTime advances
  // both by the same amount, so a performance.now() value v converts to BOOT_TIME + v
  const BOOT_TIME = 1718306365001;
  const UPTIME = 60_000;

  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.useFakeTimers({now: BOOT_TIME});
    jest.advanceTimersByTime(UPTIME);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("converts the current reading to the current time", () => {
    expect(normalizeTime(performance.now())).toBe(Date.now());
    expect(warn).not.toHaveBeenCalled();
  });

  it("converts an older reading to the time it was taken", () => {
    const recorded = performance.now();
    const recordedAt = Date.now();
    jest.advanceTimersByTime(10_000);

    expect(normalizeTime(recorded)).toBe(recordedAt);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    {timeInput: 40000.5, expected: BOOT_TIME + 40001},
    {timeInput: 0.3, expected: BOOT_TIME},
    {timeInput: UPTIME + 20, expected: BOOT_TIME + UPTIME + 20},
    {timeInput: 1e11 - 1, expected: BOOT_TIME + 1e11 - 1},
  ])(
    "converts %p to the boot time plus the value, rounded",
    ({timeInput, expected}: {timeInput: number; expected: number}) => {
      expect(normalizeTime(timeInput)).toBe(expected);
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it.each([
    {timeInput: 1e11, expected: 1e11},
    {timeInput: 1718306365001, expected: 1718306365001},
    {timeInput: new Date(5000), expected: 5000},
    {timeInput: [5, 0] as HrTime, expected: 5000},
  ])(
    "reads %p as epoch milliseconds",
    ({timeInput, expected}: {timeInput: TimeInput; expected: number}) => {
      expect(normalizeTime(timeInput)).toBe(expected);
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it.each([
    {name: "missing", value: undefined},
    {name: "without now", value: {}},
  ])(
    "rejects a performance.now() value with a warning when performance is $name",
    ({value}) => {
      jest.replaceProperty(
        globalThis,
        "performance",
        value as unknown as Performance,
      );

      expect(normalizeTime(40000)).toBe(Date.now());
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        "[Embrace] received invalid time input '40000', using the current time instead",
      );
    },
  );
});

describe("isAttributes", () => {
  it.each([
    {input: {attr: "foo"}, expected: true},
    {input: {}, expected: true},
    {input: undefined, expected: false},
    {input: new Date(), expected: false},
    {input: 3333, expected: false},
    {input: [213, 123] as HrTime, expected: false},
  ])("%#", ({input, expected}) => {
    expect(isAttributes(input)).toBe(expected);
  });
});
