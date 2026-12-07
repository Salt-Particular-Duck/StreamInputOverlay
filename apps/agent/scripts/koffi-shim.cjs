// Replaces the koffi package when bundling the exe. koffi's JavaScript entry looks for its
// native addon in node_modules, which the exe doesn't have; the addon itself carries the whole
// API, so the exe loads it straight from its embedded asset.
const native = require("../src/native.ts");
module.exports = native.loadEmbeddedNative(native.KOFFI_ASSET);
