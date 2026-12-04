#!/bin/bash
set -Eeuo pipefail

usage() {
 echo "Usage: $0 <name> <platform> [namespace] [--simulator]"
 echo "  --simulator  iOS only: build a Release .app for the simulator instead of an unsigned .ipa."
 echo "               The namespace becomes optional; without one the app points at the local mock server."
}

simulator=false
positional=()
for arg in "$@"; do
  case $arg in
    --simulator) simulator=true ;;
    *) positional+=("$arg") ;;
  esac
done

name=${positional[0]:-}
if [ -z "$name" ]; then
  echo "name is required."
  usage
  exit 1
fi

platform=${positional[1]:-}
if [[ "$platform" != "ios" && "$platform" != "android" ]]; then
  echo "invalid platform."
  usage
  exit 1
fi

if [[ "$simulator" = true && "$platform" != "ios" ]]; then
  echo "--simulator is only supported for ios."
  usage
  exit 1
fi

namespace=${positional[2]:-}
if [[ -z "$namespace" && "$simulator" = false ]]; then
  echo "namespace is required."
  usage
  exit 1
fi

is_expo=false
if [[ $name == *"expo"* ]]; then
  is_expo=true
fi

# The Embrace iOS SDK comes from SPM, which only links into dynamic frameworks: static linkage drops
# consumer-only Swift symbols
export USE_FRAMEWORKS=dynamic

# RUNNER_TEMP is set by github runners: https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/store-information-in-variables#default-environment-variables
# add a default in case we're not running in CI
apps_directory="${RUNNER_TEMP:-/tmp}/rn-apps"
mkdir -p $apps_directory
app_path=$apps_directory/$name
template_path="templates/$name-template"

echo "Creating a test app from $template_path at $app_path"
if [ "$is_expo" = true ]; then
  artifact=$(ls $template_path/*.tgz)
  echo "Running: npx create-expo $app_path -y --no-install --template ./$artifact"
  npx create-expo $app_path -y --no-install --template ./$artifact
else
  echo "Running: npx @react-native-community/cli init $name --package-name io.embrace.$name --skip-git-init --skip-install --pm yarn --template $(pwd)/$template_path --directory $app_path"

  # Noticing that in the CI the `@react-native-community/cli` can be flaky, adding in a couple retries to get past it
  template_tries=0
  until [ "$template_tries" -ge 3 ]
  do
    npx @react-native-community/cli init $name --package-name io.embrace.$name --skip-git-init --skip-install --pm yarn \
      --template $(pwd)/$template_path --directory $app_path && break
     template_tries=$((template_tries+1))
     sleep 5
  done

  # Hack that works around current issues with the @react-native-community/cli. Even though we are passing --skip-install
  # a package manager is still used to setup the template. If we choose 'npm' the CLI fails with "EISDIR: illegal operation on a directory",
  # if we choose 'yarn' we get past the error but the packageManager version we set in ../package.json is modified so reverting that here
  git restore ../package.json
fi

echo "Build and install local Embrace packages for $name"
./update-embrace-packages.sh $app_path

echo "Updating the Embrace config for $name"
if [ -n "$namespace" ]; then
  ./set-embrace-config.js $app_path embrace-configs/remote-mock-api.json --namespace=$namespace
else
  ./set-embrace-config.js $app_path embrace-configs/local-node-server.json
fi

if [ "$platform" == "android" ]; then
  echo "Building $name.apk"
  pushd $app_path/android/
  ./gradlew app:assembleRelease
  popd

  mv $app_path/android/app/build/outputs/apk/release/app-release.apk $name.apk
else
  ios_name="${name/-/}"

  echo "Installing pods for $name"
  pushd $app_path/ios
  pod install
  popd

  if [ "$simulator" = true ]; then
    echo "Building $name.app for the simulator"
    xcodebuild build -workspace $app_path/ios/$ios_name.xcworkspace \
    -scheme $ios_name -configuration Release \
    -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath $app_path/ios/build

    rm -rf $name.app
    mv $app_path/ios/build/Build/Products/Release-iphonesimulator/$ios_name.app $name.app
  else
    # Browserstack will re-sign the .ipa before running it on their test devices so produce an unsigned one
    # here to avoid having to deal with managing our certificates
    # https://medium.com/@suyesh.kandpal28/how-to-create-an-unsigned-ipa-resign-it-with-a-new-certificate-and-upload-it-to-the-app-store-63c8dc119d20
    echo "Building $name.xcarchive"
    xcodebuild archive -workspace $app_path/ios/$ios_name.xcworkspace \
    -scheme $ios_name -configuration Release \
    -sdk iphoneos -archivePath $name.xcarchive \
    CODE_SIGNING_REQUIRED=NO \
    CODE_SIGNING_ALLOWED=NO

    echo "Building $name.ipa"
    rm -rf Payload
    mv $name.xcarchive/Products/Applications Payload

    # The app target has to embed the Embrace iOS SDK's package frameworks itself (see
    # packages/core/ios/scripts/embrace_spm.rb). Without them a Release build crashes at launch, and only
    # some of the test apps are run on a device, so check every archive here.
    app_frameworks=$(echo Payload/*.app/Frameworks)
    if ! ls -d "$app_frameworks"/EmbraceIO*.framework > /dev/null 2>&1; then
      echo "error: $name.ipa doesn't embed the EmbraceIO framework. Embedded frameworks:"
      ls "$app_frameworks"
      exit 1
    fi
    # The App Store rejects a framework that nests other frameworks
    nested=$(find "$app_frameworks" -mindepth 2 -maxdepth 2 -name Frameworks -type d)
    if [ -n "$nested" ]; then
      echo "error: $name.ipa has frameworks nested inside frameworks:"
      echo "$nested"
      exit 1
    fi

    zip -r $name.ipa Payload
  fi
fi
