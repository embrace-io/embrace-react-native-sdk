package io.embrace.rnembracecore;

import android.util.Log;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.WritableMap;

import java.util.HashMap;
import java.util.Map;

import io.embrace.android.embracesdk.Embrace;
import io.embrace.android.embracesdk.PropertyScope;
import io.embrace.android.embracesdk.Severity;
import io.embrace.android.embracesdk.internal.EmbraceInternalApi;
import io.embrace.android.embracesdk.internal.ReactNativeInternalInterface;
import io.embrace.android.embracesdk.network.EmbraceNetworkRequest;
import io.embrace.android.embracesdk.network.http.HttpMethod;

public class EmbraceManagerModuleImpl {
    public static final String NAME = "EmbraceManager";

    private static final String REACT_NATIVE_VERSION_KEY = "reactNativeVersion";
    private static final String SDK_VERSION_KEY = "sdkVersion";
    private static final String JAVASCRIPT_PATCH_NUMBER_KEY = "javaScriptPatchNumber";
    private static final String NATIVE_NOW_MS_KEY = "nativeNowMs";

    private final ReactApplicationContext context;

    public EmbraceManagerModuleImpl(ReactApplicationContext reactContext) {
        this.context = reactContext;
    }

    public boolean initializeReactNativeSDK(ReadableMap config) {
        if (!Embrace.INSTANCE.isStarted()) {
            return false;
        }

        try {
            ReactNativeInternalInterface rn = getReactNativeInternalInterface();

            if (config.hasKey(REACT_NATIVE_VERSION_KEY)) {
                rn.setReactNativeVersionNumber(config.getString(REACT_NATIVE_VERSION_KEY));
            }

            if (config.hasKey(SDK_VERSION_KEY)) {
                rn.setReactNativeSdkVersion(config.getString(SDK_VERSION_KEY));
            }

            if (config.hasKey(JAVASCRIPT_PATCH_NUMBER_KEY)) {
                rn.setJavaScriptPatchNumber(config.getString(JAVASCRIPT_PATCH_NUMBER_KEY));
            }
        } catch(Exception e) {
            Log.e("Embrace", "Error setting React Native metadata", e);
        }
        return true;
    }

    /**
     * Reads the clock the SDK stamps all of its telemetry with, so JS can anchor its own clock to it. That clock is
     * sampled once per process and ignores later wall-clock changes, so it can differ from System.currentTimeMillis().
     * It is safe to call before the SDK has started.
     */
    public WritableMap getClockAnchor() {
        WritableMap anchor = createMap();
        anchor.putDouble(NATIVE_NOW_MS_KEY, (double) Embrace.INSTANCE.getSdkCurrentTimeMs());
        return anchor;
    }

    // Overridden in tests: WritableNativeMap needs the React Native native libraries, which JVM tests do not load
    public WritableMap createMap() {
        return Arguments.createMap();
    }

    public ReactNativeInternalInterface getReactNativeInternalInterface() {
        return EmbraceInternalApi.INSTANCE.getReactNativeInternalInterface();
    }

    public void setUserIdentifier(String userIdentifier, Promise promise) {
        try {
            Embrace.INSTANCE.setUserIdentifier(userIdentifier);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("SET_USER_IDENTIFIER_ERROR", "Error setting user identifier", e);
        }
    }

    public void clearUserIdentifier(Promise promise) {
        try {
            Embrace.INSTANCE.clearUserIdentifier();
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("CLEAR_USER_IDENTIFIER_ERROR", "Error clearing user identifier", e);
        }
    }

    public void addBreadcrumb(String message, Promise promise) {
        try {
            Embrace.INSTANCE.addBreadcrumb(message);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("ADD_BREADCRUMB_ERROR", "Error adding breadcrumb", e);
        }
    }

    public void addUserPersona(String persona, Promise promise) {
        try {
            Embrace.INSTANCE.addUserPersona(persona);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("ADD_USER_PERSONA_ERROR", "Error adding user persona", e);
        }
    }

