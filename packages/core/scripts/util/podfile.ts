// The Podfile snippets earlier versions of the bare-RN setup wizard and the Expo config plugin added, and
// the helper that strips them. Nothing is added to a Podfile any more: RNEmbraceCore.podspec loads a
// CocoaPods hook (ios/scripts/embrace_spm.rb) that adds the Embrace iOS SDK to the app target on every
// `pod install`. Re-running the wizard or an Expo prebuild strips these from a Podfile set up for v7, and
// the uninstall script strips them too.

// v7 required its post_install helper at the top of the Podfile and called it from post_install. The
// helper is now a no-op shim kept for Podfiles that still have these (ios/scripts/embrace_post_install.rb).
const LEGACY_POST_INSTALL_REQUIRE_BLOCK = `# Resolve the Embrace post_install helper with node to allow for hoisting
require Pod::Executable.execute_command('node', ['-p',
  'require.resolve(
    "@embrace-io/react-native/ios/scripts/embrace_post_install.rb",
    {paths: [process.argv[1]]},
  )', __dir__]).strip

`;

const LEGACY_POST_INSTALL_BLOCK = `
    # Adds/removes the app target's Embrace SPM dependencies based on the EMBRACE_USE_SPM flag
    embrace_post_install(installer)
`;

// v7's Expo config plugin wrote this at the top of the Podfile when iOSUseSPM was set. SPM is the only
// source now, and the hook warns when it sees EMBRACE_USE_SPM.
const LEGACY_SPM_ENV_BLOCK = `# Source the Embrace iOS SDK from SPM instead of CocoaPods.
# SPM only links against dynamic frameworks, see https://embrace.io/docs/react-native/integration/add-embrace-sdk/
ENV['EMBRACE_USE_SPM'] ||= '1'

`;

// KSCrash sets DEFINES_MODULE itself as of 2.5.0
const LEGACY_KSCRASH_BLOCK =
  "# [Embrace] Make KSCrash modular so Swift can import it \npod 'KSCrash', :modular_headers => true\n\n";

const EMBRACE_BLOCKS = [
  LEGACY_POST_INSTALL_REQUIRE_BLOCK,
  LEGACY_POST_INSTALL_BLOCK,
  LEGACY_SPM_ENV_BLOCK,
  LEGACY_KSCRASH_BLOCK,
];

// A call to the helper anywhere on a line before a comment starts, with or without parentheses. Tested once
// the exact call block above is stripped, so a match is a call that block didn't cover: re-indented,
// without its comment, on one line with `post_install do |installer|`, or added by hand. `(?!\.rb)`
// skips the helper's own path in the require block.
const POST_INSTALL_CALL_RE = /^[^#\n]*\bembrace_post_install\b(?!\.rb)/m;

const removeEmbracePatches = (contents: string): string => {
  const stripped = EMBRACE_BLOCKS.filter(
    block => block !== LEGACY_POST_INSTALL_REQUIRE_BLOCK,
  ).reduce((acc, block) => acc.replace(block, ""), contents);

  // The require defines the helper, so it stays while any call does, or `pod install` fails with a
  // NoMethodError. The shim tells the user at `pod install` that both can go.
  return POST_INSTALL_CALL_RE.test(stripped)
    ? stripped
    : stripped.replace(LEGACY_POST_INSTALL_REQUIRE_BLOCK, "");
};

export {EMBRACE_BLOCKS, removeEmbracePatches};
