import UIKit
import React
import React_RCTAppDelegate
import ReactNativeNavigation
import ReactAppDependencyProvider

@main
class AppDelegate: RNNAppDelegate {

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    EmbraceInitializer.start()
    // RNNAppDelegate creates the React Native factory, starts the React host and bootstraps
    // react-native-navigation, which owns the window and the root view controller.
    self.reactNativeDelegate = ReactNativeDelegate()
    super.application(application, didFinishLaunchingWithOptions: launchOptions)

    return true
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
