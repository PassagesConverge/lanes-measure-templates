import { build } from "esbuild";

await build({
    entryPoints: ["src/main.ts"],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    legalComments: "none",
    outfile: "dist/lanes-measure-templates.js"
});