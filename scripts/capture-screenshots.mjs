import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const chrome = await findChrome();
if (!chrome) {
  console.warn("Chrome not found; keeping generated placeholder store screenshots.");
  process.exit(0);
}
const promoIconUrl = `file://${resolve("src/icons/icon128.png")}`;

await mkdir("chrome-store/source", { recursive: true });
await mkdir("chrome-store/assets/screenshots", { recursive: true });
await writeFile("chrome-store/source/interception-preview.html", interceptionPreview());
const promoDir = await mkdtemp(join(tmpdir(), "impulsevault-promo-"));
const promoSmallPath = join(promoDir, "promo-small.html");
const promoMarqueePath = join(promoDir, "promo-marquee.html");
await writeFile(promoSmallPath, promoSmall());
await writeFile(promoMarqueePath, promoMarquee());

const shots = [
  [promoSmallPath, "chrome-store/assets/promo-small-440x280.png", "440,280"],
  [promoMarqueePath, "chrome-store/assets/promo-marquee-1400x560.png", "1400,560"],
  ["dist/onboarding.html", "chrome-store/assets/screenshots/01-onboarding-1280x800.png"],
  ["dist/popup.html", "chrome-store/assets/screenshots/02-popup-1280x800.png"],
  ["chrome-store/source/interception-preview.html", "chrome-store/assets/screenshots/03-interception-modal-1280x800.png"],
  ["dist/dashboard.html", "chrome-store/assets/screenshots/04-dashboard-1280x800.png"],
  ["dist/settings.html", "chrome-store/assets/screenshots/05-settings-data-1280x800.png"]
];

try {
  for (const [input, output, size] of shots) {
    await screenshot(chrome, input, output, size);
  }
} finally {
  await rm(promoDir, { recursive: true, force: true });
}

async function screenshot(chromePath, input, output, size = "1280,800") {
  const fileUrl = `file://${resolve(input)}`;
  await new Promise((resolvePromise, reject) => {
    const child = spawn(chromePath, [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--allow-file-access-from-files",
      `--window-size=${size}`,
      `--screenshot=${resolve(output)}`,
      fileUrl
    ], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolvePromise(undefined) : reject(new Error(stderr || `Chrome screenshot failed for ${input}`))));
  });
}

async function findChrome() {
  for (const candidate of ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"]) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // try next candidate
    }
  }
  return "";
}

