import { readFile, stat } from "node:fs/promises";
import { spawn } from "node:child_process";

const requiredFiles = [
  "dist/manifest.json",
  "dist/popup.html",
  "dist/dashboard.html",
  "dist/onboarding.html",
  "dist/settings.html",
  "dist/assets/background.js",
  "dist/assets/content.js",
  "dist/assets/popup.js",
  "dist/assets/dashboard.js",
  "dist/assets/onboarding.js",
  "dist/assets/settings.js",
  "dist/icons/icon16.png",
  "dist/icons/icon32.png",
  "dist/icons/icon48.png",
  "dist/icons/icon128.png",
  "release/impulsevault-extension.zip",
  "site/index.html",
  "site/privacy.html",
  "chrome-store/listing.md",
  "chrome-store/permissions-justification.md",
  "chrome-store/privacy-policy.md",
  "chrome-store/review-notes.md",
  "chrome-store/submission-checklist.md",
  "chrome-store/assets/promo-small-440x280.png",
  "chrome-store/assets/promo-marquee-1400x560.png"
];

for (const file of requiredFiles) await stat(file);
for (const file of [
  "chrome-store/assets/screenshots/01-onboarding-1280x800.png",
  "chrome-store/assets/screenshots/02-popup-1280x800.png",
  "chrome-store/assets/screenshots/03-interception-modal-1280x800.png",
  "chrome-store/assets/screenshots/04-dashboard-1280x800.png",
  "chrome-store/assets/screenshots/05-settings-data-1280x800.png"
]) await stat(file);

const manifest = JSON.parse(await readFile("dist/manifest.json", "utf8"));
assert(manifest.manifest_version === 3, "manifest must be MV3");
assert(manifest.name === "ImpulseVault", "manifest name mismatch");
assert(manifest.action.default_popup === "popup.html", "popup path mismatch");
assert(manifest.options_page === "dashboard.html", "dashboard path mismatch");
assert(manifest.background.service_worker === "assets/background.js", "background worker path mismatch");
assert(!manifest.permissions.includes("tabs"), "tabs permission should not be requested");
assert(!manifest.permissions.includes("downloads"), "downloads permission should not be requested");
assert(!JSON.stringify(manifest.host_permissions).includes("<all_urls>"), "broad all_urls host permission is not allowed");
assert(manifest.host_permissions.length === 6, "expected six supported retailer host permissions");

const builtText = await Promise.all(["dist/assets/background.js", "dist/assets/content.js", "dist/assets/popup.js", "dist/assets/dashboard.js", "dist/assets/settings.js"].map((file) => readFile(file, "utf8")));
const bundle = builtText.join("\n");
const contentScript = await readFile("dist/assets/content.js", "utf8");
assert(!/^\s*import\s|\bfrom"\.\//.test(contentScript), "content script must be self-contained and must not import chunks");
assert(!/https:\/\/(www\.)?google-analytics|segment\.com|amplitude\.com|mixpanel\.com|telemetry/i.test(bundle), "bundle contains telemetry-like endpoint");
assert(!/affiliate|cashback|coupon/i.test(bundle), "bundle contains prohibited commerce incentive language");

assertPng("dist/icons/icon128.png", 128, 128);
assertPng("chrome-store/assets/promo-small-440x280.png", 440, 280);
assertPng("chrome-store/assets/promo-marquee-1400x560.png", 1400, 560);
assertPng("chrome-store/assets/screenshots/01-onboarding-1280x800.png", 1280, 800);

const zipList = await run("unzip", ["-l", "release/impulsevault-extension.zip"]);
for (const file of ["manifest.json", "popup.html", "dashboard.html", "onboarding.html", "settings.html", "assets/background.js", "assets/content.js", "icons/icon128.png"]) {
  assert(zipList.includes(file), `package missing ${file}`);
}
for (const page of ["dist/popup.html", "dist/dashboard.html", "dist/onboarding.html", "dist/settings.html"]) {
  const html = await readFile(page, "utf8");
  assert(!html.includes('="/assets/'), `${page} contains absolute extension asset URL`);
}

console.log("Build verification passed: manifest, permissions, pages, icons, store assets, site files, and package contents are consistent.");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function assertPng(file, width, height) {
  const buffer = await readFile(file);
  assert(buffer.slice(1, 4).toString("ascii") === "PNG", `${file} is not a PNG`);
  assert(buffer.readUInt32BE(16) === width && buffer.readUInt32BE(20) === height, `${file} dimensions mismatch`);
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve(stdout) : reject(new Error(stderr || `${command} exited ${code}`))));
  });
}
