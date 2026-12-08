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

  describe("a v7 Podfile whose call isn't the exact block", () => {
    const V7_CALL_BLOCK =
      "\n    # Adds/removes the app target's Embrace SPM dependencies based on the EMBRACE_USE_SPM flag\n    embrace_post_install(installer)\n";
    const POST_INSTALL = "post_install do |installer|";

    const editCall = (edit: (podfile: string) => string) => {
      const v7 = readMockFile("PodfileWithEmbraceV7");
      expect(v7).toContain(V7_CALL_BLOCK);
      return edit(v7.replace(V7_CALL_BLOCK, "\n"));
    };

    // Stripping the require alone would leave pod install a NoMethodError
    it.each([
      [
        "re-indented without its comment",
        (p: string) =>
          p.replace(
            POST_INSTALL,
            `${POST_INSTALL}\n  embrace_post_install(installer)`,
          ),
      ],
      [
        "without parentheses",
        (p: string) =>
          p.replace(
            POST_INSTALL,
            `${POST_INSTALL}\n    embrace_post_install installer`,
          ),
      ],
      [
        "on the post_install line",
        (p: string) =>
          p.replace(
            POST_INSTALL,
            `${POST_INSTALL} embrace_post_install(installer)`,
          ),
      ],
    ])("keeps the require while a call %s remains", (_name, edit) => {
      const edited = editCall(edit);

      expect(removeEmbracePatches(edited)).toEqual(edited);
    });

    it("strips the require when the call is commented out", () => {
      const edited = editCall(p =>
        p.replace(
          POST_INSTALL,
          `${POST_INSTALL}\n    # embrace_post_install(installer)`,
        ),
      );
      const result = removeEmbracePatches(edited);

      expect(result).not.toContain("embrace_post_install.rb");
      expect(result).toContain("# embrace_post_install(installer)");
    });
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