function interceptionPreview() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;width:1280px;height:800px;font-family:ui-sans-serif,system-ui;background:#eef3fb;color:#061740;overflow:hidden}
  .browser{position:absolute;inset:18px;border-radius:14px;background:white;box-shadow:0 20px 70px rgba(8,20,45,.18);overflow:hidden}
  .bar{height:72px;background:#f3f6fb;border-bottom:1px solid #dfe6f4;display:flex;align-items:center;gap:14px;padding:0 24px}.dot{width:13px;height:13px;border-radius:50%;background:#ff5f57}.dot:nth-child(2){background:#ffbd2e}.dot:nth-child(3){background:#28c840}.url{flex:1;background:white;border:1px solid #dfe6f4;border-radius:18px;padding:10px 18px;color:#607093}
  .merchant{height:74px;background:#063b87;color:white;display:flex;align-items:center;justify-content:space-between;padding:0 42px;font-weight:800}.page{display:grid;grid-template-columns:1fr 360px;gap:52px;padding:48px}.photo{height:430px;border-radius:10px;background:linear-gradient(145deg,#f7f8fb,#d8dee9);display:grid;place-items:center;font-size:150px;color:#1a243a}.buy{display:grid;gap:14px}.buy h1{font-size:25px;line-height:1.2}.price{font-size:32px;font-weight:900}.buy button{height:52px;border:0;border-radius:8px;font-weight:900}.cart{background:#ffcf20}.now{background:#1558ff;color:white}
  .shade{position:absolute;inset:72px 0 0;background:rgba(8,15,29,.62);display:grid;place-items:center}.modal{width:440px;background:#fbfcff;border:1px solid #dfe6f4;border-radius:18px;box-shadow:0 30px 80px rgba(0,0,0,.24);overflow:hidden}.top{display:flex;align-items:center;justify-content:space-between;padding:20px 28px}.brand{font-size:22px;font-weight:900;display:flex;align-items:center;gap:12px}.logo{width:38px;height:38px;border-radius:13px;background:#1558ff;color:white;display:grid;place-items:center}.body{text-align:center;padding:16px 32px 30px}.lock{margin:auto;width:72px;height:72px;border-radius:50%;background:#f0ecff;color:#4b28d5;display:grid;place-items:center;font-size:32px}h2{font-size:25px}.timer{border:1px solid #dfe6f4;border-radius:12px;padding:15px;margin:20px 0}.timer strong{font-size:40px;color:#4b28d5}.actions{display:grid;gap:10px}.primary{background:#1558ff;color:white;border:0;border-radius:8px;padding:13px;font-weight:900}.secondary{background:white;color:#1558ff;border:1px solid #1558ff;border-radius:8px;padding:13px;font-weight:900}.foot{border-top:1px solid #dfe6f4;padding:14px 28px;color:#607093}
  </style></head><body><div class="browser"><div class="bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span><div class="url">https://www.bestbuy.com/site/sony-wh-1000xm5</div></div><div class="merchant">BEST BUY <span>Cart</span></div><div class="page"><div class="photo">🎧</div><div class="buy"><h1>Sony WH-1000XM5 Wireless Noise Canceling Headphones</h1><div class="price">$84.99</div><button class="cart">Add to cart</button><button class="now">Buy Now</button></div></div><div class="shade"><section class="modal"><div class="top"><div class="brand"><span class="logo">🔒</span>ImpulseVault</div><span>×</span></div><div class="body"><div class="lock">🔒</div><h2>This purchase is now in your Vault</h2><p>We've paused checkout to give you a cooling-off period.</p><div class="timer">Unlocks in<br><strong>23h 59m</strong></div><div class="actions"><button class="primary">View Vault</button><button class="secondary">Keep browsing</button></div></div><div class="foot">● Stored locally on this device</div></section></div></div></body></html>`;
}

function promoSmall() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;width:440px;height:280px;overflow:hidden;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#071742;background:radial-gradient(circle at 82% 18%,#dce7ff 0,#f5f8ff 32%,transparent 58%),linear-gradient(135deg,#fbfcff 0,#eef4ff 100%)}
  .wrap{position:relative;width:440px;height:280px;padding:28px 24px}.brand{display:flex;align-items:center;gap:10px;font-weight:900;font-size:18px}.logo{width:38px;height:38px;border-radius:13px;box-shadow:0 16px 34px rgba(21,88,255,.24)}h1{margin:30px 0 10px;font-size:40px;line-height:1.02;letter-spacing:-.03em;max-width:205px}p{margin:0;color:#59698d;font-size:15px;line-height:1.35;max-width:200px}.card{position:absolute;right:22px;bottom:24px;width:170px;height:178px;border:1px solid #d9e3f7;border-radius:18px;background:rgba(255,255,255,.9);box-shadow:0 24px 60px rgba(25,45,84,.16);padding:18px}.thumb{width:46px;height:46px;border-radius:14px;background:linear-gradient(145deg,#edf3ff,#fff);display:grid;place-items:center;color:#1558ff;font-size:24px;box-shadow:0 10px 24px rgba(21,88,255,.15)}.merchant{margin-top:14px;color:#34456c;font-size:12px;font-weight:800}.item{font-weight:900;font-size:17px;line-height:1.15;margin-top:5px}.price{font-size:25px;font-weight:950;margin-top:12px}.pill{position:absolute;right:18px;top:18px;background:#edf3ff;color:#1558ff;border-radius:8px;padding:7px 10px;font-size:12px;font-weight:900}.bar{position:absolute;left:24px;bottom:25px;display:flex;gap:8px}.chip{border:1px solid #dce6f6;background:white;border-radius:999px;padding:8px 11px;color:#405074;font-size:12px;font-weight:800}
  </style></head><body><main class="wrap"><div class="brand"><img class="logo" src="${promoIconUrl}" alt="">ImpulseVault</div><h1>Pause checkout</h1><p>Private cooling-off Vault.</p><div class="bar"><span class="chip">Local-only</span><span class="chip">24h pause</span></div><section class="card"><span class="pill">Locked</span><div class="thumb">🔒</div><div class="merchant">Amazon</div><div class="item">Kitchen rug</div><div class="price">$49.99</div></section></main></body></html>`;
}

function promoMarquee() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;width:1400px;height:560px;overflow:hidden;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#071742;background:radial-gradient(circle at 74% 10%,#dfe9ff 0,#f6f9ff 31%,transparent 58%),linear-gradient(135deg,#fbfcff 0,#f0f5ff 55%,#eaf1ff 100%)}
  .stage{position:relative;width:1400px;height:560px;padding:72px 82px}.brand{display:flex;align-items:center;gap:16px;font-weight:950;font-size:27px}.logo{width:56px;height:56px;border-radius:18px;box-shadow:0 20px 42px rgba(21,88,255,.25)}.copy{position:relative;z-index:2;width:520px}h1{margin:62px 0 20px;font-size:72px;line-height:.97;letter-spacing:-.035em}p{margin:0;color:#526489;font-size:24px;line-height:1.35;max-width:500px}.chips{display:flex;gap:14px;margin-top:32px}.chip{border:1px solid #dce6f6;background:rgba(255,255,255,.86);border-radius:999px;padding:13px 18px;color:#314260;font-size:15px;font-weight:850;box-shadow:0 10px 26px rgba(25,45,84,.08)}
  .browser{position:absolute;right:68px;top:62px;width:650px;height:434px;border:1px solid #d6e1f4;border-radius:24px;background:rgba(255,255,255,.92);box-shadow:0 34px 90px rgba(24,42,82,.18);overflow:hidden}.bar{height:58px;border-bottom:1px solid #e2e9f6;background:#f7faff;display:flex;align-items:center;gap:10px;padding:0 20px}.dot{width:12px;height:12px;border-radius:50%;background:#ff5f57}.dot:nth-child(2){background:#ffbd2e}.dot:nth-child(3){background:#28c840}.url{margin-left:10px;flex:1;border:1px solid #dbe5f5;border-radius:999px;background:white;color:#74819d;padding:9px 16px;font-size:14px}.dash{display:grid;grid-template-columns:166px 1fr;min-height:376px}.side{border-right:1px solid #e2e9f6;background:#fbfcff;padding:24px}.nav{height:42px;border-radius:11px;background:#edf3ff;color:#1558ff;font-weight:900;display:flex;align-items:center;padding:0 14px;margin-top:50px}.mini{margin-top:18px;height:11px;width:96px;border-radius:999px;background:#e0e7f4}.content{padding:25px 26px}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.metric{height:84px;border:1px solid #dfe7f5;border-radius:15px;background:white;padding:14px;box-shadow:0 12px 28px rgba(25,45,84,.07)}.label{height:9px;width:70px;border-radius:99px;background:#dce5f4}.num{font-size:27px;font-weight:950;color:#1558ff;margin-top:15px}.cards{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:22px}.item{position:relative;height:168px;border:1px solid #dfe7f5;border-radius:16px;background:white;padding:17px;box-shadow:0 14px 34px rgba(25,45,84,.08)}.thumb{width:48px;height:48px;border-radius:14px;background:linear-gradient(145deg,#edf3ff,#fff);display:grid;place-items:center;color:#1558ff;font-size:22px;box-shadow:0 10px 24px rgba(21,88,255,.14)}.merchant{position:absolute;left:78px;top:22px;font-size:12px;color:#34456c;font-weight:850}.title{position:absolute;left:78px;right:18px;top:42px;font-weight:950;font-size:18px;line-height:1.14}.price{position:absolute;left:18px;bottom:42px;font-weight:950;font-size:25px}.locked{position:absolute;right:17px;bottom:18px;border-radius:8px;background:#edf3ff;color:#1558ff;padding:7px 10px;font-size:12px;font-weight:900}
  .modal{position:absolute;right:420px;bottom:54px;width:266px;border:1px solid #d7e2f3;border-radius:22px;background:rgba(255,255,255,.96);box-shadow:0 30px 72px rgba(20,43,89,.22);padding:24px;text-align:center}.lock{margin:auto;width:58px;height:58px;border-radius:50%;background:#f0ecff;color:#5a2ddb;display:grid;place-items:center;font-size:26px}.modal h2{font-size:22px;line-height:1.1;margin:17px 0 10px}.timer{border:1px solid #dfe7f5;border-radius:13px;padding:12px;color:#5a2ddb;font-size:29px;font-weight:950}.button{margin-top:14px;height:38px;border-radius:10px;background:#1558ff;color:white;display:grid;place-items:center;font-weight:900}
  </style></head><body><main class="stage"><section class="copy"><div class="brand"><img class="logo" src="${promoIconUrl}" alt="">ImpulseVault</div><h1>Pause before checkout</h1><p>Lock tempting purchases in a private cooling-off Vault, then decide later.</p><div class="chips"><span class="chip">Runs locally</span><span class="chip">No account</span><span class="chip">Works while shopping</span></div></section><section class="browser"><div class="bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span><div class="url">store.example.com/cart</div></div><div class="dash"><aside class="side"><div class="brand" style="font-size:16px;gap:9px"><img class="logo" src="${promoIconUrl}" alt="" style="width:34px;height:34px;border-radius:11px">Vault</div><div class="nav">Locked</div><div class="mini"></div><div class="mini" style="width:122px"></div></aside><div class="content"><div class="metrics"><div class="metric"><div class="label"></div><div class="num">$299</div></div><div class="metric"><div class="label"></div><div class="num">2</div></div><div class="metric"><div class="label"></div><div class="num">24h</div></div></div><div class="cards"><article class="item"><div class="thumb">🔒</div><div class="merchant">Amazon</div><div class="title">Kitchen rug</div><div class="price">$49.99</div><div class="locked">Locked</div></article><article class="item"><div class="thumb">🔒</div><div class="merchant">Walmart</div><div class="title">Gift card</div><div class="price">$25</div><div class="locked">Locked</div></article></div></div></div></section><section class="modal"><div class="lock">🔒</div><h2>Purchase paused</h2><div class="timer">23h 59m</div><div class="button">View Vault</div></section></main></body></html>`;
}
