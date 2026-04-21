import { MODULE_ID, log } from "./shared.js";
import { registerSettings } from "./settings.js";

Hooks.once("init", () => {
    try {
        console.log(`[${MODULE_ID}] Initializing module...`);
        registerSettings();
        console.log(`[${MODULE_ID}] Module initialized successfully`);
    } catch (err) {
        console.error(`[${MODULE_ID}] Error during initialization:`, err);
    }
});

Hooks.once("ready", () => {
    try {
        console.log(`[${MODULE_ID}] Module ready`);
        log("Module is fully loaded and ready");
    } catch (err) {
        console.error(`[${MODULE_ID}] Error during ready hook:`, err);
    }
});

console.log(`[${MODULE_ID}] Core hooks registered`);
