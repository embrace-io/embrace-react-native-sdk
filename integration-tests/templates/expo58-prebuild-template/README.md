Expo test app template integrating the Embrace React Native SDK and the test harness for the integration tests. See
[this guide](../../README.md) for how to set up and run it.

After making changes to the template run `npm pack` in this directory to regenerate the local package artifact.

This template tests our Expo config plugin: the `android` and `ios` folders are gitignored and are regenerated from
scratch with `./test-plugin.sh <local-sdk-path>`. The properties passed to the plugin can be modified in `app.json`.

## Changes from the default template

Created with `npx create-expo-app --template default@sdk-58`, then changed as follows:

- The stock screens are replaced with the test harness tabs in `src/app/`, and the dependencies only they used are
  removed.
- `app.json` adds the Embrace config plugin, and `expo-build-properties` to build iOS with dynamic frameworks, which the
  Embrace iOS SDK from SPM needs.
