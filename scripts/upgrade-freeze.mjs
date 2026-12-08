// Friert den Stand einer Version für den Upgrade-Test ein: npm run upgrade:freeze -- <version> [--replace]
// Der Stand wird aus dem aktuellen Code erzeugt (src/server/upgrade/freeze.test.ts), also nur auf dem Commit des Release-Tags.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const [version, ...rest] = process.argv.slice(2);
const fehler = (text) => {
  console.error(`upgrade:freeze: ${text}`);
  process.exit(1);
};
if (!version || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version) || rest.some((a) => a !== "--replace")) fehler("usage: npm run upgrade:freeze -- <version> [--replace]");
const aktuell = JSON.parse(readFileSync("package.json", "utf8")).version;
if (version !== aktuell) fehler(`version ${version} is not the version in package.json (${aktuell}); freeze from the code of that release`);

const r = spawnSync("npx", ["vitest", "run", "src/server/upgrade/freeze.test.ts"], {
  stdio: "inherit",
  env: { ...process.env, FOYER_FREEZE: version, FOYER_FREEZE_REPLACE: rest.includes("--replace") ? "1" : "" },
});
if (r.status === 0) console.log(`Frozen src/server/upgrade/${version}/ (stand.sql, soll.json, foyer.yaml, umgebung.txt). Review the files and commit them.`);
process.exit(r.status ?? 1);
