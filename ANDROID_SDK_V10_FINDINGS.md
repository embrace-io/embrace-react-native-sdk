# Android SDK 10 and the React Native SDK: findings

Written 2026-12-16. Working notes for the snapshot branch; remove before merging.

## Where this comes from

- **Upgrade guide:** the work-in-progress Android 10 guide, [embrace-io/embrace-docs#1208](https://github.com/embrace-io/embrace-docs/pull/1208).
- **Android source:** `embrace-android-sdk` `main`, which contains the 10.0 integration merge (#5078). Nothing is published as 10.0.0 yet; `main` still reports `9.6.0-SNAPSHOT`.
- **Build under test:** a local `./gradlew publishToMavenLocal` of that checkout (commit `3f1bb6af6`), consumed as `9.6.0-SNAPSHOT`.
- **Branch:** `ahmed.ahmed/android-sdk-10-snapshot`, off `main`.
- **Baseline:** the React Native SDK was on Android SDK 9.5.0.

## Summary

- The React Native SDK builds and runs against Android 10. The Android unit suite is green and the integration suite passes 24 of 26 specs on every React Native version tested.
- The two failing specs are real Android 10 behaviour changes (a new span in the startup payload, and personas being removed). They need a decision, not a fix.
- The tracer provider now uses the OpenTelemetry Kotlin API. The old parent-span bug is gone.
- Android 10's toolchain minimums (Gradle 8.11.1, AGP 8.9.1, Kotlin 2.2.0) are met out of the box only by React Native 0.80 and later.
- React Native 0.75 to 0.79 work if the app installs `@react-native/gradle-plugin@0.80.3`, raises its Gradle wrapper, and adds one line to `android/app/build.gradle`.
- Kotlin 2.1.20 can consume the SDK even though the guide says 2.2.0. Kotlin 2.0.21 cannot.

## What breaks in the bridge

All in `packages/core/android/src/main/java/io/embrace/rnembracecore/EmbraceManagerModuleImpl.java` unless noted.

| Android 10 change | Effect on React Native | What the branch does |
| --- | --- | --- |
| `ReactNativeInternalInterface` and `getReactNativeInternalInterface()` removed | Compile error | Uses the single `EmbraceInternalInterface`: `setHostedSdkVersion`, `setHostedPlatformVersion`, `addEnvelopeResource("javascript_patch_number", …)`, `setJavaScriptBundleUrl(url)` |
| `clearUserIdentifier()` removed | Compile error | Calls `setUserIdentifier(null)` |
| `addUserPersona`, `clearUserPersona`, `clearAllUserPersonas` removed, no replacement | Compile error; the JS API still exports all three and iOS still supports them | Stopgap: the three methods reject on Android, so the JS calls resolve `false` |
| `logMessage` gained a fourth parameter | Java three-argument call no longer exists; a bare `null` fourth argument is ambiguous with the `byte[]` overload | Passes `(Function1<LogDsl, Unit>) null` |
| `generateW3cTraceparent()` removed | Compile error | Dropped; manually logged requests no longer carry a traceparent |
| Enum entries renamed (`CRASH` → `Crash`, and so on) | Silent: `getLastRunEndState().name()` would return `Crash` / `CleanExit` / `Invalid`, but JS types and documents `CRASH` / `CLEAN_EXIT` / `INVALID` | Maps explicitly to the existing JS values |
| OpenTelemetry Kotlin is the default; `getJavaOpenTelemetry()` becomes a wrapper | The tracer provider depended on the Java API | `EmbraceTracerProviderModuleImpl.kt` ported to `Embrace.getOpenTelemetry()` |
| Kotlin 2.2 metadata | Core's fallback Kotlin 2.0.21 cannot read it | `RNEmbraceCore_kotlinVersion` raised to 2.2.0 |

Still compiling, deprecated: `EmbraceNetworkRequest.fromCompletedRequest` / `fromIncompleteRequest` and `recordNetworkRequest(EmbraceNetworkRequest)`. The branch keeps them.

Unaffected: the setup script and Expo plugin emit `Embrace.INSTANCE.start(this)` / `Embrace.start(this)`, which are valid in Android 10. Apps that still carry `Embrace.getInstance().start(this)` from an old setup will stop compiling.

## Other changes on the branch

- **Version pin:** `9.6.0-SNAPSHOT` in `yarn.config.cjs`, the three package manifests and `packages/core/android/gradle.properties`.
- **Dependencies:** core declares `io.opentelemetry.kotlin:api:0.11.0` instead of the Java OpenTelemetry API. `embrace-android-otel-java` stays, because our OTLP docs have customers call `addJavaSpanExporter`.
- **Local repository:** `io.embrace` resolves only from `mavenLocal()`, in core's `build.gradle`, the unit test project and the templates. See "The mavenLocal trap" below.
- **Unit tests:** moved to the new interfaces and Kotlin span types; two new tests cover the last-run mapping and the persona rejection.

## Test results

**Unit (`yarn android:test`):** detekt and the Robolectric suite pass. The test project runs React Native 0.85, AGP 8.12.0, Kotlin 2.1.20.

**Integration:** Android 17 emulator, local mock server, release builds. Every run below scored 24 passing, 2 failing.

| App | Toolchain | Notes |
| --- | --- | --- |
| rn88 | Stock: AGP 9.2.1, Kotlin 2.2.0 | |
| rn80 | Stock: AGP 8.9.2, Kotlin 2.1.20 | Gradle 8.14.3 instead of 8.14.1 (download failed) |
| rn80, minified | As above with R8 on | |
| rn75 to rn79 | `@react-native/gradle-plugin@0.80.3`, Gradle 8.13 | Recipe below |

The two failures are the same everywhere:

1. **Startup trace.** Android 10 emits a new `emb-screen` span per session part, and `emb-app-startup-cold` and `emb-network-status` now carry `emb.session_part_id`. The golden needs recapturing once there is a real release.
2. **User identity.** The spec expects `persona1` in the session payload. Android can no longer provide it.

## React Native version floor

### Stock templates

| React Native | Stock AGP | Stock Kotlin | Meets Android 10 minimums |
| --- | --- | --- | --- |
| 0.75 to 0.79 | 8.5.0 to 8.8.2 | 1.9.25 to 2.0.21 | No |
| 0.80 to 0.86 | 8.9.2 to 8.12.0 | 2.1.20 | AGP yes; Kotlin below the documented 2.2.0 but works |
| 0.87, 0.88 | 9.2.1 | 2.2.0 | Yes |

### Raising only Gradle, AGP and Kotlin in the app

Gradle 8.13, AGP 8.9.1, Kotlin 2.2.0, nothing changed under `node_modules`.

| React Native | Result |
| --- | --- |
| 0.75.2 | Fails. React Native's own Gradle plugin does not compile on Gradle 8.13 (`Unresolved reference: serviceOf`) |
| 0.76.5, 0.77.2, 0.78.2 | Fail at configuration: "Found interface `KotlinTopLevelExtension`, but class was expected". React Native's plugin is binary-incompatible with the Kotlin Gradle plugin 2.1 and later. Kotlin 2.1.20 fails the same way; Kotlin 2.0.21 cannot read the SDK |
| 0.79.1 | Fails in the native build: the app's CMake step runs before library codegen. Builds and passes 24/26 once the app's root `build.gradle` makes `:app:preBuild` depend on the libraries' `preBuild` |
| 0.80.3 | Builds stock |

### Using a newer React Native Gradle plugin

This is the approach the old rn71 template used. For React Native 0.75 to 0.79:

1. `npm i -D @react-native/gradle-plugin@0.80.3`. No `settings.gradle` change; the templates already include the plugin from `node_modules/@react-native/gradle-plugin`.
2. Gradle wrapper to at least 8.11.1 (tested on 8.13).
3. Add to `android/app/build.gradle`:

```groovy
tasks.matching { it.name == "generateReactNativeEntryPoint" }.configureEach { enabled = false }
```

- **Why this works:** the 0.80 plugin itself pulls AGP up to 8.9.2 and Kotlin up to 2.1.20, even with older versions written in `build.gradle`. It also carries React Native's own fix for the 0.79 codegen ordering problem.
- **Why step 3 is needed:** the 0.80 plugin generates `ReactNativeApplicationEntryPoint.java`, which imports a class that only exists in React Native 0.80. It fails to compile on 0.75 to 0.79. If the file was already generated, delete it once (a clean build does).
- **Results:** all five versions build and pass 24/26. rn75 is old architecture; rn76 to rn79 are new architecture. Kotlin 2.2.0 on top also builds (rn76, build only).
- **No cleaner plugin version exists:** 0.79.7 has no entry-point file, but it lacks the ordering fix and defaults to AGP 8.8.2 and Kotlin 2.0.21.

## Template changes

All under `integration-tests/templates`.

| Templates | Change |
| --- | --- |
| rn75 to rn79 | `@react-native/gradle-plugin` 0.80.3 as a dev dependency; Gradle wrapper 8.13; the entry-point line in `android/app/build.gradle` |
| rn75 to rn88 | `io.embrace` resolves only from `mavenLocal()` in `android/app/build.gradle`, plus `mavenLocal()` in the app's `buildscript` repositories for the Embrace Gradle plugin |

- **Verified from the templates, no hand edits:** fresh apps for rn75, rn76, rn77, rn78, rn79 and rn81 build.
- **Not built from the template:** rn80 and rn82 to rn87. The block is identical; rn80 and rn88 were built with the same content applied by hand.
- **Not changed:** the Expo templates. `expo52` (React Native 0.76.9) is below the floor and resolves React Native's Gradle plugin relative to the `react-native` package, so the recipe above needs an npm override and has not been tried.
- **Left alone in rn75:** the root `build.gradle` still names AGP 8.6.0 and Kotlin 2.0.21 with comments about the v8 minimums. Both are now overridden upward by the plugin.
- **Temporary:** the `mavenLocal()` blocks exist only for the snapshot. Remove them once 10.0.0 is published.

## The mavenLocal trap

A plain `mavenLocal()` is not enough on React Native 0.86 and earlier. React Native adds the public Sonatype snapshots repository to every project, and a `9.6.0-SNAPSHOT` of the Embrace SDK is published there (build `20261209.050549`). Gradle takes that one instead of the local publish, silently.

The fix is to make the group exclusive to the local repository:

```groovy
repositories {
    exclusiveContent {
        forRepository { mavenLocal() }
        filter { includeGroup "io.embrace" }
    }
}
```

One block per project. Two blocks for the same group in one project exclude each other, and resolution fails with "Could not find io.embrace:…".

## Feedback for the Android team

1. **Hosted SDKs are not covered.** The `embrace-internal-api` reshaping breaks React Native, Unity and Flutter and is not in the guide.
2. **Kotlin minimum.** Kotlin 2.1.20 builds and runs against the SDK. Is 2.2.0 a hard minimum or a tested one? It decides whether React Native 0.80 to 0.86 are "supported".
3. **Java callers.**
   - `Embrace.getInstance()` becomes `Embrace.INSTANCE` in Java, not `Embrace`.
   - `logMessage` breaks by arity, and `null` for the new argument is ambiguous with the `byte[]` overload.
   - The new DSLs need `Unit.INSTANCE` lambdas. Is Java still a supported caller?
4. **Enum renames change `.name` and `valueOf()`.** "The old names still compile" hides a silent break for anything that serialises or compares the names.
5. **Personas and `clearUserIdentifier()` were not deprecated in 9.5.0,** although the guide says 10 removes previously deprecated APIs. "Telemetry should not send PII" is an odd reason for personas, and iOS keeps them. What is the replacement?
6. **OpenTelemetry Java guidance.**
   - Remote config (`otelKotlinSdkConfig.pctEnabled`) overrides the local `enable_otel_kotlin_sdk` flag.
   - Your own tests run `getJavaOpenTelemetry()` in both modes, so what is inconsistent?
   - The key is missing from `embrace-config-schema.json`.
7. **Removed config keys fail the build.** `embrace-config.json` rejects unknown keys, so `enable_native_monitoring` and `capture_request_content_length` must be deleted, not just ignored.
8. **Typed attributes.** Span processors and exporters now receive Boolean, Long, Double and List values instead of strings. OTLP customers will see attribute types change; the guide does not mention it.
9. **OpenTelemetry Kotlin API scope.** `Embrace.getOpenTelemetry()` returns OpenTelemetry Kotlin types, but the published POMs list that API at runtime scope only. Consumers must declare `io.opentelemetry.kotlin:api` themselves.
10. **Noise on the minimum AGP.** Every build on AGP 8.9.x logs thousands of non-fatal D8 warnings ("Unexpected error during rewriting of Kotlin metadata") for the Embrace classes. With R8 on there are about 38 similar warnings. Builds on AGP 9.2.1 are clean.
11. **Minor:** the minimums section mentions `useFullClasspathForDexingTransform` but not core library desugaring, which the plugin still checks.

## Decisions still open

- **Floor.** 0.80 with nothing asked of customers, or keep 0.75 with the plugin recipe documented or applied by the setup script and Expo plugin. The usual usage check for the older versions has not been done.
- **Personas.** Keep the JS API with Android returning `false`, or deprecate it across platforms. The persona spec and its golden follow from this.
- **Network requests.** Stay on the deprecated `EmbraceNetworkRequest` path, or move to the new DSL from Java.
- **Goldens.** Recapture the startup golden after a real 10.0.0 release, not against the snapshot.

## Not tested

- Gradle 8.11.1 and 8.12. Their downloads failed, so every "minimum" run used Gradle 8.13.
- React Native 0.79 on the old architecture.
- Expo, and iOS (nothing on iOS changed).
- The JS test suites. No JS changed; `yarn constraints` passes.
- Mixing plugin and framework versions is not something React Native supports. It worked on our harness app; other apps may differ.
