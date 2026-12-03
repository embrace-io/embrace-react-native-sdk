import {
  addUserSessionProperty,
  endUserSession,
  getCurrentUserSessionId,
  getDeviceId,
  getLastRunEndState,
  PropertyScope,
  removeUserSessionProperty,
} from "../api/session";

const mockAddUserSessionProperty = jest
  .fn()
  .mockReturnValue(Promise.resolve(true));
const mockRemoveUserSessionProperty = jest
  .fn()
  .mockReturnValue(Promise.resolve(true));
const mockEndUserSession = jest.fn().mockReturnValue(Promise.resolve(true));
const mockGetLastRunEndState = jest
  .fn()
  .mockReturnValue(Promise.resolve("CLEAN_EXIT"));
const mockGetDeviceId = jest.fn().mockReturnValue(Promise.resolve("device-id"));
const mockGetCurrentUserSessionId = jest
  .fn()
  .mockReturnValue(Promise.resolve("user-session-id"));

jest.mock("../EmbraceManagerModule", () => ({
  EmbraceManagerModule: {
    addUserSessionProperty: (key: string, value: string, scope: string) =>
      mockAddUserSessionProperty(key, value, scope),
    removeUserSessionProperty: (key: string) =>
      mockRemoveUserSessionProperty(key),
    endUserSession: () => mockEndUserSession(),
    getLastRunEndState: () => mockGetLastRunEndState(),
    getDeviceId: () => mockGetDeviceId(),
    getCurrentUserSessionId: () => mockGetCurrentUserSessionId(),
  },
}));

describe("User Session Properties Tests", () => {
  beforeEach(() => {
    mockAddUserSessionProperty.mockClear();
  });

  test("addUserSessionProperty defaults to the userSession scope", async () => {
    await addUserSessionProperty("foo", "bar");
    expect(mockAddUserSessionProperty).toHaveBeenCalledWith(
      "foo",
      "bar",
      "userSession",
    );
  });

  test.each(["userSession", "process", "permanent"] as PropertyScope[])(
    "addUserSessionProperty passes the %s scope",
    async scope => {
      const result = await addUserSessionProperty("foo", "bar", scope);
      expect(result).toBe(true);
      expect(mockAddUserSessionProperty).toHaveBeenCalledWith(
        "foo",
        "bar",
        scope,
      );
    },
  );

  test("addUserSessionProperty rejects an invalid scope", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const result = await addUserSessionProperty(
      "foo",
      "bar",
      true as unknown as PropertyScope,
    );
    expect(result).toBe(false);
    expect(mockAddUserSessionProperty).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  test("removeUserSessionProperty", async () => {
    await removeUserSessionProperty("foo");
    expect(mockRemoveUserSessionProperty).toHaveBeenCalledWith("foo");
  });

  test("endUserSession", async () => {
    await endUserSession();
    expect(mockEndUserSession).toHaveBeenCalled();
  });
});

describe("Test Device Stuffs", () => {
  test("device Id", async () => {
    await getDeviceId();
    expect(mockGetDeviceId).toHaveBeenCalled();
  });

  test("user session Id", async () => {
    const result = await getCurrentUserSessionId();
    expect(result).toBe("user-session-id");
    expect(mockGetCurrentUserSessionId).toHaveBeenCalled();
  });
});

describe("Last Session Info", () => {
  test("last run status", async () => {
    await getLastRunEndState();
    expect(mockGetLastRunEndState).toHaveBeenCalled();
  });
});
