/* eslint-disable @typescript-eslint/no-wrapper-object-types */
import type {TurboModule} from "react-native";
import {TurboModuleRegistry} from "react-native";

export interface Spec extends TurboModule {
  initializeReactNativeSDK(config: Object): boolean;
  // Synchronous: returning an object rather than a Promise makes it run inline on the JS thread
  getClockAnchor(): {nativeNowMs: number};
  setJavaScriptBundlePath(path: string): Promise<boolean>;
  setJavaScriptPatchNumber(patch: string): Promise<boolean>;

  getDeviceId(): Promise<string>;
  getCurrentUserSessionId(): Promise<string>;
  getLastRunEndState(): Promise<string>;
  endUserSession(): Promise<boolean>;
  addUserSessionProperty(
    key: string,
    value: string,
    scope: string,
  ): Promise<boolean>;
  removeUserSessionProperty(key: string): Promise<boolean>;

  setUserIdentifier(userIdentifier: string): Promise<boolean>;
  clearUserIdentifier(): Promise<boolean>;
  addUserPersona(persona: string): Promise<boolean>;
  clearUserPersona(persona: string): Promise<boolean>;
  clearAllUserPersonas(): Promise<boolean>;

  addBreadcrumb(event: string): Promise<boolean>;
  logMessageWithSeverityAndProperties(
    message: string,
    severity: string,
    properties: Object,
    stacktrace: string,
    includeStacktrace: boolean,
  ): Promise<boolean>;
  logHandledError(
    message: string,
    stacktrace: string,
    properties: Object,
  ): Promise<boolean>;
  logUnhandledJSException(
    name: string,
    message: string,
    type: string,
    stacktrace: string,
  ): Promise<boolean>;
  logNetworkRequest(
    url: string,
    httpMethod: string,
    startInMillis: number,
    endInMillis: number,
    bytesSent: number,
    bytesReceived: number,
    statusCode: number,
  ): Promise<boolean>;
  logNetworkClientError(
    url: string,
    httpMethod: string,
    startInMillis: number,
    endInMillis: number,
    errorType: string,
    errorMessage: string,
  ): Promise<boolean>;
}

export default TurboModuleRegistry.getEnforcing<Spec>("EmbraceManager");
