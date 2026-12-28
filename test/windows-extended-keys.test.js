const { test } = require("node:test");
const assert = require("node:assert/strict");

// Load the Windows driver against a recording user32.dll. Each test file runs
// in its own process, so the platform override stays here.
Object.defineProperty(process, "platform", { value: "win32" });
const sent = [];
const user32 = {
  func: (signature) =>
    signature.includes("SendInput")
      ? (count, input) => {
          sent.push(Buffer.from(input));
          return count;
        }
      : () => 1,
};
const koffi = require.resolve("koffi");
require.cache[koffi] = {
  id: koffi,
  filename: koffi,
  loaded: true,
  exports: { load: () => user32 },
};
const driver = require("../app/native");
test("mouse sends complete click pairs, verified coordinates and signed wheel deltas", () => {
  assert.throws(() => driver.click({}, "left", 1, { x: 1, y: 0 }), /off target/);
  assert.equal(sent.length, 0);
  driver.click({}, "left", 2, { x: 0, y: 0 });
  const double = sent.shift();
  assert.equal(double.length, 160);
  assert.deepEqual([0,1,2,3].map(i => double.readUInt32LE(40*i+20)), [2,4,2,4]);
  driver.click({}, "right", 1);
  const right = sent.shift();
  assert.deepEqual([right.readUInt32LE(20), right.readUInt32LE(60)], [8,16]);
  driver.scroll(120);
  const wheel = sent.shift();
  assert.equal(wheel.readUInt32LE(20), 2048);
  assert.equal(wheel.readInt32LE(16), -120);
});
const events = () =>
  sent
    .splice(0)
    .map((b) => ({ vk: b.readUInt16LE(8), flags: b.readUInt32LE(12) }));

test("Windows marks navigation keys as extended so Shift survives Num Lock", () => {
  driver.press("shift+home");
  assert.deepEqual(events(), [
    { vk: 16, flags: 0 },
    { vk: 36, flags: 1 },
    { vk: 36, flags: 3 },
    { vk: 16, flags: 2 },
  ]);
  driver.press("ctrl+shift+left");
  assert.deepEqual(events(), [
    { vk: 17, flags: 0 },
    { vk: 16, flags: 0 },
    { vk: 37, flags: 1 },
    { vk: 37, flags: 3 },
    { vk: 16, flags: 2 },
    { vk: 17, flags: 2 },
  ]);
  const navigation = {
    pageup: 33,
    pagedown: 34,
    end: 35,
    home: 36,
    left: 37,
    up: 38,
    right: 39,
    down: 40,
    delete: 46,
  };
  for (const [name, vk] of Object.entries(navigation)) {
    driver.press(name);
    assert.deepEqual(events(), [
      { vk, flags: 1 },
      { vk, flags: 3 },
    ]);
  }
  // Main keyboard keys and typed text keep their existing flags.
  for (const [name, vk] of [
    ["enter", 13],
    ["a", 65],
  ]) {
    driver.press(name);
    assert.deepEqual(events(), [
      { vk, flags: 0 },
      { vk, flags: 2 },
    ]);
  }
  driver.type("!%&'(");
  for (const { vk, flags } of events())
    assert.ok(vk === 0 && (flags === 4 || flags === 6));
});
