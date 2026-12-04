package com.projectname

import com.reactnativenavigation.NavigationActivity

// react-native-navigation owns the activity and the root view: there is no main component name or
// ReactActivityDelegate here, the JS side registers its root via `Navigation.setRoot`.
class MainActivity : NavigationActivity()
