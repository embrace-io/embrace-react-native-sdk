/**
 * Tests that all public API methods swallow native promise rejections
 * and never throw when awaited.
 */

const NATIVE_ERROR = new Error("Native module error");

jest.mock("../EmbraceManagerModule", () => ({
  EmbraceManagerModule: {
    addBreadcrumb: jest.fn().mockRejectedValue(NATIVE_ERROR),
    addUserPersona: jest.fn().mockRejectedValue(NATIVE_ERROR),
    clearUserPersona: jest.fn().mockRejectedValue(NATIVE_ERROR),
    clearAllUserPersonas: jest.fn().mockRejectedValue(NATIVE_ERROR),
    setUserIdentifier: jest.fn().mockRejectedValue(NATIVE_ERROR),
    clearUserIdentifier: jest.fn().mockRejectedValue(NATIVE_ERROR),
    logMessageWithSeverityAndProperties: jest
      .fn()
      .mockRejectedValue(NATIVE_ERROR),
    logHandledError: jest.fn().mockRejectedValue(NATIVE_ERROR),
    addUserSessionProperty: jest.fn().mockRejectedValue(NATIVE_ERROR),
    removeUserSessionProperty: jest.fn().mockRejectedValue(NATIVE_ERROR),
    endUserSession: jest.fn().mockRejectedValue(NATIVE_ERROR),
    getCurrentUserSessionId: jest.fn().mockRejectedValue(NATIVE_ERROR),
    getLastRunEndState: jest.fn().mockRejectedValue(NATIVE_ERROR),
    getDeviceId: jest.fn().mockRejectedValue(NATIVE_ERROR),
    logNetworkRequest: jest.fn().mockRejectedValue(NATIVE_ERROR),
    logNetworkClientError: jest.fn().mockRejectedValue(NATIVE_ERROR),
    setJavaScriptPatchNumber: jest.fn().mockRejectedValue(NATIVE_ERROR),
    setJavaScriptBundlePath: jest.fn().mockRejectedValue(NATIVE_ERROR),
  },
}));

jest.mock("../utils/log", () => ({
  ...jest.requireActual("../utils/log"),
  generateStackTrace: () => "mock stack trace",
}));

import {
  addUserPersona,
  clearUserPersona,
  clearAllUserPersonas,
  setUserIdentifier,
  clearUserIdentifier,
} from "../api/user";
import {
  addUserSessionProperty,
  removeUserSessionProperty,
  endUserSession,
  getCurrentUserSessionId,
  getLastRunEndState,
  getDeviceId,
} from "../api/session";
import {recordNetworkRequest, logNetworkClientError} from "../api/network";
import {
  logMessage,
  logInfo,
  logWarning,
  logError,
  logHandledError,
} from "../api/log";
import {logIfComponentError, ComponentError} from "../api/component";
import {setJavaScriptPatch, setJavaScriptBundlePath} from "../api/bundle";
import {addBreadcrumb} from "../api/breadcrumb";

describe("Promise rejection safety", () => {
  describe("breadcrumb", () => {
    it("addBreadcrumb does not throw on rejection", async () => {
      const result = await addBreadcrumb("test");
      expect(result).toBe(false);
    });
  });

  describe("user", () => {
    it("addUserPersona does not throw on rejection", async () => {
      const result = await addUserPersona("persona");
      expect(result).toBe(false);
    });

    it("clearUserPersona does not throw on rejection", async () => {
      const result = await clearUserPersona("persona");
      expect(result).toBe(false);
    });

    it("clearAllUserPersonas does not throw on rejection", async () => {
      const result = await clearAllUserPersonas();
      expect(result).toBe(false);
    });

    it("setUserIdentifier does not throw on rejection", async () => {
      const result = await setUserIdentifier("user123");
      expect(result).toBe(false);
    });

    it("clearUserIdentifier does not throw on rejection", async () => {
      const result = await clearUserIdentifier();
      expect(result).toBe(false);
    });
  });

  describe("log", () => {
    it("logMessage does not throw on rejection", async () => {
      const result = await logMessage("test");
      expect(result).toBe(false);
    });

    it("logInfo does not throw on rejection", async () => {
      const result = await logInfo("test");
      expect(result).toBe(false);
    });

    it("logWarning does not throw on rejection", async () => {
      const result = await logWarning("test");
      expect(result).toBe(false);
    });

    it("logError does not throw on rejection", async () => {
      const result = await logError("test");
      expect(result).toBe(false);
    });

    it("logHandledError does not throw on rejection", async () => {
      const result = await logHandledError(new Error("test"));
      expect(result).toBe(false);
    });
  });

  describe("session", () => {
    it("addUserSessionProperty does not throw on rejection", async () => {
      const result = await addUserSessionProperty(
        "key",
        "value",
        "userSession",
      );
      expect(result).toBe(false);
    });

    it("removeUserSessionProperty does not throw on rejection", async () => {
      const result = await removeUserSessionProperty("key");
      expect(result).toBe(false);
    });

    it("endUserSession does not throw on rejection", async () => {
      const result = await endUserSession();
      expect(result).toBe(false);
    });

    it("getCurrentUserSessionId does not throw on rejection", async () => {
      const result = await getCurrentUserSessionId();
      expect(result).toBe("");
    });

    it("getLastRunEndState does not throw on rejection", async () => {
      const result = await getLastRunEndState();
      expect(result).toBe("INVALID");
    });

    it("getDeviceId does not throw on rejection", async () => {
      const result = await getDeviceId();
      expect(result).toBe("");
    });
  });

  describe("network", () => {
    it("recordNetworkRequest does not throw on rejection", async () => {
      const result = await recordNetworkRequest(
        "https://example.com",
        "GET",
        1000,
        2000,
      );
      expect(result).toBe(false);
    });

    it("logNetworkClientError does not throw on rejection", async () => {
      const result = await logNetworkClientError(
        "https://example.com",
        "GET",
        1000,
        2000,
        "Timeout",
        "timed out",
      );
      expect(result).toBe(false);
    });
  });

  describe("bundle", () => {
    it("setJavaScriptPatch does not throw on rejection", async () => {
      const result = await setJavaScriptPatch("v1");
      expect(result).toBe(false);
    });

    it("setJavaScriptBundlePath does not throw on rejection", async () => {
      const result = await setJavaScriptBundlePath("/path/to/bundle");
      expect(result).toBe(false);
    });
  });

  describe("component", () => {
    it("logIfComponentError does not throw on rejection", async () => {
      const error = new Error("render error") as ComponentError;
      error.componentStack = "in App\nin View";
      const result = await logIfComponentError(error);
      expect(result).toBe(false);
    });
  });
});
