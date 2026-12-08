require "json"

# Installs the Embrace iOS SDK from Swift Package Manager into a CocoaPods app, without a Podfile edit.
#
# RNEmbraceCore.podspec loads this file, so it runs on every `pod install` of an app that depends on
# @embrace-io/react-native. The podspec declares the SDK's SPM products on the RNEmbraceCore pod through
# React Native's spm_dependency helper. This file does the rest, from two CocoaPods installer stages:
#
# - post_install, after the Podfile's own post_install and before the Pods project is written: refuse
#   setups that can't work (a static RNEmbraceCore, a removed switch, a second copy of the SDK from the
#   EmbraceIO pod). Raising there stops the install before any project or lockfile is saved.
# - post_integrate, after CocoaPods has saved the app project: declare the EmbraceIO package product on
#   the app target. spm_dependency attaches products to the pod target only, and CocoaPods' "Embed Pods
#   Frameworks" phase only knows about pods, so without this the package frameworks never reach the app
#   bundle: Debug survives on an absolute rpath into DerivedData, while Release crashes at launch with
#   `Library not loaded: @rpath/...PackageProduct.framework`. On the app target, Xcode embeds and signs
#   EmbraceIO and the rest of the package's dynamic frameworks itself.
#
# CocoaPods can evaluate a podspec more than once, and a hoisted node_modules can reach this file by two
# paths. The first load wins: a second one would redefine the methods below with its own __dir__ (and so
# its own package.json pin) and wrap the installer again. Every step is idempotent as well.
return if defined?(EmbraceSPM)

module EmbraceSPM
  URL = "https://github.com/embrace-io/embrace-apple-sdk.git".freeze
  PRODUCT = "EmbraceIO".freeze
  POD_NAME = "RNEmbraceCore".freeze
  SKIP_LINKAGE_CHECK = "EMBRACE_SKIP_LINKAGE_CHECK".freeze
  # Targets that ship as an app bundle and so have to embed the package's frameworks themselves
  APP_TARGET_TYPES = [:application, :application_on_demand_install_capable, :messages_application].freeze

  module_function

  def log(message)
    Pod::UI.puts "[Embrace] #{message}"
  end

  def warn(message)
    Pod::UI.warn "[Embrace] #{message}"
  end

  # Pinned in the package.json the podspec reads, so the app target and the pod can't disagree
  def version
    path = File.expand_path("../../package.json", __dir__)

    version = begin
      JSON.parse(File.read(path)).dig("embrace", "iosVersion")
    rescue Errno::ENOENT, JSON::ParserError => e
      raise Pod::Informative, "[Embrace] couldn't read the Embrace iOS SDK version from #{path}: #{e.message}"
    end

    raise Pod::Informative, "[Embrace] no embrace.iosVersion in #{path}" if version.to_s.empty?

    version
  end

  def requirement
    {kind: "exactVersion", version: version}
  end

  # React Native 0.89 added `embed_frameworks:` to spm_dependency, and by default embeds every product
  # through the pod's own "[CP] Embed Pods Frameworks" phase. The app target already embeds the
  # package's frameworks, so a second embed would ship two copies or fail with "Multiple commands
  # produce". Opt out where the helper takes the keyword.
  def spm_dependency_options(helper)
    takes_embed = helper.parameters.any? { |_type, name| name == :embed_frameworks }
    takes_embed ? {embed_frameworks: []} : {}
  end

  def embrace_pod_targets(installer)
    installer.pod_targets.select { |target| target.pod_name == POD_NAME }
  end

  # --- post_install ---------------------------------------------------------------------------------

  def post_install(installer)
    targets = embrace_pod_targets(installer)
    return if targets.empty?

    check_removed_switch
    check_linkage(targets)
    check_conflict(installer)
  end

  # v7's opt-in switch. SPM is the only source now, so asking for it is redundant and asking for the
  # CocoaPods pod can't be honoured.
  def check_removed_switch
    value = ENV["EMBRACE_USE_SPM"]
    return if value.nil? || value.empty?

    if value == "1"
      warn "EMBRACE_USE_SPM is no longer needed: the Embrace iOS SDK always comes from Swift Package " \
           "Manager. Remove it from your Podfile or environment."
      return
    end

    raise Pod::Informative, <<~MSG
      [Embrace] EMBRACE_USE_SPM=#{value} is no longer supported.
      The Embrace iOS SDK now always comes from Swift Package Manager, and can no longer be installed as
      the EmbraceIO CocoaPods pod. Remove EMBRACE_USE_SPM from your Podfile or environment, and build
      with dynamic frameworks: `use_frameworks! :linkage => :dynamic` in ios/Podfile, or for Expo the
      expo-build-properties plugin with `"ios": { "useFrameworks": "dynamic" }`.
    MSG
  end

  # spm_dependency only links correctly into dynamic frameworks: statically linked, the Swift symbols only
  # consumers use are dropped. Checked per pod, so an app that makes just some pods dynamic passes.
  def check_linkage(targets)
    static = targets.reject(&:build_as_dynamic_framework?)
    return if static.empty?

    kind = static.first.build_as_static_framework? ? "a static framework" : "a static library"
    message = <<~MSG
      #{POD_NAME} is being built as #{kind}, but the Embrace iOS SDK comes from Swift Package
      Manager and needs dynamic frameworks. Build with dynamic frameworks:

        - React Native: in ios/Podfile, `use_frameworks! :linkage => :dynamic`, or run
          `USE_FRAMEWORKS=dynamic pod install`
        - Expo: in app.json, add the expo-build-properties plugin with
          `"ios": { "useFrameworks": "dynamic" }`, then prebuild again

      Expo SDK 56 to 58.0.18 builds React Native's pods statically when precompiled modules are on, even
      with dynamic frameworks set. Upgrade to Expo 58.0.19 or later, or turn precompiled modules off.
    MSG

    # `warn` adds the [Embrace] prefix, and the hint only applies while the check still fails the install
    if ENV[SKIP_LINKAGE_CHECK] == "1"
      warn message
    else
      raise Pod::Informative, "[Embrace] #{message}\n" \
        "Set #{SKIP_LINKAGE_CHECK}=1 to make this a warning if you are sure the build links correctly."
    end
  end

  # The EmbraceIO pod alongside the SPM package links two copies of the SDK
  def check_conflict(installer)
    return unless installer.pod_targets.any? { |target| target.pod_name == PRODUCT }

    raise Pod::Informative, <<~MSG
      [Embrace] The EmbraceIO CocoaPods pod is installed alongside #{POD_NAME}, which already brings in the
      Embrace iOS SDK from Swift Package Manager, so the app would link two copies of it. Remove
      `pod 'EmbraceIO'` from your Podfile, or the library that depends on it.
    MSG
  end

  # --- post_integrate -------------------------------------------------------------------------------

  def post_integrate(installer)
    return if embrace_pod_targets(installer).empty?

    installer.aggregate_targets.each do |aggregate_target|
      next unless aggregate_target.pod_targets.any? { |target| target.pod_name == POD_NAME }

      project = aggregate_target.user_project
      next if project.nil?

      app_targets = aggregate_target.user_targets.select { |target| APP_TARGET_TYPES.include?(target.symbol_type) }
      next if app_targets.empty?

      changed = app_targets.map { |target| add_to_target(project, target) }.any?

      # Save only on a real change, so repeated installs don't churn the project file
      if changed
        project.save
        log("updated #{File.basename(project.path)}")
      end
    end
  end

  # The app may already reference the SDK's repository under another spelling of its URL: without `.git`,
  # with a trailing slash, in another case, or over SSH. Compare the owner and repository, so that
  # reference is reused. A fork or mirror under another owner doesn't match, and gets this one beside it.
  def package_identity(url)
    url.to_s.strip.downcase.sub(%r{/+\z}, "").sub(/\.git\z/, "").split(%r{[/:]}).last(2).join("/")
  end

  def embrace_package?(package)
    package.is_a?(Xcodeproj::Project::Object::XCRemoteSwiftPackageReference) &&
      package_identity(package.repositoryURL) == package_identity(URL)
  end

  # A requirement read back from a project file has string keys; ours has symbols
  def pinned_version(package)
    requirement = package.requirement || {}
    requirement["version"] || requirement[:version]
  end

  # Returns true when the project was changed
  def add_to_target(project, target)
    changed = false
    package = project.root_object.package_references.find { |candidate| embrace_package?(candidate) }

    unless package
      package = project.new(Xcodeproj::Project::Object::XCRemoteSwiftPackageReference)
      package.repositoryURL = URL
      package.requirement = requirement
      project.root_object.package_references << package
      log("added #{URL} #{version}")
      changed = true
    end

    # Follow the pin when the React Native SDK moves to a new iOS SDK version
    pinned = pinned_version(package)
    if pinned != version
      package.requirement = requirement
      log("updated #{PRODUCT} to #{version} (was #{pinned || "unpinned"})")
      changed = true
    end

    already_linked = target.package_product_dependencies.any? do |dependency|
      dependency.package == package && dependency.product_name == PRODUCT
    end

    unless already_linked
      dependency = project.new(Xcodeproj::Project::Object::XCSwiftPackageProductDependency)
      dependency.package = package
      dependency.product_name = PRODUCT
      target.package_product_dependencies << dependency
      log("added #{PRODUCT} to #{target.name}")
      changed = true
    end

    changed
  end
