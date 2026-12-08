# Kept so Podfiles set up for v7 keep installing. Those Podfiles require this file and call
# embrace_post_install(installer) from post_install, to declare the Embrace iOS SDK's SPM package on the
# app target. RNEmbraceCore.podspec now does that itself on every `pod install` (see embrace_spm.rb), so
# the call does nothing, and it and the require block above it can be removed from the Podfile.
#
# This file must not load embrace_spm.rb: the podspec already has, and a second load from another path
# would wrap CocoaPods' installer twice.

def embrace_post_install(_installer = nil)
  return if defined?($embrace_post_install_noted) && $embrace_post_install_noted

  $embrace_post_install_noted = true
  Pod::UI.puts "[Embrace] embrace_post_install is no longer needed and does nothing: the Embrace iOS SDK " \
               "is added to the app target automatically. You can remove the call and its require block " \
               "from your Podfile."
end
