# Lane's Measure Templates

A Foundry VTT module for saving and reusing measured template presets.

## Status

This repository has been converted from the base module scaffold and is ready for feature work. The release metadata, packaging scripts, and GitHub Actions workflow now target this module directly.

## Installation

Use this manifest URL in Foundry VTT:

```
https://github.com/PassagesConverge/lanes-measure-templates/releases/latest/download/module.json
```

## Development Workflow

1. Build the feature set in `scripts/main.js` and any additional files you add under `scripts/`.
2. Keep `module.json` metadata in sync with the release.
3. Increment `version` in `module.json` before cutting a release.
4. Create and push a tag using the `v` prefix, for example `v0.1.0`.

## Packaging

### Automated release

Pushing a tag like `v0.1.0` triggers GitHub Actions to:

- verify that `module.json` contains `0.1.0`
- build `release/lanes-measure-templates.zip`
- upload the ZIP and `module.json` to the GitHub release

### Manual release

Windows PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File package-release.ps1
```

Mac/Linux:

```bash
chmod +x package-release.sh
./package-release.sh
```

## Project Structure

```
lanes-measure-templates/
├── module.json
├── README.md
├── package-release.ps1
├── package-release.sh
├── scripts/
│   ├── main.js
│   ├── settings.js
│   └── shared.js
└── styles/
    └── styles.css
```

## Next Implementation Areas

- measured template preset storage
- template creation UI hooks
- per-user or per-world configuration settings
- styling for any custom controls or dialogs

## License

MIT License - See LICENSE file for details.
