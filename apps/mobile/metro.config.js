const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// Use the same timezone, identity and marker logic on a phone and the web.
// Only include the pure TypeScript modules imported from this directory.
config.watchFolders = [
  ...config.watchFolders,
  path.resolve(__dirname, "../web/src/lib"),
];
module.exports = config;
