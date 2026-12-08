#!/bin/bash
# Run iOS tests WITHOUT code coverage (used for memory-intensive packages)
WORKSPACE=$1
SCHEME=$2

# Workspace-based name, matching the paths CI's cache and upload steps reference
DERIVED_DATA="$HOME/Library/Developer/Xcode/DerivedData/$(basename "$WORKSPACE" .xcworkspace)"

# Drop earlier results so a cached bundle can't be mistaken for this run's
rm -rf "$DERIVED_DATA/Logs/Test"

# iPhone 17 Pro with iOS 26.5 - available on both local and CI environments
xcodebuild test -workspace "$WORKSPACE" -scheme "$SCHEME" -sdk iphonesimulator -derivedDataPath "$DERIVED_DATA" -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5' -disable-concurrent-testing -jobs 1 | xcbeautify
exit  "${PIPESTATUS[0]}"
