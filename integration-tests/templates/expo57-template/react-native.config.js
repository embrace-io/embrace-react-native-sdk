// The test harness depends on react-native-navigation for the Wix template only. Keep it out of
// native autolinking, as the bare React Native templates do: its Android code doesn't compile
// against this React Native version, and the Expo app never uses it.
module.exports = {
  dependencies: {
    "react-native-navigation": {
      platforms: {
        android: null,
        ios: null,
      },
    },
  },
};
