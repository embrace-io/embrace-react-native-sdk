package io.embrace.rnembracecore;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReadableMap;

import androidx.annotation.Nullable;

public class EmbraceManagerModule extends NativeEmbraceManagerSpec {
    private final EmbraceManagerModuleImpl impl;

    public EmbraceManagerModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.impl = new EmbraceManagerModuleImpl(reactContext);
    }

    @Override
    public boolean initializeReactNativeSDK(ReadableMap config) {
        return impl.initializeReactNativeSDK(config);
    }

    @Override
    public void setJavaScriptBundlePath(String path, Promise promise) {
        impl.setJavaScriptBundlePath(path, promise);
    }

    @Override
    public void setJavaScriptPatchNumber(String patch, Promise promise) {
        impl.setJavaScriptPatchNumber(patch, promise);
    }

    @Override
    public void getDeviceId(Promise promise) {
        impl.getDeviceId(promise);
    }

    @Override
    public void getCurrentUserSessionId(Promise promise) {
        impl.getCurrentUserSessionId(promise);
    }

    @Override
    public void getLastRunEndState(Promise promise) {
        impl.getLastRunEndState(promise);
    }

    @Override
    public void endUserSession(Promise promise) {
        impl.endUserSession(promise);
    }

    @Override
    public void addUserSessionProperty(String key, String value, String scope, Promise promise) {
        impl.addUserSessionProperty(key, value, scope, promise);
    }

    @Override
    public void removeUserSessionProperty(String key, Promise promise) {
        impl.removeUserSessionProperty(key, promise);
    }

    @Override
    public void setUserIdentifier(String userIdentifier, Promise promise) {
        impl.setUserIdentifier(userIdentifier, promise);
    }

    @Override
    public void clearUserIdentifier(Promise promise) {
        impl.clearUserIdentifier(promise);
    }

    @Override
    public void addUserPersona(String persona, Promise promise) {
        impl.addUserPersona(persona, promise);
    }

    @Override
    public void clearUserPersona(String persona, Promise promise) {
        impl.clearUserPersona(persona, promise);
    }

    @Override
    public void clearAllUserPersonas(Promise promise) {
        impl.clearAllUserPersonas(promise);
    }

    @Override
    public void startScreen(String name, @Nullable Double navigationStartMs, Promise promise) {
        impl.startScreen(name, navigationStartMs, promise);
    }

    @Override
    public void stopScreen(Promise promise) {
        impl.stopScreen(promise);
    }

    @Override
    public void addBreadcrumb(String event, Promise promise) {
        impl.addBreadcrumb(event, promise);
    }

    @Override
    public void logMessageWithSeverityAndProperties(String message, String severity, ReadableMap properties,
                                                    String stacktrace, boolean includeStacktrace, Promise promise) {
        impl.logMessageWithSeverityAndProperties(message, severity, properties, stacktrace, includeStacktrace, promise);
    }

    @Override
    public void logHandledError(String message, String stacktrace, ReadableMap properties, Promise promise) {
        impl.logHandledError(message, stacktrace, properties, promise);
    }

    @Override
    public void logUnhandledJSException(String name, String message, String type, String stacktrace, Promise promise) {
        impl.logUnhandledJSException(name, message, type, stacktrace, promise);
    }

    @Override
    public void logNetworkRequest(String url,
                                  String httpMethod,
                                  double startInMillis,
                                  double endInMillis,
                                  double bytesSent,
                                  double bytesReceived,
                                  double statusCode,
                                  Promise promise) {
        impl.logNetworkRequest(url, httpMethod, startInMillis, endInMillis, bytesSent, bytesReceived, statusCode, promise);
    }

    @Override
    public void logNetworkClientError(String url,
                                      String httpMethod,
                                      double startInMillis,
                                      double endInMillis,
                                      String errorType,
                                      String errorMessage,
                                      Promise promise) {
        impl.logNetworkClientError(url, httpMethod, startInMillis, endInMillis, errorType, errorMessage, promise);
    }
}
