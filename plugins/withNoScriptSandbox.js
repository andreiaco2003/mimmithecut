/* Xcode 26 blocca gli script di build che scrivono nella cartella del prodotto
   (errore "Sandbox: bash deny file-write-data ... ip.txt"). Lo disattiviamo per questo progetto. */
const { withXcodeProject } = require("@expo/config-plugins");
module.exports = (config) =>
  withXcodeProject(config, (cfg) => {
    const proj = cfg.modResults;
    const configs = proj.pbxXCBuildConfigurationSection();
    for (const key of Object.keys(configs)) {
      const c = configs[key];
      if (c && c.buildSettings) c.buildSettings.ENABLE_USER_SCRIPT_SANDBOXING = "NO";
    }
    return cfg;
  });
