const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");
const config = getDefaultConfig(__dirname);
const prev = config.resolver.resolveRequest;
config.resolver.resolveRequest = (ctx, name, platform) => {
  if (platform === "web") {
    if (name === "expo-sqlite") return { type: "sourceFile", filePath: path.join(__dirname, "src/web/sqlite.ts") };
    if (name === "expo-secure-store") return { type: "sourceFile", filePath: path.join(__dirname, "src/web/securestore.ts") };
  }
  return (prev || ctx.resolveRequest)(ctx, name, platform);
};
module.exports = config;
