import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

// Exercise the component's actual native keydown callback without a browser.
// Rendered focus traversal, Escape and focus return remain covered by e2e/public.spec.ts.
const source = ts.createSourceFile("mobile-navigation.tsx", readFileSync(new URL("../components/site/mobile-navigation.tsx", import.meta.url), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let callback;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === "onKeyDown") callback = node.initializer;
  ts.forEachChild(node, visit);
}
visit(source);
assert.ok(callback, "The mobile modal has an explicit keyboard boundary handler");
const { outputText } = ts.transpileModule(`module.exports = ${callback.getText(source)};`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
});

function menu(specs) {
  const document = { activeElement: null };
  const controls = specs.map(spec => ({
    tabIndex: 0, visibility: "visible", ...spec,
    matches() { return Boolean(this.disabled); },
    closest() { return this.hiddenAncestor || this.inertAncestor ? {} : null; },
    getClientRects() { return this.displayNone ? [] : [{}]; },
    focus() { document.activeElement = this; },
  }));
  const panel = {
    querySelectorAll() { return controls; },
    contains(element) { return element === this || controls.includes(element); },
    focus() { document.activeElement = this; },
  };
  const module = { exports: {} };
  new Function("module", "panel", "document", "getComputedStyle", outputText)(module, panel, document, element => ({ visibility: element.visibility }));
  function press(options = {}) {
    const event = { key: "Tab", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, ...options };
    module.exports(event);
    return event;
  }
  return { document, controls, panel, press };
}

test("mobile modal wraps forward and reverse Tab boundaries", () => {
  const { document, controls, press } = menu([{ name: "home" }, { name: "close" }, { name: "theme" }]);
  controls[2].focus();
  assert.equal(press().defaultPrevented, true);
  assert.equal(document.activeElement, controls[0]);
  assert.equal(press({ shiftKey: true }).defaultPrevented, true);
  assert.equal(document.activeElement, controls[2]);
});

test("interior Tab, Escape and browser shortcuts retain native behavior", () => {
  const { document, controls, press } = menu([{}, {}, {}]);
  controls[1].focus();
  assert.equal(press().defaultPrevented, false);
  assert.equal(press({ shiftKey: true }).defaultPrevented, false);
  controls[2].focus();
  for (const options of [{ key: "Escape" }, { altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
    assert.equal(press(options).defaultPrevented, false);
    assert.equal(document.activeElement, controls[2]);
  }
});

test("boundaries skip disabled, hidden, inert and negative-tabindex controls and update dynamically", () => {
  const { document, controls, press } = menu([
    { disabled: true }, { hiddenAncestor: true }, { inertAncestor: true }, { tabIndex: -1 },
    { displayNone: true }, { visibility: "hidden" }, { name: "first" }, { name: "last" }, { disabled: true },
  ]);
  controls[7].focus();
  assert.equal(press().defaultPrevented, true);
  assert.equal(document.activeElement, controls[6]);
  assert.equal(press({ shiftKey: true }).defaultPrevented, true);
  assert.equal(document.activeElement, controls[7]);
  // When a control becomes unavailable, recompute the boundary rather than
  // focusing a stale cached last element. A single remaining control loops to itself.
  controls[7].displayNone = true;
  controls[6].focus();
  assert.equal(press().defaultPrevented, true);
  assert.equal(document.activeElement, controls[6]);
  assert.equal(press({ shiftKey: true }).defaultPrevented, true);
  assert.equal(document.activeElement, controls[6]);
});

test("focus on the dialog, outside it, or with no available controls stays contained", () => {
  const { document, controls, panel, press } = menu([{}, {}]);
  panel.focus();
  assert.equal(press().defaultPrevented, true);
  assert.equal(document.activeElement, controls[0]);
  panel.focus();
  assert.equal(press({ shiftKey: true }).defaultPrevented, true);
  assert.equal(document.activeElement, controls[1]);
  document.activeElement = {};
  assert.equal(press().defaultPrevented, true);
  assert.equal(document.activeElement, controls[0]);
  const empty = menu([]);
  assert.equal(empty.press().defaultPrevented, true);
  assert.equal(empty.document.activeElement, empty.panel);
});
