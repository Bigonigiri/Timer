"use strict";
const get = id => document.getElementById(id);
const cube = get("cube");
const pad = get("pad");
const digits = get("digits");
const dialog = document.querySelector("dialog");
const canvas = document.querySelector("canvas");
const touch = matchMedia("(pointer: coarse)").matches;
const key = touch ? "画面" : "<kbd>Space</kbd>";
const defaults = ["3×3", "2×2", "4×4", "5×5", "6×6", "7×7", "ピラミンクス", "メガミンクス", "スキューブ", "スクエア1"];
const prefix = "cubeTimer.v1.";
let records = [];
let phase = "idle";
let source, pressed, started, readyTimer, frame, deleting;

function fail() {
  get("error").hidden = false;
  get("error").textContent = "保存先にアクセスできません。ブラウザの保存設定と空き容量を確認してください。";
}
function read(name, fallback) {
  try {
    return JSON.parse(localStorage.getItem(prefix + name)) ?? fallback;
  } catch {
    fail();
    return fallback;
  }
}
function save(name, value) {
  try {
    localStorage.setItem(prefix + name, JSON.stringify(value));
    return true;
  } catch {
    fail();
    return false;
  }
}
const names = read("names", defaults);
for (const name of names) cube.add(new Option(name, name));
const last = read("selected", defaults[0]);
if (names.includes(last)) cube.value = last;
const recordKey = () => "times." + cube.value;
function format(ms) {
  if (ms < 60000) return (ms / 1000).toFixed(3);
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor(ms / 1000) % 60;
  const hundredths = Math.floor(ms / 10) % 100;
  return [minutes, seconds, hundredths].map(n => String(n).padStart(2, "0")).join(":");
}

function withUnit(ms) {
  return format(ms) + (ms < 60000 ? "秒" : "");
}

