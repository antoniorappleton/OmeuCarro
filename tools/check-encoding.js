// Falha se encontrar texto com codificação estragada (UTF-8 lido como Windows-1252),
// por exemplo "NÃ£o", "âœ…" ou "ðŸ””", ou caracteres perdidos (�).
// Uso: node tools/check-encoding.js
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const dirs = ["public", "functions", "tests", "tools", "docs"];
const exts = new Set([".html", ".js", ".mjs", ".css", ".json", ".md", ".rules"]);
const skip = new Set(["node_modules", ".git", "archive"]);

// Sequências que só aparecem em mojibake (nunca em português correto)
const bad = /Ã[\u0080-\u00BF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013-\u2122]|â€|âœ|ðŸ|í[\u0080-\u009F‡ƒ£“•‚´]|\uFFFD|←’/;

const problems = [];

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (exts.has(path.extname(e.name)) && !e.name.endsWith("-lock.json") && p !== __filename) {
      fs.readFileSync(p, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (bad.test(line)) problems.push(`${path.relative(root, p)}:${i + 1}: ${line.trim().slice(0, 100)}`);
        });
    }
  }
}

for (const d of dirs) {
  const full = path.join(root, d);
  if (fs.existsSync(full)) walk(full);
}

if (problems.length) {
  console.error(`Texto com codificação estragada (${problems.length}):\n` + problems.join("\n"));
  process.exit(1);
}
console.log("Codificação OK.");
