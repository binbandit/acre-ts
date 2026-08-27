import test from "node:test";
import assert from "node:assert/strict";
import { escapeMarkup, renderMarkup, stripMarkup } from "../dist/ui/markup.js";

test("semantic markup preserves nested styles and strips cleanly", () => {
  const input = "<bold>outer <green>inner</green> outer</bold>";
  const rendered = renderMarkup(input, { color: true, plain: false });
  assert.match(rendered, /\u001b\[1mouter \u001b\[32minner\u001b\[0m\u001b\[1m outer\u001b\[0m/);
  assert.equal(stripMarkup(input), "outer inner outer");
});

test("user-controlled values cannot inject markup or terminal controls", () => {
  assert.equal(escapeMarkup("feature/<red>bad</red>&\u001b[2J"), "feature/‹red›bad‹/red›&\\x1b[2J");
});
