# Copilot Instructions: Foundry VTT Module Scaffold

## Project Overview

This is a **template/scaffold repository** for creating new Foundry VTT modules. It provides a complete starter structure with best practices for module development, including automated releases via GitHub Actions.

**Purpose**: Quickly bootstrap new Foundry VTT modules with minimal configuration

## Structure & Usage

### Quick Start Pattern
1. Copy entire scaffold directory to new module folder
2. Update `module.json` → `id`, `title`, `description`, `authors`, GitHub URLs
3. Update `src/shared.ts` → `MODULE_ID` constant must match module.json `id`
4. Update `package-release.ps1` → Replace `yourusername` in GitHub URLs
5. Start developing in `src/main.ts`

### Key Files to Customize

**module.json** - Module manifest:
- `id`: Unique identifier (lowercase-with-dashes)
- `title`: Display name in Foundry UI
- `esmodules`: Array of JS files to load (ES6 import/export)
- `styles`: Array of CSS files
- `manifest` and `download`: Must point to `releases/latest/download/` on GitHub

**src/shared.ts** - Module constants:
- `MODULE_ID`: Must exactly match `module.json` `id` field
- `log()`: Debug logging helper (respects settings)

**src/main.ts** - Entry point:
- `Hooks.once("init")` → Register settings, create classes
- `Hooks.once("ready")` → Initialize features after game loads
- Includes commented examples for common hooks

## Development Workflow

### Automated Releases (GitHub Actions)
Workflow: [.github/workflows/release.yml](workflows/release.yml)

**Process:**
1. Update `version` in module.json (e.g., `"1.0.1"`)
2. Commit and push changes
3. Create and push version tag: `git tag v1.0.1 && git push origin v1.0.1`
4. GitHub Actions automatically:
   - Verifies version matches tag (without `v` prefix)
    - Builds the bundle and creates ZIP with dist/, styles/, module.json, README.md, LICENSE
   - Creates GitHub release with artifacts
   - Publishes module.json and ZIP for Foundry installation

**Critical**: Tag format is `v{version}` (e.g., `v1.0.1`), but module.json uses `{version}` without `v`

### Manual Packaging
Run `.\package-release.ps1` (Windows) or `./package-release.sh` (Mac/Linux):
- Creates `release/your-module-id.zip`
- Copies module.json to `release/`
- Validates manifest/download URLs
- Must manually upload to GitHub Releases

### Testing Locally
1. Copy or symlink module folder to Foundry's `Data/modules/` directory
2. Restart Foundry VTT
3. Enable module in world settings
4. Check browser console (F12) for `[your-module-id]` messages

## Foundry Hooks Patterns

### Common Hook Examples (from main.ts)
```javascript
// Module initialization - runs before game ready
Hooks.once("init", () => {
    registerSettings();  // Register settings early
});

// Module ready - game fully loaded
Hooks.once("ready", () => {
    // Access game data, initialize features
});

// Combat tracker rendering
Hooks.on("renderCombatTracker", (app, html, data) => {
    // Modify combat tracker UI
});

// Actor sheet rendering
Hooks.on("renderActorSheet", (app, html, data) => {
    // Add buttons or custom fields to actor sheets
});

// Chat message creation
Hooks.on("createChatMessage", (message, options, userId) => {
    // Process or modify chat messages
});
```

### Hook Execution Order
1. `init` → Settings, classes, API registration
2. `setup` → (rarely used) After game data loaded but before rendering
3. `ready` → Game fully initialized, safe to access all data
4. Render hooks → Triggered when UI elements are displayed

## Module Configuration

### module.json Fields
- **id**: Must be unique, lowercase-with-dashes, match folder name
- **compatibility.minimum**: Minimum Foundry version (e.g., `"13"`)
- **esmodules**: ES6 modules (use import/export syntax)
- **relationships.requires**: Dependencies (e.g., lib-wrapper)

### Settings Registration (settings.ts)
```javascript
game.settings.register(MODULE_ID, "settingKey", {
    name: "Setting Display Name",
    hint: "Tooltip description",
    scope: "world",  // or "client" for per-user settings
    config: true,    // Show in module config UI
    type: Boolean,   // or String, Number, etc.
    default: false,
    onChange: value => {
        // React to setting changes
    }
});
```

## Best Practices from Scaffold

### Logging Convention
- Use `console.log([${MODULE_ID}])` for important messages
- Use `log()` from shared.ts for debug messages (respects enableLogging setting)
- Always wrap hook logic in try/catch with `console.error()` on failure

### Version Management
- Follow semantic versioning: Major.Minor.Patch (e.g., 1.0.0, 1.1.0, 2.0.0)
- Update version in module.json before creating tag
- Tag format: `v{version}` (e.g., `v1.0.1`)
- Never reuse version numbers

### MODULE_ID Consistency
**Critical**: MODULE_ID must match everywhere:
- module.json `id` field
- src/shared.ts `MODULE_ID` constant
- Module folder name
- GitHub repository name (recommended)

## Adding Features to New Modules

### Creating Additional Script Files
1. Create new file in `src/` (e.g., `custom-feature.ts`)
2. Export functions: `export function initCustomFeature() { ... }`
3. Import in main.ts: `import { initCustomFeature } from "./custom-feature";`
4. Build the bundle so module.json continues to load `dist/lanes-measure-templates.js`
5. Call from appropriate hook (usually `ready`)

### Adding Dependencies
Edit module.json relationships:
```json
"relationships": {
  "requires": [
    {
      "id": "lib-wrapper",
      "type": "module",
      "manifest": "https://github.com/ruipin/fvtt-lib-wrapper/releases/latest/download/module.json"
    }
  ]
}
```

## Common Customizations

### Package Script Modifications
Edit `package-release.ps1` or `package-release.sh`:
- Add/remove files in `$includeItems` array
- Customize validation checks
- Add post-build steps

### GitHub Actions Workflow
Edit [.github/workflows/release.yml](workflows/release.yml):
- Change trigger pattern (currently `[0-9]+.[0-9]+.[0-9]+`)
- Add build steps (e.g., compile TypeScript)
- Add additional release artifacts

## Resources & Documentation

- **Foundry API**: https://foundryvtt.com/api/
- **Module Development Guide**: https://foundryvtt.com/article/module-development/
- **Community Discord**: https://discord.gg/foundryvtt

## Template Maintenance Notes

This scaffold is meant to be copied, not forked. Each new module should:
- Remove scaffold-specific comments
- Delete unused example code from main.ts
- Update all placeholder text (yourusername, your-module-id)
- Customize README.md with module-specific documentation
