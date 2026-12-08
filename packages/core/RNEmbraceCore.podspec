require "json"
# Adds the Embrace iOS SDK to the app target and checks the setup on every `pod install`
require_relative "ios/scripts/embrace_spm"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))
embrace_ios_sdk_version = package["embrace"]["iosVersion"]
otel_swift_version = package["embrace"]["otelSwiftVersion"]

Pod::Spec.new do |s|
  s.name = "RNEmbraceCore"
  s.version = package["version"]
  s.summary = package["description"]
  s.homepage = package["homepage"]
  s.license = package["license"]
  s.authors = package["author"]

  s.platforms = { :ios => min_ios_version_supported }
  s.source = { :git => ".git", :tag => "#{s.version}" }

  s.source_files = "ios/**/*.{h,m,mm,swift}"
  s.ios.deployment_target = '15.0'
  s.swift_version = '5.0'

  # The Embrace iOS SDK comes from Swift Package Manager, through React Native's spm_dependency helper
  unless respond_to?(:spm_dependency, true)
    raise "RNEmbraceCore needs React Native 0.75 or later, whose spm_dependency helper installs the Embrace iOS SDK."
  end
  spm_options = EmbraceSPM.spm_dependency_options(method(:spm_dependency))

  # Don't add OpenTelemetryApi even though core imports it. It's already inside OpenTelemetrySdk,
  # and declaring it separately makes Xcode link a second copy into RNEmbraceCore.
  spm_dependency(s,
    url: EmbraceSPM::URL,
    requirement: {kind: 'exactVersion', version: embrace_ios_sdk_version},
    products: [EmbraceSPM::PRODUCT],
    **spm_options
  )

  spm_dependency(s,
    url: 'https://github.com/open-telemetry/opentelemetry-swift-core.git',
    requirement: {kind: 'upToNextMajorVersion', minimumVersion: otel_swift_version},
    products: ['OpenTelemetrySdk'],
    **spm_options
  )

  # Xcode 16+ Explicitly Built Modules can't resolve SPM package-framework modules via CocoaPods.
  s.pod_target_xcconfig = {
    'SWIFT_ENABLE_EXPLICIT_MODULES' => 'NO'
  }

  # RN's helper adds the React Native dependencies and the New Architecture settings.
  install_modules_dependencies(s)
end