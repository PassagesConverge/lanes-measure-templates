import { MODULE_ID, log } from "./shared.js";

/**
 * Register all module settings
 */
export function registerSettings() {
    log("Registering settings...");

    game.settings.register(MODULE_ID, "enableLogging", {
        name: "Enable Logging",
        hint: "Enable console logging for debugging purposes.",
        scope: "client",
        config: true,
        type: Boolean,
        default: false,
        onChange: value => {
            console.log(`[${MODULE_ID}] Logging ${value ? "enabled" : "disabled"}`);
        }
    });

    log("Settings registered successfully");
}
