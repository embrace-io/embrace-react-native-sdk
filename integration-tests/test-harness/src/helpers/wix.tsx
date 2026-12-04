import * as React from "react";
import {Navigation} from "react-native-navigation";
import {embraceInitialized} from "../embrace";
import {EmbraceWixTestHarness} from "../EmbraceWixTestHarness";
import {EmbraceNotInitialized} from "../EmbraceNotInitialized";
import {LogTestingScreen} from "../screens/LogTestingScreen";
import {SpanTestingScreen} from "../screens/SpanTestingScreen";
import {ReduxTestingScreen} from "../screens/ReduxTestingScreen";
import {NetworkTestingScreen} from "../screens/NetworkTestingScreen";
import {UserTestingScreen} from "../screens/UserTestingScreen";

// Importing "../embrace" initializes the SDK, which also registers the tracer provider the
// navigation tracker uses, so the app's entry point only has to call this.
const wixAppInit = () => {
  registerWixComponents();
  registerWixScreens();
  configureWixScreenOptions();
  configureWixDefaultOptions();
};

const registerWixComponents = () => {
  Navigation.registerComponent(
    "log",
    () => () =>
      embraceInitialized ? (
        // entry point of app
        <EmbraceWixTestHarness>
          <LogTestingScreen />
        </EmbraceWixTestHarness>
      ) : (
        <EmbraceNotInitialized />
      ),
    () => LogTestingScreen, // Fallback into the LogTestingScreen (acting as 'home')
  );

  // rest of navigation
  Navigation.registerComponent("span", () => SpanTestingScreen);
  Navigation.registerComponent("redux", () => ReduxTestingScreen);
  Navigation.registerComponent("network", () => NetworkTestingScreen);
  Navigation.registerComponent("user", () => UserTestingScreen);
};

const registerWixScreens = () => {
  Navigation.events().registerAppLaunchedListener(() => {
    Navigation.setRoot({
      root: {
        bottomTabs: {
          children: [
            {
              stack: {
                children: [
                  {
                    component: {
                      name: "log",
                    },
                  },
                ],
              },
            },
            {
              stack: {
                children: [
                  {
                    component: {
                      name: "span",
                    },
                  },
                ],
              },
            },
            {
              stack: {
                children: [
                  {
                    component: {
                      name: "redux",
                    },
                  },
                ],
              },
            },
            {
              stack: {
                children: [
                  {
                    component: {
                      name: "network",
                    },
                  },
                ],
              },
            },
            {
              stack: {
                children: [
                  {
                    component: {
                      name: "user",
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    });
  });
};

// The tab's title doubles as its label for the specs: on iOS they find the tab by its testID, but
// on Android react-native-navigation only applies the testID as a View tag, which Appium cannot
// see, and builds the tab's content-desc from its title.
const wixBottomTab = (label: string) => ({text: label, testID: label});

const configureWixScreenOptions = () => {
  // @ts-ignore
  LogTestingScreen.options = {
    topBar: {
      title: {
        text: "Home",
      },
    },
    bottomTab: wixBottomTab("LOG TESTING"),
  };

  // @ts-ignore
  SpanTestingScreen.options = {
    topBar: {
      title: {
        text: "Span",
      },
    },
    bottomTab: wixBottomTab("SPAN TESTING"),
  };

  // @ts-ignore
  ReduxTestingScreen.options = {
    topBar: {
      title: {
        text: "Redux",
      },
    },
    bottomTab: wixBottomTab("REDUX TESTING"),
  };

  // @ts-ignore
  NetworkTestingScreen.options = {
    topBar: {
      title: {
        text: "Network",
      },
    },
    bottomTab: wixBottomTab("NETWORK TESTING"),
  };

  // @ts-ignore
  UserTestingScreen.options = {
    topBar: {
      title: {
        text: "User",
      },
    },
    bottomTab: wixBottomTab("USER TESTING"),
  };
};

const configureWixDefaultOptions = () => {
  Navigation.setDefaultOptions({
    statusBar: {
      backgroundColor: "#4d089a",
    },
    topBar: {
      title: {
        color: "white",
      },
      backButton: {
        color: "white",
      },
      background: {
        color: "#4d089a",
      },
    },
    bottomTab: {
      fontSize: 14,
      selectedFontSize: 14,
    },
  });
};

export {wixAppInit};
