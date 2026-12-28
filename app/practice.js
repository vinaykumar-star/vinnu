const canvas = document.querySelector("canvas"),
  ctx = canvas.getContext("2d"),
  command = document.getElementById("command");
ctx.scale(2, 2);
const titles = [
  "Trip ideas",
  "Field notes",
  "Reading list",
  "Design review",
  "Recipes",
  "Weekend plans",
];
const hints = [
  "Look up the train timetable.",
  "Observe the weather.",
  "Find a quiet place.",
  "Review the first draft.",
  "Try a seasonal ingredient.",
  "Meet at the park.",
];
let state, historyStack;
function rect(x, y, w, h, c, r = 12) {
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function label(s, x, y, size = 17, color = "#263247", bold = false) {
  ctx.fillStyle = color;
  ctx.font = (bold ? "600 " : "") + size + "px system-ui";
  ctx.fillText(s, x, y);
}
function draw(message) {
  ctx.clearRect(0, 0, 720, 254);
  rect(0, 0, 233, 254, "#f9fafc", 0);
  label("NOTEBOOK", 24, 33, 13, "#5a6578", true);
  for (let i = 0; i < 3; i++) {
    const n = state.offset + i,
      y = 50 + i * 62;
    rect(13, y, 207, 53, n === state.selected ? "#e2edff" : "#f1f4f7");
    if (state.numbers) {
      rect(24, y + 12, 28, 28, "#1b4691", 14);
      label(String(i + 1), 33, y + 32, 16, "white", true);
    }
    label(
      titles[n],
      state.numbers ? 62 : 26,
      y + 32,
      17,
      "#1c385c",
      n === state.selected,
    );
  }
  label(titles[state.selected], 265, 51, 26, "#18243b", true);
  label(hints[state.selected], 265, 88, 18);
  rect(259, 112, 433, 99, "#f6f8fc");
  label("DRAFT", 275, 139, 12, "#61718b", true);
  const draft = state.drafts[state.selected];
  ctx.save();
  ctx.beginPath();
  ctx.rect(273, 146, 404, 58);
  ctx.clip();
  label(
    draft || "Type a note here…",
    275,
    175,
    19,
    draft ? "#173768" : "#66748b",
  );
  ctx.restore();
  label("Page " + (state.offset / 3 + 1) + " of 2", 24, 246, 12);
  document.getElementById("result").textContent = message;
}
function reset() {
  state = { selected: 0, offset: 0, numbers: false, drafts: Array(6).fill("") };
  historyStack = [];
  draw("Try “show numbers”, then “click 2” to select the second note.");
}
function run(raw) {
  const text = raw.trim(),
    q = text.toLowerCase();
  if (q === "undo") {
    if (!historyStack.length) return draw("There is nothing to undo.");
    state = historyStack.pop();
    return draw("Undid the last command.");
  }
  const previous = structuredClone(state);
  let message;
  if (q === "show numbers" || q === "hide numbers") {
    state.numbers = q.startsWith("show");
    message = state.numbers ? "Choose a numbered note." : "Numbers hidden.";
  } else if (/^click [123]$/.test(q)) {
    if (!state.numbers) return draw("Run “show numbers” first.");
    state.selected = state.offset + Number(q.at(-1)) - 1;
    state.numbers = false;
    message = "Opened " + titles[state.selected] + ". Try “type Blue sky”.";
  } else if (/^type .+/i.test(text)) {
    state.drafts[state.selected] = text.slice(5);
    message = "Updated the draft in " + titles[state.selected] + ".";
  } else if (/^scroll (up|down)$/.test(q)) {
    state.offset = q.endsWith("down") ? 3 : 0;
    state.selected = state.offset;
    message =
      "Showing notes " + (state.offset + 1) + " to " + (state.offset + 3) + ".";
  } else
    return draw("Unknown practice command. Choose one of the examples below.");
  historyStack.push(previous);
  if (historyStack.length > 30) historyStack.shift();
  draw(message);
}
document.querySelector("form").onsubmit = (e) => {
  e.preventDefault();
  run(command.value);
  command.value = "";
  command.focus();
};
for (const button of document.querySelectorAll("#choices button"))
  button.onclick = () => run(button.textContent);
canvas.onclick = (e) => {
  const r = canvas.getBoundingClientRect(),
    x = ((e.clientX - r.left) * 720) / r.width,
    y = ((e.clientY - r.top) * 254) / r.height - 50;
  if (x >= 13 && x <= 220 && y >= 0 && y < 186 && y % 62 <= 53) {
    if (!state.numbers) run("show numbers");
    run("click " + (Math.floor(y / 62) + 1));
  }
};
document.getElementById("reset").onclick = reset;
reset();
