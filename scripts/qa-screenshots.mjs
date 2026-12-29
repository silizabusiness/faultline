import fs from "node:fs";
import path from "node:path";

const URL = process.env.QA_URL || "http://127.0.0.1:4173";
const CDP_PORT = process.env.CDP_PORT || "9229";
const OUT_DIR = path.resolve("screenshots/pro");
fs.mkdirSync(OUT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900, mobile: false },
  { name: "390x844", width: 390, height: 844, mobile: true },
  { name: "360x800", width: 360, height: 800, mobile: true },
  { name: "844x390", width: 844, height: 390, mobile: true },
];

const VIEWS = [
  { key: "sim", desktopLabel: "Live Simulation", mobileLabel: "Sim" },
  { key: "map", desktopLabel: "Service Map", mobileLabel: "Map" },
  { key: "scenarios", desktopLabel: "Scenarios", mobileLabel: "Scenarios" },
  { key: "report", desktopLabel: "Incident Report", mobileLabel: "Report" },
  { key: "history", desktopLabel: "Run History", mobileLabel: "History" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
const target = targets.find((t) => t.type === "page");
if (!target) throw new Error("No Chrome page target found");

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener("open", res);
  ws.addEventListener("error", rej);
});

let nextId = 1;
const pending = new Map();
const report = { consoleErrors: [], pageErrors: [], overflowIssues: [], shots: [] };
let currentTag = "init";

ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) rej(new Error(msg.error.message));
    else res(msg.result);
  } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
    const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
    report.consoleErrors.push(`[${currentTag}] ${text}`);
  } else if (msg.method === "Runtime.exceptionThrown") {
    const text = msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || "Exception";
    report.pageErrors.push(`[${currentTag}] ${text}`);
  }
});

const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const id = nextId++;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });

const evalJs = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  return r?.result?.value;
};

await send("Page.enable");
await send("Runtime.enable");

for (const vp of VIEWPORTS) {
  currentTag = vp.name;
  await send("Emulation.setDeviceMetricsOverride", {
    width: vp.width,
    height: vp.height,
    deviceScaleFactor: 1,
    mobile: vp.mobile,
  });
  await send("Page.navigate", { url: URL });
  await sleep(1000);

  // On 1440x900, run a real 14s outage simulation so Live Sim, Report, and History show live outage data!
  if (vp.name === "1440x900") {
    await evalJs(`(() => {
      const btn = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("Simulate 14s Outage"));
      if (btn) btn.click();
    })()`);
    await sleep(4600);
  }

  for (const v of VIEWS) {
    currentTag = `${vp.name}/${v.key}`;
    const navAttr = vp.mobile ? "Mobile navigation" : "Main navigation";
    const label = vp.mobile ? v.mobileLabel : v.desktopLabel;
    const clicked = await evalJs(`(() => {
      const nav = document.querySelector('nav[aria-label="${navAttr}"]');
      if (!nav) return false;
      const btn = [...nav.querySelectorAll("button")].find(b => b.textContent?.includes("${label}"));
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    if (!clicked) {
      report.pageErrors.push(`[${currentTag}] Could not click nav button ${label}`);
    }
    await sleep(300);

    // Scroll back to top before capturing
    await evalJs("window.scrollTo(0, 0)");
    await sleep(120);

    const dims = await evalJs(`({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight
    })`);
    if (dims && dims.scrollWidth > dims.innerWidth + 2) {
      report.overflowIssues.push(`[${currentTag}] scrollWidth=${dims.scrollWidth} > innerWidth=${dims.innerWidth}`);
    }

    const { data } = await send("Page.captureScreenshot", { format: "png" });
    const file = path.join(OUT_DIR, `${v.key}-${vp.name}.png`);
    fs.writeFileSync(file, Buffer.from(data, "base64"));
    report.shots.push(file);
  }
}

ws.close();
console.log(JSON.stringify(report, null, 2));
if (report.consoleErrors.length > 0 || report.pageErrors.length > 0 || report.overflowIssues.length > 0) {
  process.exitCode = 1;
}
