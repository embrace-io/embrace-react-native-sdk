require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))
embrace_ios_sdk_version = package["embrace"]["iosVersion"]
otel_swift_version = package["embrace"]["otelSwiftVersion"]

# Sourcing the Embrace iOS SDK from SPM is opt-in: EMBRACE_USE_SPM=1.
embrace_use_spm = ENV['EMBRACE_USE_SPM'] == '1'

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

  if embrace_use_spm
    unless respond_to?(:spm_dependency, true)
      raise "EMBRACE_USE_SPM is set, but SPM support is not available. Please ensure you are using React Native 0.75 or later."
    end

    # Don't add OpenTelemetryApi even though core imports it. It's already inside OpenTelemetrySdk,
    # and declaring it separately makes Xcode link a second copy into RNEmbraceCore.
    spm_dependency(s,
      url: 'https://github.com/embrace-io/embrace-apple-sdk.git',
      requirement: {kind: 'exactVersion', version: embrace_ios_sdk_version},
      products: ['EmbraceIO']
    )

    spm_dependency(s,
      url: 'https://github.com/open-telemetry/opentelemetry-swift-core.git',
      requirement: {kind: 'upToNextMajorVersion', minimumVersion: otel_swift_version},
      products: ['OpenTelemetrySdk']
    )

    # Xcode 16+ Explicitly Built Modules can't resolve SPM package-framework modules via CocoaPods.
    s.pod_target_xcconfig = {
      'SWIFT_ENABLE_EXPLICIT_MODULES' => 'NO'
    }
  else
    s.dependency 'EmbraceIO', embrace_ios_sdk_version
  end

  # RN's helper adds the React Native dependencies and the New Architecture settings.
  install_modules_dependencies(s)
end