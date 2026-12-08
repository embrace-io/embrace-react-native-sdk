# React Native Embrace

Embrace gathers the information needed to identify issues and measure performance automatically upon integration.
The following React Native guide provides simple instruction on how to call the relevant functions so teams can be provided
much needed additional context (logs and user info) and measure the timing of key areas of their app explicitly (spans).

For additional info please refer to the [React Native Guide](https://embrace.io/docs/react-native).

# Requirements

- An Embrace App ID and an Embrace API Token. _If you need them, [go to our dashboard](https://dash.embrace.io/signup/)
  to create an account._
- React Native 0.75 or later. Expo apps need Expo 52 or later.
- iOS apps must target iOS 15.0 or later and be built with dynamic frameworks, see
  [iOS dynamic frameworks](#ios-dynamic-frameworks).

# Integration

## Add the JavaScript library

npm:

```sh
npm install @embrace-io/react-native
```

yarn:

```sh
yarn add @embrace-io/react-native
```

For iOS you will also need to install or update pods for the application, using dynamic frameworks:

```sh
cd ios && USE_FRAMEWORKS=dynamic pod install --repo-update
```

This also adds the Embrace iOS SDK to your app through Swift Package Manager. No Embrace lines are needed in your
Podfile.

## Native Setup

There are 3 options for applying the native side changes required by the SDK: using our Expo config plugin, using our
setup script, or applying them manually. Each options is described below.

### Using the Expo config plugin

If you are using Expo's `prebuild` system to manage your native files you can make use of our config plugin. In your
`app.json` configure the plugin with your Embrace application IDs and symbol upload API token, and add
[expo-build-properties](https://docs.expo.dev/versions/latest/sdk/build-properties/) to build iOS with dynamic
frameworks:

```json
    "plugins": [
        ...

        ["expo-build-properties", {"ios": {"useFrameworks": "dynamic"}}],
        [
            "@embrace-io/react-native/lib/app.plugin.js",
            {
                "androidAppId": "__ANDROID_APP_ID__",
                "iOSAppId": "__IOS_APP_ID__",
                "apiToken": "__SYMBOL_UPLOAD_API_TOKEN__"
            }
        ]
    ],
```

Refer to [EmbraceProps](./src/plugin/types.ts) for the full set of properties available to configure the plugin.

The next time you run `npx expo prebuild` the native Android and iOS files should be updated with the changes required
by the Embrace SDK. Note that there are other customizations and advanced features of the SDK such as [OTLP Export](https://embrace.io/docs/react-native/features/otlp/#initializing-in-the-native-layer)
which will still require manual editing of native files, at the moment the config plugin only covers this initial SDK
setup.

### Running the setup scripts

The JavaScript Embrace SDK ships with a setup script to modify the files in your project to add the native dependencies.
The setup scripts can be found in your `node_modules` folder at `node_modules/@embrace-io/react-native/lib/scripts/setup`.

```bash
node node_modules/@embrace-io/react-native/lib/scripts/setup/installAndroid.js
```

```bash
node node_modules/@embrace-io/react-native/lib/scripts/setup/installIos.js
```

### Manually

To apply the native setup manually refer to [this section of our guide](https://embrace.io/docs/react-native/integration/add-embrace-sdk/#native-setup) to add the native SDKs, then follow the steps to [start the Embrace SDK in the native side](https://embrace.io/docs/react-native/integration/session-reporting/#start-embrace-sdk-in-the-native-side).

## iOS dynamic frameworks

The Embrace iOS SDK is installed through Swift Package Manager, which needs your app built with dynamic frameworks.
`pod install` stops with an error if it isn't.

- With the Expo config plugin, add `expo-build-properties` with `ios.useFrameworks: "dynamic"` as shown
  [above](#using-the-expo-config-plugin).
- Otherwise run `USE_FRAMEWORKS=dynamic pod install`, or add `use_frameworks! :linkage => :dynamic` to the app target
  in your `ios/Podfile`.

## Initialize the Embrace SDK

The Embrace SDK should be started in native code before `initialize` is called. The Expo config plugin and the setup
scripts in [Native Setup](#native-setup) do this for you; if you set up manually, see
[Start Embrace SDK in the native side](https://embrace.io/docs/react-native/integration/session-reporting/#start-embrace-sdk-in-the-native-side).

Then call `initialize` once, at the top level of your application, to set up tracking on the JS side:

```javascript
import { initialize } from '@embrace-io/react-native';

initialize({ trackUnhandledRejections: true });

const App = () => {
  // regular content of the application
  return (
    ...
  );
}

export default App
```

Refer to [EmbraceConfig](./src/initialize.ts) for the full set of options available to configure `initialize`.

By default `initialize` also sets up the Embrace tracer provider and registers it, together with its context manager, as the
OpenTelemetry globals. To keep the provider without registering the globals, pass `tracerProviderConfig: {registerGlobally: false}`, or to skip the provider entirely, pass `setupTracerProvider: false`. 

Use `getEmbraceTracer()` to get a tracer, or `getEmbraceTracerProvider()` to get the provider. For more information, see [Traces](https://embrace.io/docs/react-native/features/traces/).

## Uploading source maps

The Embrace SDK allows you to view both native and JavaScript stack traces for crashes and error logs.
Refer to our guide on [uploading symbol files](https://embrace.io/docs/react-native/integration/upload-symbol-files/).

## Additional features

Additional features for our SDK are kept in other packages to allow you to include just the dependencies for the ones
you are using and to keep your overall bundle size smaller. Once this core package is installed you can check out the
documentation in our [Feature Reference](https://embrace.io/docs/react-native/features/) to learn more about these
additional packages. The various screens in our [Test Harness](https://github.com/embrace-io/embrace-react-native-sdk/tree/main/integration-tests/test-harness)
also provide examples of how these packages can be used with the core SDK.

## Troubleshooting

Please refer to our [complete integration guide](https://embrace.io/docs/react-native/integration/). If you continue
to run into issues please [contact us directly](mailto:support@embrace.io) or reach out in our [Community Slack](https://community.embrace.io)
