import {HrTime, TimeInput} from "@opentelemetry/api";

import {isAttributes, normalizeTime} from "../tracerProvider/util";

describe("normalizeTime", () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it.each([
    {timeInput: undefined, expected: 0},
    {timeInput: 0, expected: 0},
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
  ])("rejects %p with a warning", (timeInput: unknown) => {
    expect(normalizeTime(timeInput as TimeInput)).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      `[Embrace] received invalid time input '${String(timeInput)}', using the current time instead`,
    );
  });

  it("rejects a value that cannot be converted to a string with a warning", () => {
    expect(normalizeTime(Object.create(null) as TimeInput)).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      "[Embrace] received invalid time input 'object', using the current time instead",
    );
  });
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
