package com.projectname

import io.embrace.android.embracesdk.Embrace
import com.facebook.react.PackageList
import com.facebook.react.ReactHost
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.reactnativenavigation.NavigationApplication

class MainApplication : NavigationApplication() {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
        },
    )
  }

  override fun onCreate() {
    Embrace.start(this)
    // NavigationApplication.onCreate initializes SoLoader and loads the New Architecture entry point
    // (what loadReactNative(this) does in a plain app), so it must not be repeated here.
    super.onCreate()
  }
}
