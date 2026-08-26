import test from "node:test";
import assert from "node:assert/strict";
import { escapeMarkup, renderMarkup, stripMarkup } from "../../src/ui/markup.js";
test("semantic output markup renders nested ANSI and resets correctly", () => {
    const rendered = renderMarkup("Welcome <bold><blue>home!</blue></bold>", {
        enabled: true,
        color: true,
        attributes: true,
        plain: false,
    });
    assert.match(rendered, /\u001b\[1m/);
    assert.match(rendered, /\u001b\[34m/);
    assert.equal(stripMarkup("Welcome <bold><blue>home!</blue></bold>"), "Welcome home!");
});
test("plain output strips markup and replaces decorative symbols", () => {
    assert.equal(renderMarkup("<green>→</green> done · ✓", {
        enabled: false,
        color: false,
        attributes: false,
        plain: true,
    }), "-> done - OK");
});
test("user data can never become presentation markup", () => {
    const escaped = escapeMarkup("<red>branch</red> & more");
    assert.equal(escaped, "&lt;red&gt;branch&lt;/red&gt; &amp; more");
    assert.equal(stripMarkup(escaped), "<red>branch</red> & more");
});
//# sourceMappingURL=markup.test.js.map