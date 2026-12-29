import { createRequire } from "node:module";
import assert from "node:assert/strict";

export async function enableChecks(page) {
  await page.addInitScript({ path: createRequire(import.meta.url).resolve("axe-core/axe.min.js") });
}

export async function checkPage(page, name) {
  const violations = await page.evaluate(async () => {
    const { violations } = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"] },
    });
    return violations.map(v => [v.id, v.nodes.slice(0, 3).map(n => [n.html.slice(0,140),n.failureSummary])]);
  });
  if (violations.length) console.error(name, JSON.stringify(violations));
  console.log(name, violations.length, "axe violations");
  return violations;
}

export function verifyChecks(results) {
  assert.equal(results.flat().length, 0, "Accessibility violations detected");
}
