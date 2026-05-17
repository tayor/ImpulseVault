import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

await mkdir("dist", { recursive: true });
await cp("manifest.json", "dist/manifest.json");
await cp("src/icons", "dist/icons", { recursive: true, force: true });
for (const page of ["popup", "dashboard", "onboarding", "settings"]) {
  await cp(`dist/src/${page}.html`, `dist/${page}.html`);
  const html = await readFile(`dist/${page}.html`, "utf8");
  await writeFile(`dist/${page}.html`, html.replaceAll('="/assets/', '="./assets/'));
}
await rm("dist/src", { recursive: true, force: true });
