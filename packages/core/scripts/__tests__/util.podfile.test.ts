import {removeEmbracePatches} from "../util/podfile";

const path = require("path");
const fs = require("fs");

const readMockFile = (name: string) =>
  fs.readFileSync(path.join(__dirname, "__mocks__", "ios", name)).toString();

const PLUGIN_MOCKS = path.join(
  __dirname,
  "../../src/__tests__/__plugin_mocks__",
);

const readPluginMockFile = (name: string) =>
  fs.readFileSync(path.join(PLUGIN_MOCKS, name)).toString();

describe("Podfile transforms", () => {
  it("strips the patches the v7 setup wizard added", () => {
    expect(removeEmbracePatches(readMockFile("PodfileWithEmbraceV7"))).toEqual(
      readMockFile("PodfileWithoutEmbrace"),
    );
  });

  it("keeps the require while a call it can't match exactly remains", () => {
    // A re-indented call, without its comment, as a hand edit could leave it
    const edited = readMockFile("PodfileWithEmbraceV7").replace(
      "\n    # Adds/removes the app target's Embrace SPM dependencies based on the EMBRACE_USE_SPM flag\n    embrace_post_install(installer)\n",
      "\n  embrace_post_install(installer)\n",
    );

    expect(edited).toContain("  embrace_post_install(installer)");
    // Stripping the require alone would leave pod install a NoMethodError
    expect(removeEmbracePatches(edited)).toEqual(edited);
  });

  it("strips the patches the v7 Expo config plugin added with iOSUseSPM", () => {
    expect(
      removeEmbracePatches(readPluginMockFile("PodfileExpoWithEmbraceSPMV7")),
    ).toEqual(readPluginMockFile("PodfileExpoWithoutEmbrace"));
  });

  it("strips the legacy KSCrash pod", () => {
    expect(removeEmbracePatches(readMockFile("PodfileLegacyKSCrash"))).toEqual(
      readMockFile("PodfileWithoutEmbrace"),
    );
  });

  it("adds nothing to a Podfile without Embrace", () => {
    const contents = readMockFile("PodfileWithoutEmbrace");

    expect(removeEmbracePatches(contents)).toEqual(contents);
  });

  it("leaves a Podfile with no React Native anchors alone", () => {
    const contents = "source 'https://cdn.cocoapods.org/'\n";

    expect(removeEmbracePatches(contents)).toEqual(contents);
  });
});
