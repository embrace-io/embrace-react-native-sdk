Expo test app template integrating the Embrace React Native SDK and the test harness for the integration tests. See
[this guide](../../README.md) for how to set up and run it.

After making changes to the template run `npm pack` in this directory to regenerate the local package artifact.

## Changes from the default template

Created with `npx create-expo-app --template default@sdk-57` and `npx expo prebuild`, then changed as follows:

- The stock screens are replaced with the test harness tabs in `src/app/`, and the dependencies only they used are
  removed.
- Embrace is started natively: `Embrace.start(this)` in `MainApplication.kt`, and `EmbraceInitializer.start()` in
  `AppDelegate`, with `EmbraceInitializer.swift` added to the Xcode project.
- `android/app/build.gradle` applies the Embrace Gradle plugin, without failing the build on upload errors, and enables
  core library desugaring for API levels <= 25.
- The URL scheme is `myapp`, and the bundle identifier and package `io.embrace.expo57`.
- `ios/Podfile.properties.json` sets `EXPO_USE_PRECOMPILED_MODULES` to `false`. With precompiled modules on, Expo 57
  links React Native's pods statically even under dynamic frameworks, which the Embrace iOS SDK from SPM can't use (see
  the comment in `ios/Podfile`). Expo fixed this in 58.0.19 but didn't backport it.
- CI builds the app with Xcode 27.2: with precompiled modules off, Expo modules are built from source, and Xcode 26.3's
  Swift rejects them.
