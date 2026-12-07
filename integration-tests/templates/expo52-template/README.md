Expo test app template integrating the Embrace React Native SDK and the test harness for the integration tests. See
[this guide](../../README.md) for how to set up and run it.

After making changes to the template run `npm pack` in this directory to regenerate the local package artifact.

## Changes from the default template

Created with `npx create-expo-app --template default@sdk-52` and `npx expo prebuild`, then changed as follows:

- The stock screens are replaced with the test harness tabs in `app/`, and the dependencies only they used are
  removed.
- Embrace is started natively: `Embrace.start(this)` in `MainApplication.kt`, and `[EmbraceInitializer start]` in
  `AppDelegate`, with `EmbraceInitializer.swift` added to the Xcode project.
- `android/app/build.gradle` applies the Embrace Gradle plugin, without failing the build on upload errors, and enables
  core library desugaring for API levels <= 25.
- The URL scheme is `myapp`, and the bundle identifier and package `io.embrace.expo52`.
- `ios/expo52/AppDelegate.mm` imports `ExpoModulesCore-Swift.h` before `expo52-Swift.h`, which the app target needs to
  compile with dynamic frameworks.
- Reanimated is 3.17.5 rather than the ~3.16.1 Expo 52 expects: 3.16 doesn't link as a dynamic framework, because its
  podspec doesn't depend on React-jsi. `expo doctor` warns about the version.
- `expo-asset` and `query-string` are direct dependencies, or the release JS bundle fails: npm nests `expo-asset` under
  `expo/`, where Metro doesn't find it, and Expo Router 4 requires `query-string` without depending on it.
- `android/build.gradle` raises Kotlin to 2.0.21, the minimum for Embrace Android SDK v8, from Expo 52's 1.9.25.
- On Android, Expo 52 swallows fatal JS errors instead of crashing, so the crash specs skip this app (see
  `crashesOnFatalJSError` in `helpers/app.ts`).