function display(ms) {
  const value = format(ms).padStart(6, "0");
  if (digits.childElementCount !== value.length) {
    digits.replaceChildren(...Array.from(value, character => {
      const cell = document.createElement("span");
      if (character === "." || character === ":") cell.className = "separator";
      return cell;
    }));
  }
  for (let i = 0; i < value.length; i++) {
    const cell = digits.children[i];
    if (cell.textContent !== value[i]) cell.textContent = value[i];
  }
}
function state(next, status, hint) {
  phase = next;
  pad.className = next;
  get("status").textContent = status;
  get("hint").innerHTML = hint;
  cube.disabled = get("add").disabled = next !== "idle";
  get("history").inert = next !== "idle";
}
function idle() {
  display(records.at(-1)?.ms ?? 0);
  state("idle", records.length ? "計測完了" : "待機中", key + "を1秒長押ししてスタート");
}
function press(input, now) {
  if (dialog.open) return;
  if (phase === "run") {
    cancelAnimationFrame(frame);
    records.push({ms: Math.round(now - started), date: Date.now()});
    save(recordKey(), records);
    render();
  } else if (phase === "idle") {
    source = input;
    pressed = now;
    display(0);
    state("hold", "準備中", "そのまま長押し");
    readyTimer = setTimeout(() => state("hold", "準備完了", "離してスタート"), 1000);
  }
}
function tick() {
  display(Math.max(0, Math.floor(performance.now() - started)));
  frame = requestAnimationFrame(tick);
}
function release(input, now) {
  if (phase !== "hold" || input !== source) return;
  clearTimeout(readyTimer);
  if (now - pressed < 1000) return idle();
  started = now;
  state("run", "計測中", key + (touch ? "をタップしてストップ" : "でストップ"));
  tick();
}
function abortHold() {
  if (phase === "hold") {
    clearTimeout(readyTimer);
    idle();
  }
}
window.addEventListener("blur", abortHold);
window.addEventListener("keydown", event => {
  if (dialog.open || event.code !== "Space" || event.altKey || event.ctrlKey || event.metaKey) return;
  if (phase === "idle" && event.target.closest("button, select, input")) return;
  event.preventDefault();
  if (!event.repeat) press("keyboard", event.timeStamp);
});
window.addEventListener("keyup", event => {
  if (event.code === "Space") release("keyboard", event.timeStamp);
});
pad.onpointerdown = event => {
  if (!event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  pad.focus({preventScroll:true});
  pad.setPointerCapture(event.pointerId);
  press(event.pointerId, event.timeStamp);
};
pad.onpointerup = event => release(event.pointerId, event.timeStamp);
pad.onpointercancel = event => {
  if (event.pointerId === source) abortHold();
};
pad.oncontextmenu = event => event.preventDefault();

function render() {
  idle();
  get("best").textContent = records.length ? format(records.reduce((min, r) => Math.min(min, r.ms), Infinity)) : "—";
  for (const n of [5,10,20]) {
    const target = get("avg" + n);
    target.classList.toggle("pending", records.length < n);
    target.textContent = records.length < n ? "あと" + (n - records.length) + "回"
      : format(Math.round(records.slice(-n).reduce((sum, r) => sum + r.ms, 0) / n));
  }
  get("count").textContent = records.length + "回";
  const list = get("history");
  list.replaceChildren();
  if (!records.length) list.innerHTML = '<div class="blank"><img src="icons/timer.svg" alt="">まだ記録がありません</div>';
  for (let i = records.length - 1; i >= 0; i--) {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = '<b></b><time></time><button title="削除"><img src="icons/trash-can.svg" alt="削除"></button>';
    row.querySelector("b").textContent = format(records[i].ms);
    row.querySelector("time").textContent = new Date(records[i].date).toLocaleString("ja-JP");
    row.querySelector("button").onclick = () => openDialog(i);
    list.append(row);
  }
  list.scrollTop = 0;
  draw();
}
function loadCube() {
  records = read(recordKey(), []);
  render();
}
cube.onchange = () => {
  save("selected", cube.value);
  cube.blur();
  loadCube();
};
function openDialog(index) {
  if (phase !== "idle") return;
  deleting = index;
  const remove = index !== undefined;
  get("title").textContent = remove ? "記録を削除" : "キューブを追加";
  get("detail").textContent = remove ? cube.value + " の " + withUnit(records[index].ms) + " の記録を削除しますか？" : "キューブ名";
  get("name").hidden = remove;
  get("name").value = get("warning").textContent = "";
  get("confirm").kind = remove ? "danger" : "primary";
  get("confirm").textContent = remove ? "削除" : "追加";
  dialog.showModal();
}
get("add").onclick = () => openDialog();
get("cancel").onclick = () => dialog.close();
dialog.onclose = () => pad.focus({preventScroll:true});
get("name").onkeydown = event => {
  if (event.key === "Enter" && !event.isComposing) get("confirm").click();
};
get("confirm").onclick = () => {
  if (deleting !== undefined) {
    const remaining = records.filter((_, index) => index !== deleting);
    if (save(recordKey(), remaining)) {
      records = remaining;
      render();
    }
  } else {
    const name = get("name").value.trim();
    if (!name || names.includes(name)) {
      get("warning").textContent = name ? "登録済みの名前です" : "名前を入力してください";
      return;
    }
    if (save("names", [...names, name])) {
      names.push(name);
      cube.add(new Option(name, name, false, true));
      cube.onchange();
    }
  }
  dialog.close();
};

function draw() {
  const data = records.slice(-Number(get("range").value));
  get("empty").hidden = data.length > 0;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = w * devicePixelRatio;
  canvas.height = h * devicePixelRatio;
  const ctx = canvas.getContext("2d");
  ctx.scale(devicePixelRatio,devicePixelRatio);
  const high = data.reduce((max,r) => Math.max(max,r.ms),0);
  const low = data.reduce((min,r) => Math.min(min,r.ms),high);
  const rawStep = Math.max(high >= 60000 ? 10 : 1, (high-low)/3);
  const unit = 10 ** Math.floor(Math.log10(rawStep));
  const step = unit * [1,2,5,10].find(n => n*unit >= rawStep);
  const base = Math.max(0, Math.round(((high+low)/2 - 2*step)/step)*step);
  ctx.font = "12px Segoe UI";
  const labels = Array.from({length:5}, (_,i) => withUnit(base+(4-i)*step));
  const left = data.length ? Math.max(...labels.map(label => ctx.measureText(label).width)) + 10 : 0;
  const width = w-left-16, height = h-58;
  ctx.fillStyle = "#525252";
  for (let i=0; i<=4; i++) {
    const y = 12 + height*i/4;
    ctx.fillStyle = "#e0e0e0";
    ctx.fillRect(left,y,width,1);
    ctx.fillStyle = "#525252";
    if (data.length) ctx.fillText(labels[i],0,y+4);
  }
  const points = data.map((r,i) => [
    left + (data.length===1 ? width/2 : width*i/(data.length-1)),
    12 + height*(1-(r.ms-base)/(4*step))
  ]);
  ctx.strokeStyle = "#0f62fe";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.textAlign = "center";
  const interval = Math.max(1,Math.ceil(data.length * 48 / width));
  points.forEach(([x,y],i) => {
    ctx.lineTo(x,y);
    if ((data.length-1-i)%interval===0) ctx.fillText("#"+(records.length-data.length+i+1),x,h-22);
  });
  ctx.stroke();
  ctx.fillStyle = "#0f62fe";
  if (points.length < width/7) for (const [x,y] of points) {
    ctx.beginPath();
    ctx.arc(x,y,3.5,0,2*Math.PI);
    ctx.fill();
  }
}
get("range").onchange = event => { draw(); event.target.blur(); };
new ResizeObserver(draw).observe(canvas);
get("expand").hidden = !document.fullscreenEnabled;
get("expand").onclick = () => {
  get("expand").blur();
  if (document.fullscreenElement) document.exitFullscreen();
  else get("panel").requestFullscreen();
};
document.onfullscreenchange = () => {
  const full = !!document.fullscreenElement;
  const icon = get("expand").firstElementChild;
  icon.src = full ? "icons/shrink-screen.svg" : "icons/expand-screen.svg";
  icon.alt = get("expand").title = full ? "全画面を終了" : "全画面";
};
loadCube();
