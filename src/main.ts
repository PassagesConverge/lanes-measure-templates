import { MODULE_ID, log } from "./shared";
import { initShapeMeasureTool } from "./shape-measure-tool";
import { registerSettings } from "./settings";

Hooks.once("init", () => {
    try {
        console.log(`[${MODULE_ID}] Initializing module...`);
        registerSettings();
        initShapeMeasureTool();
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
