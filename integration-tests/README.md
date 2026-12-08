The tooling in this directory is intended to facilitate both manual QA and integration testing of React Native apps
integrated with the Embrace SDK.

## Setup

```bash
npm install
```

## Test Applications

Because React Native has not yet reached 1.0.0 each minor version release has the potential to introduce breaking
changes, so we aim to test the Embrace SDK across a range of current and past minor versions
([see here](https://reactnative.dev/versions) for a current list).

To help spin up these apps we leverage react native templates and include one per minor version / framework we want to
do testing on.

### Creating new application templates

A simple way to create a new template is to start by creating an app using `@react-native-community/cli init` at the
desired RN version:

```bash
npx @react-native-community/cli init ProjectName --skip-git-init --skip-install --pm yarn --version 0.x.y
```

NOTE: `--pm yarn` is set to workaround an issue with the @react-native-community/cli where even though we are passing
`--skip-install` a package manager is still used to setup the template. If we choose 'npm' the CLI fails with
"EISDIR: illegal operation on a directory", if we choose 'yarn' we get past the error but the packageManager version we
set in ../package.json is modified so make sure to revert afterwards.

After initializing, move over the created app into the templates folder (`mv ProjectName templates/my-new-template`) and
remove any unneeded files then add Embrace specific setup. This includes the native initialization, copied from an
existing template: `Embrace.start(this)` after `super.onCreate()` in `MainApplication`, `EmbraceInitializer.start()` at
the start of the `AppDelegate`'s `didFinishLaunchingWithOptions` and `EmbraceInitializer.swift` added to the Xcode
project. Copy `EmbraceInitializer.swift` unchanged: `set-embrace-config.js` sets the static properties at the top of it
and fails if any of them is missing.

The ["Current Tags"](https://www.npmjs.com/package/react-native?activeTab=versions) section of the react-native package
in NPM can help decide which specific patch version to pin the template to for a given minor version, there will generally
be one that has been tagged with `0.minor-stable`.

Expo templates start from `create-expo-app`'s default template for the SDK version, with its native folders generated:

```bash
npx create-expo-app ProjectName --template default@sdk-58 --no-install
cd ProjectName
npm install
npx expo prebuild --no-install
```

Then replace the stock screens with the test harness tabs and add the Embrace setup, copying both from an existing Expo
template. Each Expo template's README lists what it changes from the default template and why, including anything
specific to that SDK version.

When building a test app from a template, create it outside this repository (`build-test-app.sh` uses `/tmp/rn-apps`
locally). Autolinking resolves packages by walking up from the app, so an app inside the repository can pick up
packages from the repository's own `node_modules` and fail to build.

### Creating new apps from templates

New test apps can be created from templates as needed. To create a new bare react native app run:

```bash
npx @react-native-community/cli init <testApp> --package-name io.embrace.<test-app> --skip-git-init --skip-install --pm yarn --template $(pwd)/templates/<template-name>
```

To create a new test expo app run:

```bash
npx create-expo <testApp> --no-install  --template ./templates/<template-app>/<artifact>.tgz
```

Complete the installation of npm packages in the app with:

```bash
./update-embrace-packages.sh <test-app>
```

For one-off testing the created app can just be removed afterward. If the app represents a particular setup that we
will need to test in the future, consider folding this into a new test case in the test harness

## Running Applications

### Embrace setup

Make sure the test app has the latest locally built @embrace-io/* packages and test harness:
```bash
./update-embrace-packages.sh <test-app>
```

Optionally you can also point the test-app to a published version of the embrace packages with:
```bash
./update-embrace-packages.sh <test-app> --version=5.0.2
```

Set the test app up with a particular embrace config:
```bash
./set-embrace-config.js <test-app> <config.json> --namespace=<namespace>
```

The test apps start the Embrace SDK natively, so the config is written into native files: Android's
`android/app/src/main/embrace-config.json` and iOS's `ios/<app>/EmbraceInitializer.swift`. Rebuild the app after
changing its config. The test harness will not start the SDK from JavaScript, if the native SDK was not started it shows
an error screen instead.

Depending on the testing being done `embrace-configs/` has a few different configuration options:
* using real app_ids without setting `endpoint` -> Sends actual data to Embrace allowing verifications to be done on
the Embrace dashboard
* pointing to either a local or remote mock-api -> Data is captured by the mock-api tool allowing the payloads that
would have been sent to Embrace to be verified

### Build and install on device

NOTE: when building for manual QA the default debug variant is usually fine, however this version interferes with
automated testing as the debug menu gets in the way of UI elements.

Android can be built and run in release mode by doing:

```bash
cd <test-app>
# expo
npx expo run:android --variant release
# react native
npx react-native run-android --mode release
```

Note when building this way the JS bundle becomes part of the app package and may not get updated if you make changes
to the test harness, etc. To force a refresh remove `android/app/build/generated/assets/createBundleReleaseJsAndAssets/index.android.bundle`.

iOS can be built and run in release mode by doing:

```bash
# expo
npx expo run:ios --configuration Release
# react native
pushd ios && USE_FRAMEWORKS=dynamic pod install && popd
npx react-native run-ios --mode Release
```

or through xCode:

- Open the test app project in Xcode.
- Select your target and go to Product > Scheme > Edit Scheme.
- Under the Run section, change the Build Configuration from Debug to Release.
- Press Cmd + R to build and run the app in release mode.

To build a Release `.app` for the simulator without installing or launching it (no signing team needed), use the same
script CI uses with `--simulator`:

```bash
./build-test-app.sh rn82 ios --simulator                    # points at the local mock server
./build-test-app.sh rn82 ios firstname.lastname --simulator # points at the hosted mock-api namespace
xcrun simctl uninstall booted io.embrace.rn82
xcrun simctl install booted rn82.app
```

The iOS SDK reports the first launch after a fresh install as a cold start, which is what Browserstack sees on every
run. Installing over an existing copy keeps its data, so later launches are reported as warm; uninstall first to match
Browserstack.

## Integration Testing

For automated testing WebdriverIO's [Testrunner](https://webdriver.io/docs/testrunner/) is used to spin up an [Appium](http://appium.io/docs/en/latest/intro/)
client and server to perform the device automation. [Mockserver](https://www.mock-server.com/#what-is-mockserver) is
launched for the suite run so that requests sent from the device can be inspected.

### Running locally

Follow the steps from "Build and install on device" above to have an app running on an emulator with the Embrace test
harness and pointing to the local node mock server.

Run the integration tests specifying the package name of app being tested

```bash
npm run test-local -- --package=foobar --platform=android # ios, both
```

### Running locally against the hosted mock-api

The specs can also read payloads from the hosted mock-api while still driving an app on a local emulator, which is
useful for debugging the remote setup without going through Browserstack. Point the app at the mock-api using a
namespace of your own and rebuild it:

```bash
./set-embrace-config.js <test-app> embrace-configs/remote-mock-api.json --namespace=firstname.lastname
```

Then run the tests with that same namespace, which is what tells the specs to read from the mock-api rather than the
local mock server:

```bash
MOCK_API_NAMESPACE=firstname.lastname npm run test-local -- --package=foobar --platform=android
```

Run one platform at a time, as both would report into the same namespace.

### Running in CI

The [integration testing workflow](../.github/workflows/integration-test.yml) will trigger automatically on any PRs
opened for `release/**` branches. The workflow will build .apk and .ipa bundles for apps created from a set of the
test app templates and then upload them to Browserstack to run the suite of test specs across a range of devices for
both iOS and Android. The workflow can also be triggered manually from the [Actions page in Github](https://github.com/embrace-io/embrace-react-native-sdk/actions/workflows/integration-test.yml)
by clicking "Run Workflow" and choosing the branch to execute it on.

You can run the same commands the workflow uses from your machine to debug issues with Browserstack. First build an
app bundle to use for the test:

```bash
./build-test-app.sh expo52 android some-namespace-id
```

Then run the tests, make sure to set the required environment variables:

```bash
BROWSERSTACK_USERNAME=user BROWSERSTACK_ACCESS_KEY=key BROWSERSTACK_APP_NAME=expo52 BROWSERSTACK_PLATFORM=android MOCK_API_NAMESPACE=some-namespace-id npm run test-remote
```

`MOCK_API_NAMESPACE` is the mock-api namespace the specs read payloads from, so it has to match the namespace the app
was built with, i.e. the third argument to `build-test-app.sh` above.

The values for `BROWSERSTACK_USERNAME` and `BROWSERSTACK_ACCESS_KEY` can be found for your own user on this
[BrowserStack settings page](https://www.browserstack.com/accounts/settings/product) under "Local Testing".

### Adding new specs

Each test app should render the `EmbraceTestHarness` component which includes UI elements for interacting with the Embrace
SDK. Likely any new specs should start with adding a new UI element in `test-harness` that can be interacted with
for the test. Every React Native test app should then get this new functionality automatically, the Expo apps use file-based
navigation so if a new testing screen is added those apps and templates will have to be updated with a new tab for it.

The verification of the payload sent as a result of that interaction should then be added under `specs/`.

### Golden files

`golden/<platform>/<scenario>.json` holds the raw `{spans, logs}` payloads captured from the SDK, which specs compare
against with `toMatchGoldenFile(scenario, section)` or `loadGoldenFile(scenario)`. Values that vary run to run (ids,
timestamps, stack traces) are only checked for presence, see `helpers/compare.ts`.

Each test is associated with at most one golden. Comparing against a golden associates it implicitly. A test that asserts
with targeted matchers instead can still keep its full payload as a reference by calling `goldenFile(scenario)` as its
first line.

Goldens are captured by running the spec that uses them, so write or change the spec first. Set `GOLDEN_CAPTURE` to a
comma-separated list of scenarios, or `all`, and run the suite as usual against the local mock server:

```bash
GOLDEN_CAPTURE=logs-basic,logs-no-stacktrace npm run test-local -- --package=io.embrace.rn87 --platform=android
```

After each test that passes, its payload is written to its golden. While a scenario is being captured, comparisons
against it check the live payload against itself, so the old file can't fail the run. The test's other assertions still
apply, and a test that fails writes nothing. Scenarios not listed are compared as usual.

Things to get right before capturing:

* Capture against the local mock server, not the hosted mock-api. A fresh install there brings cold-start data (for
  example `emb.startup_duration`, or a span for the SDK's own config request) that a local run doesn't have.
* Every spec except startup runs in a warm session, one started by the previous test backgrounding the app. If you
  capture a spec on its own, launch the app, then background it and bring it back once before the run. Otherwise the
  golden records a cold start. `wdio.conf.ts` doesn't accept `--spec`. To run one spec, create a temporary config that
  imports it and overrides `specs`: `export const config = {...base, specs: ["./specs/logs.test.ts"]};`.
* `app-startup` is the one cold capture: install the app fresh, launch it, and run the suite (startup runs first).
* User identity and permanent session properties persist across sessions. An aborted run can leave them behind, and
  they then leak into later captures.

Review the diff before committing. Expect changes to ids and timestamps; anything else should be explainable. Then run
the spec again without `GOLDEN_CAPTURE` and confirm it passes, because a capture run compares the payload with itself and
proves nothing on its own. Capture each platform separately.

## Troubleshooting

### Appium updates

If needing to do any future updates to Appium the [Appium Installer](https://webdriver.io/docs/appium) provides a handy
setup wizard:

```bash
npx appium-installer
```

### UI element not found during testing

To help figure out the selectors to use for grabbing UI elements it can be useful to interact with Appium using
the Appium Inspector. First install the Appium server and drivers globally:

```bash
npm install -g appium
appium driver install uiautomator2 # android / ios
appium driver install xcuitest # ios
```

Then install [Appium Inspector](https://github.com/appium/appium-inspector)

### Mockserver

You can invoke the Mockserver and watch its output directly to get a look at the payloads it is receiving at different
endpoints (Note this may include some binary output that doesn't play nice with your terminal):

```bash
npx tsx helpers/invoke_embrace_server.ts
```

### Appium gives 500 during test run

"Could not proxy command to remote server. Original error: Error: socket hang up"

Try:

```bash
# Android
adb uninstall io.appium.uiautomator2.server
adb uninstall io.appium.uiautomator2.server.test

# iOS
xcrun simctl uninstall booted io.appium.uiautomator2.server
xcrun simctl uninstall booted io.appium.uiautomator2.server.test
```
