// Replaces node-gyp-build when bundling the exe: uiohook-napi calls
// require("node-gyp-build")(dir) to find its native addon, which in the exe is an embedded asset.
module.exports = function nodeGypBuild() {
  return require("../src/native.ts").loadEmbeddedNative();
};
