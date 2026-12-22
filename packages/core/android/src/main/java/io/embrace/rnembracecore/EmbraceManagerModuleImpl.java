package io.embrace.rnembracecore;

import android.util.Log;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReadableMap;

import androidx.annotation.Nullable;

import java.util.HashMap;
import java.util.Map;

import io.embrace.android.embracesdk.Embrace;
import io.embrace.android.embracesdk.PropertyScope;
import io.embrace.android.embracesdk.Severity;
import io.embrace.android.embracesdk.internal.EmbraceInternalApi;
import io.embrace.android.embracesdk.internal.EmbraceInternalInterface;
import io.embrace.android.embracesdk.logs.LogDsl;
import io.embrace.android.embracesdk.network.EmbraceNetworkRequest;
import io.embrace.android.embracesdk.network.http.HttpMethod;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;

public class EmbraceManagerModuleImpl {
    public static final String NAME = "EmbraceManager";

    private static final String REACT_NATIVE_VERSION_KEY = "reactNativeVersion";
    private static final String SDK_VERSION_KEY = "sdkVersion";
    private static final String JAVASCRIPT_PATCH_NUMBER_KEY = "javaScriptPatchNumber";
    private static final String JAVASCRIPT_PATCH_NUMBER_RESOURCE = "javascript_patch_number";
    private static final String USER_PERSONAS_UNSUPPORTED = "User personas are not supported by the Embrace Android SDK";

    // Both clocks read whole milliseconds, so with no clock change between them their difference still reads -1, 0
    // or +1 ms. An offset below 2 ms is that rounding noise, not a clock change
    private static final long MIN_CLOCK_OFFSET_MS = 2L;

    private final ReactApplicationContext context;

    public EmbraceManagerModuleImpl(ReactApplicationContext reactContext) {
        this.context = reactContext;
    }

    public boolean initializeReactNativeSDK(ReadableMap config) {
        if (!Embrace.INSTANCE.isStarted()) {
            return false;
        }

        try {
            EmbraceInternalInterface rn = getInternalInterface();

            if (config.hasKey(REACT_NATIVE_VERSION_KEY)) {
                rn.setHostedPlatformVersion(config.getString(REACT_NATIVE_VERSION_KEY));
            }

            if (config.hasKey(SDK_VERSION_KEY)) {
                rn.setHostedSdkVersion(config.getString(SDK_VERSION_KEY));
            }

            if (config.hasKey(JAVASCRIPT_PATCH_NUMBER_KEY) && !config.isNull(JAVASCRIPT_PATCH_NUMBER_KEY)) {
                rn.addEnvelopeResource(JAVASCRIPT_PATCH_NUMBER_RESOURCE, config.getString(JAVASCRIPT_PATCH_NUMBER_KEY));
            }
        } catch(Exception e) {
            Log.e("Embrace", "Error setting React Native metadata", e);
        }
        return true;
    }

    public EmbraceInternalInterface getInternalInterface() {
        return EmbraceInternalApi.INSTANCE.getInternalInterface();
    }

    /**
     * The Android SDK's clock, which anchors to the wall clock once per process and ignores later changes
     */
    public long getSdkClockMs() {
        return Embrace.INSTANCE.getSdkCurrentTimeMs();
    }

    public long getWallClockMs() {
        return System.currentTimeMillis();
    }

    /**
     * Shifts a JS wall-clock time onto the SDK's clock, which is the clock the internal interface's
     * startScreen expects. Both clocks advance together, so the offset read on arrival still applies
     * after bridge delay unless the wall clock stepped in between
     */
    @Nullable
    private Long toSdkClock(@Nullable Double wallClockMs) {
        if (wallClockMs == null) {
            return null;
        }
        if (wallClockMs.isNaN() || wallClockMs.isInfinite() || wallClockMs <= 0) {
            Log.w("Embrace", "Invalid navigation start " + wallClockMs + ", reporting the screen without one");
            return null;
        }
        long timeMs = wallClockMs.longValue();
        long offset = getSdkClockMs() - getWallClockMs();
        return Math.abs(offset) >= MIN_CLOCK_OFFSET_MS ? timeMs + offset : timeMs;
    }