    public void clearUserPersona(String persona, Promise promise) {
        try {
            Embrace.INSTANCE.clearUserPersona(persona);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("CLEAR_USER_PERSONA_ERROR", "Error clearing user persona", e);
        }
    }

    public void clearAllUserPersonas(Promise promise) {
        try {
            Embrace.INSTANCE.clearAllUserPersonas();
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("CLEAR_ALL_USER_PERSONAS_ERROR", "Error clearing all user personas", e);
        }
    }

    public void logMessageWithSeverityAndProperties(String message, String severity, ReadableMap properties,
                                                    String stacktrace, boolean includeStacktrace, Promise promise) {
        try {
            final Map<String, Object> propValue = properties == null ? new HashMap<>() : properties.toHashMap();
            final Severity severityValue = getSeverityByString(severity);

            if (includeStacktrace && stacktrace != null && !stacktrace.isEmpty()) {
                // we don't want to send info stacktraces to sdk for 'info' logs,
                // this is already prevented in the js layer as well
                if (!severity.equals("info")) {
                    propValue.put("emb.stacktrace.rn", stacktrace);
                }
            }

            Embrace.INSTANCE.logMessage(message, severityValue, propValue);
            promise.resolve(true);
        } catch (Exception e) {
            Log.e("Embrace", "Error logging message", e);
            promise.reject("LOG_MESSAGE_ERROR", "Error logging message", e);
        }
    }

    private Severity getSeverityByString(String severity) {
        switch (severity) {
            case "info":
                return Severity.INFO;
            case "warning":
                return Severity.WARNING;
            default:
                return Severity.ERROR;
        }
    }

    public void logHandledError(String message, String javascriptStackTrace, ReadableMap properties, Promise promise) {
        try {
            final Map<String, Object> props = properties != null ? properties.toHashMap() : new HashMap<>();

            props.put("emb.exception_handling", "handled");

            if (javascriptStackTrace != null && !javascriptStackTrace.isEmpty()) {
                props.put("emb.stacktrace.rn", javascriptStackTrace);
            }

            Embrace.INSTANCE.logMessage(message, Severity.ERROR, props);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("LOG_HANDLED_ERROR_ERROR", "Error logging handled error", e);
        }
    }

    public void logUnhandledJSException(String name, String message, String type, String stacktrace, Promise promise) {
        try {
            getReactNativeInternalInterface().logUnhandledJsException(name, message, type, stacktrace);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("LOG_UNHANDLED_JS_EXCEPTION_ERROR", "Error logging unhandled JS exception", e);
        }
    }

    public void setJavaScriptPatchNumber(String number, Promise promise) {
        try {
            getReactNativeInternalInterface().setJavaScriptPatchNumber(number);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("SET_JS_PATCH_ERROR", "Error setting JavaScript patch number", e);
        }
    }

    public void setJavaScriptBundlePath(String path, Promise promise) {
        try {
            getReactNativeInternalInterface().setJavaScriptBundleUrl(this.context.getApplicationContext(), path);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("SET_JS_BUNDLE_PATH_ERROR", "Error setting JavaScript bundle path", e);
        }
    }

    public void addUserSessionProperty(String key, String value, String scope, Promise promise) {
        PropertyScope propertyScope = toPropertyScope(scope);
        if (propertyScope == null) {
            promise.reject("ADD_USER_SESSION_PROPERTY_ERROR", "Invalid property scope: " + scope);
            return;
        }
        try {
            Boolean success = Embrace.INSTANCE.addUserSessionProperty(key, value, propertyScope);
            promise.resolve(success);
        } catch(Exception e) {
            promise.reject("ADD_USER_SESSION_PROPERTY_ERROR", "Error adding user session property", e);
        }
    }

    private static PropertyScope toPropertyScope(String scope) {
        if (scope == null) {
            return null;
        }
        switch (scope) {
            case "userSession":
                return PropertyScope.USER_SESSION;
            case "process":
                return PropertyScope.PROCESS;
            case "permanent":
                return PropertyScope.PERMANENT;
            default:
                return null;
        }
    }