end

# Run the stages above from CocoaPods' installer: validation after the Podfile's post_install, so it sees
# what that hook set, and the app target edit before the Podfile's post_integrate. Both methods are
# private in Pod::Installer and run whether or not the Podfile declares the hook, so wrapping them needs
# no Podfile edit.
if defined?(Pod::Installer)
  class Pod::Installer
    already_wrapped = method_defined?(:embrace_original_run_podfile_post_install_hooks) ||
      private_method_defined?(:embrace_original_run_podfile_post_install_hooks)

    unless already_wrapped
      # Checked before either method is touched: alias_method on a missing one raises a bare NameError
      missing = [:run_podfile_post_install_hooks, :run_podfile_post_integrate_hooks].reject do |method_sym|
        method_defined?(method_sym) || private_method_defined?(method_sym)
      end
      unless missing.empty?
        raise Pod::Informative, "[Embrace] Can't hook into CocoaPods #{Pod::VERSION} to install the Embrace iOS " \
                                "SDK: Pod::Installer has no #{missing.join(' or ')}. This needs CocoaPods 1.10 " \
                                "or later"
      end

      alias_method :embrace_original_run_podfile_post_install_hooks, :run_podfile_post_install_hooks
      alias_method :embrace_original_run_podfile_post_integrate_hooks, :run_podfile_post_integrate_hooks

      def run_podfile_post_install_hooks
        embrace_original_run_podfile_post_install_hooks
        EmbraceSPM.post_install(self)
      end

      # Embrace's first: it saves CocoaPods' copy of the app project, which would overwrite edits a
      # Podfile post_integrate hook made to a copy it opened and saved itself
      def run_podfile_post_integrate_hooks
        EmbraceSPM.post_integrate(self)
        embrace_original_run_podfile_post_integrate_hooks
      end

      private :run_podfile_post_install_hooks, :run_podfile_post_integrate_hooks,
        :embrace_original_run_podfile_post_install_hooks, :embrace_original_run_podfile_post_integrate_hooks
    end
  end
end
