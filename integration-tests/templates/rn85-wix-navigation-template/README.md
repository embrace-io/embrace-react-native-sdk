This app was created using the rn85-wix-navigation-template which provides a basic React Native app integrated with the Embrace RN SDK and a native navigation using [wix/react-native-navigation](https://github.com/wix/react-native-navigation) (RNN) 8.9.0 to be used within integration tests. See [this guide](../integration-tests/README.md) for instructions on how to setup
and run this app.

## Create a new App from templates/rn85-wix-navigation-template

These steps apply ONLY for testing [react-native-navigation](https://github.com/wix/react-native-navigation). [expo-router](https://github.com/expo/expo/tree/main/packages/expo-router) and [@react-navigation/native](https://github.com/react-navigation/react-navigation) can be tested as usual using the other existent templates.

RNN 8.x requires the New Architecture (it always starts the bridgeless React host). This template is built on React Native 0.85, the version RNN 8.9.0 is developed against.

1. create the app using [the integration tests guide](../integration-tests/README.md) as usual

```sh
npx @react-native-community/cli init WixNavApp --package-name io.embrace.wixnavapp --skip-git-init --skip-install --pm yarn --template $(pwd)/templates/rn85-wix-navigation-template
```

2. update `test-harness` package + Embrace config files

3. at the root of the created app, install dependencies and the iOS Pods

```sh
yarn install
cd ios && pod install
cd ..
```

4. build the app as usual

```sh
yarn start // starting metro server
```

and run the iOS workspace or the Android app as usual.

## What differs from rn85-template

The native integration that `node_modules/react-native-navigation/autolink/postlink/run.js` would apply is already included, so the post-link script must NOT be run:

- `index.js` registers the Wix screens through the test harness instead of `AppRegistry`; there is no `App.tsx`.
- Android: `MainApplication` extends `NavigationApplication` and `MainActivity` extends `NavigationActivity` (no `ReactActivity` / `ReactActivityDelegate`). `NavigationApplication.onCreate` initializes SoLoader and loads the New Architecture entry point. `RNNKotlinVersion` is set in `android/build.gradle`.
- iOS: `AppDelegate` extends `RNNAppDelegate`, which creates the React Native factory and bootstraps RNN, and `UIViewControllerBasedStatusBarAppearance` is `true` in `Info.plist`.
- `EmbraceInitializer.start()` (iOS) and `Embrace.start(this)` (Android) still run first, as in the other templates.