    public void removeUserSessionProperty(String key, Promise promise) {
        try {
            Embrace.INSTANCE.removeUserSessionProperty(key);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("REMOVE_USER_SESSION_PROPERTY_ERROR", "Error removing user session property", e);
        }
    }

    public void endUserSession(Promise promise) {
        try {
            Embrace.INSTANCE.endUserSession();
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("END_USER_SESSION_ERROR", "Error ending user session", e);
        }
    }

    public void getDeviceId(Promise promise) {
        try {
            promise.resolve(Embrace.INSTANCE.getDeviceId());
        } catch(Exception e) {
            promise.reject("GET_DEVICE_ID_ERROR", "Error getting device ID", e);
        }
    }

    public void getLastRunEndState(Promise promise) {
        try {
            promise.resolve(Embrace.INSTANCE.getLastRunEndState().name());
        } catch(Exception e) {
            Log.e("Embrace", "Error getting the last run end state", e);
            promise.reject("GET_LAST_RUN_END_STATE_ERROR", "Error getting last run end state", e);
        }
    }

    public void getCurrentUserSessionId(Promise promise) {
        try {
            promise.resolve(Embrace.INSTANCE.getCurrentUserSessionId());
        } catch(Exception e) {
            promise.reject("GET_CURRENT_USER_SESSION_ID_ERROR", "Error getting current user session ID", e);
        }
    }

    public void logNetworkRequest(String url,
                                  String httpMethod,
                                  double startInMillis,
                                  double endInMillis,
                                  double bytesSent,
                                  double bytesReceived,
                                  double statusCode,
                                  Promise promise) {
        long startTime = (long) startInMillis;
        long endTime = (long) endInMillis;

        HttpMethod parsedMethod = parseMethodFromString(httpMethod);
        if (parsedMethod == null) {
            promise.reject("LOG_NETWORK_REQUEST_ERROR", "Unexpected http method: " + httpMethod);
            return;
        }

        try {
            Embrace.INSTANCE.recordNetworkRequest(EmbraceNetworkRequest.fromCompletedRequest(
                    url,
                    parsedMethod,
                    startTime,
                    endTime,
                    (int) bytesSent,
                    (int) bytesReceived,
                    (int) statusCode,
                    null,
                    isNetworkSpanForwardingEnabled() ? generateW3cTraceparent() : null,
                    null
            ));

            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("LOG_NETWORK_REQUEST_ERROR", "Error logging network request", e);
        }
    }

    public void logNetworkClientError(String url,
                                      String httpMethod,
                                      double startInMillis,
                                      double endInMillis,
                                      String errorType,
                                      String errorMessage, Promise promise) {
        long startTime = (long) startInMillis;
        long endTime = (long) endInMillis;

        HttpMethod parsedMethod = parseMethodFromString(httpMethod);
        if (parsedMethod == null) {
            promise.reject("LOG_NETWORK_CLIENT_ERROR_ERROR", "Unexpected http method: " + httpMethod);
            return;
        }

        try {
            Embrace.INSTANCE.recordNetworkRequest(EmbraceNetworkRequest.fromIncompleteRequest(
                    url,
                    parsedMethod,
                    startTime,
                    endTime,
                    errorType,
                    errorMessage,
                    null,
                    isNetworkSpanForwardingEnabled() ? generateW3cTraceparent() : null,
                    null
            ));
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("LOG_NETWORK_CLIENT_ERROR_ERROR", "Error logging network client error", e);
        }

    }

    public boolean isNetworkSpanForwardingEnabled() {
        return getReactNativeInternalInterface().isNetworkSpanForwardingEnabled();
    }

    public String generateW3cTraceparent() {
        return Embrace.INSTANCE.generateW3cTraceparent();
    }

    private HttpMethod parseMethodFromString(String httpMethod) {
        try {
            return HttpMethod.fromString(httpMethod);
        } catch(Exception e) {
            return null;
        }
    }
}
