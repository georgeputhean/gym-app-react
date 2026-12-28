// Turns static/ into www/, the copy that goes inside the iPhone app: same code, but the
// libraries and fonts are bundled and the JSX is compiled ahead of time. The website doesn't use this.
import { build, transform } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const out = "www";
await rm(out, { recursive: true, force: true });
await mkdir(out);

const common = { bundle: true, minify: true, format: "iife", target: "safari15", define: { "process.env.NODE_ENV": '"production"' }, legalComments: "none" };
await build({ ...common, entryPoints: { vendor: "native/vendor.js", bridge: "native/bridge.js" }, outdir: out, loader: { ".woff2": "file", ".woff": "empty" } });
for (const f of ["insights.js", "plan-template.js", "sync.js", "cloud.js", "icon-192.png"]) await cp("static/" + f, `${out}/${f}`);

let html = await readFile("static/index.html", "utf8");
function replace(pattern, value, what) {
  if (!pattern.test(html)) throw new Error("static/index.html changed: couldn't find " + what);
  html = html.replace(pattern, () => value);
}
const source = /<script type="text\/jsx-manual" id="app-source">([\s\S]*?)<\/script>/;
const app = await transform(html.match(source)[1], { loader: "jsx", format: "iife", target: "safari15", minifySyntax: true });
await writeFile(`${out}/app.js`, app.code);

const smoke = process.env.SMOKE === "1";
if (smoke) await cp("native/smoke.js", `${out}/smoke.js`);
await cp("native/app.css", `${out}/app.css`);
replace(source, '<script src="app.js"></script>' + (smoke ? '\n<script src="smoke.js"></script>' : ""), "the app source");
replace(/<script>\s*var src = [\s\S]*?<\/script>/, "", "the Babel loader");
replace(/<link rel="manifest"[^>]*>\s*/, "", "the manifest link");
replace(/<link rel="preconnect"[^>]*>\s*<link href="https:\/\/fonts[^>]*>/, '<link rel="stylesheet" href="vendor.css" />', "the font links");
replace(/(<script [^>]*src="https:[^>]*><\/script>\s*)+/, '<script src="vendor.js"></script>\n<script src="bridge.js"></script>\n', "the CDN scripts");
replace(/content="width=device-width/, 'content="viewport-fit=cover, width=device-width', "the viewport tag");
replace(/<\/head>/, '<link rel="stylesheet" href="app.css" />\n</head>', "the head");
if (/(?:src|href)="https?:/.test(html)) throw new Error("The app would still load something from the internet.");
await writeFile(`${out}/index.html`, html);
console.log("Built www/" + (smoke ? " with smoke checks" : ""));