    /**
     * Reports a JS screen to the Android SDK. A null navigation start means the screen was returned to
     */
    public void startScreen(String name, @Nullable Double navigationStartMs, Promise promise) {
        try {
            getInternalInterface().startScreen(name, toSdkClock(navigationStartMs));
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("START_SCREEN_ERROR", "Error starting screen", e);
        }
    }

    public void stopScreen(Promise promise) {
        try {
            getInternalInterface().stopScreen();
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("STOP_SCREEN_ERROR", "Error stopping screen", e);
        }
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
            Embrace.INSTANCE.setUserIdentifier(null);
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
        promise.reject("ADD_USER_PERSONA_ERROR", USER_PERSONAS_UNSUPPORTED);
    }

    public void clearUserPersona(String persona, Promise promise) {
        promise.reject("CLEAR_USER_PERSONA_ERROR", USER_PERSONAS_UNSUPPORTED);
    }

    public void clearAllUserPersonas(Promise promise) {
        promise.reject("CLEAR_ALL_USER_PERSONAS_ERROR", USER_PERSONAS_UNSUPPORTED);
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

            Embrace.INSTANCE.logMessage(message, severityValue, propValue, (Function1<LogDsl, Unit>) null);
            promise.resolve(true);
        } catch (Exception e) {
            Log.e("Embrace", "Error logging message", e);
            promise.reject("LOG_MESSAGE_ERROR", "Error logging message", e);
        }
    }

    private Severity getSeverityByString(String severity) {
        switch (severity) {
            case "info":
                return Severity.Info;
            case "warning":
                return Severity.Warning;
            default:
                return Severity.Error;
        }
    }

    public void logHandledError(String message, String javascriptStackTrace, ReadableMap properties, Promise promise) {
        try {
            final Map<String, Object> props = properties != null ? properties.toHashMap() : new HashMap<>();

            props.put("emb.exception_handling", "handled");

            if (javascriptStackTrace != null && !javascriptStackTrace.isEmpty()) {
                props.put("emb.stacktrace.rn", javascriptStackTrace);
            }

            Embrace.INSTANCE.logMessage(message, Severity.Error, props, (Function1<LogDsl, Unit>) null);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("LOG_HANDLED_ERROR_ERROR", "Error logging handled error", e);
        }
    }

    public void logUnhandledJSException(String name, String message, String type, String stacktrace, Promise promise) {
        try {
            getInternalInterface().logUnhandledJsException(name, message, type, stacktrace);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("LOG_UNHANDLED_JS_EXCEPTION_ERROR", "Error logging unhandled JS exception", e);
        }
    }

    public void setJavaScriptPatchNumber(String number, Promise promise) {
        try {
            getInternalInterface().addEnvelopeResource(JAVASCRIPT_PATCH_NUMBER_RESOURCE, number);
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("SET_JS_PATCH_ERROR", "Error setting JavaScript patch number", e);
        }
    }

    public void setJavaScriptBundlePath(String path, Promise promise) {
        try {
            getInternalInterface().setJavaScriptBundleUrl(path);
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
                return PropertyScope.UserSession;
            case "process":
                return PropertyScope.Process;
            case "permanent":
                return PropertyScope.Permanent;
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
            switch (Embrace.INSTANCE.getLastRunEndState()) {
                case Crash:
                    promise.resolve("CRASH");
                    break;
                case CleanExit:
                    promise.resolve("CLEAN_EXIT");
                    break;
                default:
                    promise.resolve("INVALID");
            }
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
                    null,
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
                    null,
                    null
            ));
            promise.resolve(true);
        } catch(Exception e) {
            promise.reject("LOG_NETWORK_CLIENT_ERROR_ERROR", "Error logging network client error", e);
        }

    }

    private HttpMethod parseMethodFromString(String httpMethod) {
        try {
            return HttpMethod.fromString(httpMethod);
        } catch(Exception e) {
            return null;
        }
    }
}
