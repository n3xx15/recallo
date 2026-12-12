// UI smoke test: starts the real Electron app, clicks through every menu, dialog and a study round,
// and fails on any uncaught exception or console error. Run with: xvfb-run -a npm run test:ui
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const electron = createRequire(import.meta.url)("electron");
const port = 9300 + Math.floor(Math.random() * 500);
const dataDir = mkdtempSync(join(tmpdir(), "drem-ui-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];

const app = spawn(electron, ["--no-sandbox", "--disable-gpu", `--remote-debugging-port=${port}`, root], {
  env: { ...process.env, DREM_DATA_DIR: dataDir, DREM_SPEECH_DIR: join(dataDir, "speech"), ELECTRON_ENABLE_LOGGING: "0" },
  stdio: "ignore",
});

async function connect() {
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = pages.find((p) => p.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* app still starting */ }
  }
  throw new Error("Electron did not start");
}

const ws = new WebSocket(await connect());
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let nextId = 0;
const pending = new Map();
ws.addEventListener("message", ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.method === "Runtime.exceptionThrown") problems.push(`Exception: ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
  if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") problems.push(`console.error: ${JSON.stringify(msg.params.args.map((a) => a.value ?? a.description))}`);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const id = ++nextId;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (code) => {
  const r = await send("Runtime.evaluate", { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
  return r.result.exceptionDetails ? { error: r.result.exceptionDetails.exception?.description ?? "error" } : r.result.result.value;
};
const escape = () => send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });

async function step(name, code) {
  const r = await evaluate(code);
  await sleep(200);
  if (r?.error) problems.push(`${name}: ${r.error}`);
  console.log(`${r?.error ? "✗" : "✓"} ${name}`);
}

await send("Runtime.enable");
// Simulated system voices: one local Russian, one online Russian (must be ignored), one local German.
await send("Page.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: `
  const voices = [
    { name: "Local Irina", lang: "ru-RU", localService: true, default: false },
    { name: "Online Russian", lang: "ru-RU", localService: false, default: false },
    { name: "Local Katja", lang: "de-DE", localService: true, default: true },
  ];
  window.__spoken = [];
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    getVoices: () => voices, speak: (u) => window.__spoken.push({ text: u.text, voice: u.voice?.name, rate: u.rate }),
    cancel() {}, addEventListener() {}, removeEventListener() {},
  } });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };` });
await send("Page.reload");
await sleep(2500);

const menuItem = (i) => `[...document.querySelectorAll('.menu button')][${i}].click()`;
const closeModal = `document.querySelector('.modal-foot .btn')?.click();`;
const steps = [
  ["sidebar: new menu", `document.querySelector('#sidebar [data-act="new"]').click()`],
  ["create folder", `${menuItem(1)}; document.querySelector('#fn').value = 'Folder'; document.querySelector('.modal-foot .btn.primary').click()`],
  ["new deck dialog", `document.querySelector('#sidebar [data-act="new"]').click(); ${menuItem(0)}`],
  ["deck dialog: general kind", `document.querySelector('#dkind [data-v="general"]').click();
    if (document.querySelector('#dspeech').checked) throw new Error('general decks must not be read aloud by default');`],
  ["deck dialog: create", `document.querySelector('#dn').value = 'Smoke'; document.querySelector('.modal-foot .btn.primary').click()`],
  ["card editor", `document.querySelector('[data-act="add"]').click()`],
  ["card editor: change type", `const s = document.querySelector('#ctype'); s.value = 'concept'; s.dispatchEvent(new Event('change'))`],
  ["card editor: save choice card", `const s = document.querySelector('#ctype'); s.value = 'choice'; s.dispatchEvent(new Event('change'));
    document.querySelector('[data-key="question"]').value = 'Q?'; document.querySelector('[data-key="options"]').value = 'a\\nb';
    document.querySelector('[data-key="answer"]').value = 'a'; document.querySelector('.modal-foot .btn.primary').click()`],
  ["close editor", closeModal],
  ["deck menu: move into folder", `document.querySelector('[data-act="more"]').click(); ${menuItem(1)};
    const sel = document.querySelector('#mt'); sel.value = sel.options[1].value; document.querySelector('.modal-foot .btn.primary').click()`],
  ["deck menu: export", `document.querySelector('[data-act="more"]').click(); ${menuItem(3)}`],
  ["deck menu: edit", `${closeModal} document.querySelector('[data-act="more"]').click(); ${menuItem(0)}`],
  ["open language deck", `${closeModal} [...document.querySelectorAll('.nav-item[data-deck]')].find((b) => b.textContent.includes('Grundwortschatz')).click()`],
  ["edit card + keyboard", `document.querySelector('[data-edit]').click(); document.querySelector('.small-btn').click()`],
  ["search", `${closeModal} const i = document.querySelector('#search'); i.value = 'в'; i.dispatchEvent(new Event('input'))`],
  ["open folder", `document.querySelector('[data-open-folder]').click(); if (!document.querySelector('[data-go-deck]')) throw new Error('deck not in folder')`],
  ["folder menu: export", `document.querySelector('[data-act="more"]').click(); ${menuItem(3)}; if (!document.querySelector('.modal')) throw new Error('no export dialog')`],
  ["folder menu: rename", `${closeModal} document.querySelector('[data-act="more"]').click(); ${menuItem(0)}`],
  ["settings", `${closeModal} document.querySelector('[data-nav="settings"]').click()`],
  ["settings: keyboard preview", `const s = document.querySelector('#previewLang'); s.value = 'el'; s.dispatchEvent(new Event('change'))`],
  ["settings: dark theme", `document.querySelector('#theme [data-v="dark"]').click()`],
  ["settings: German UI", `const s = document.querySelector('[data-set="uiLanguage"]'); s.value = 'de'; s.dispatchEvent(new Event('change', { bubbles: true }))`],
  ["settings: English UI", `const s = document.querySelector('[data-set="uiLanguage"]'); s.value = 'en'; s.dispatchEvent(new Event('change', { bubbles: true }))`],
  ["study: start", `document.querySelector('[data-nav="home"]').click(); document.querySelector('[data-act="learn"]').click()`],
];
for (const [name, code] of steps) await step(name, code);

const answerCard = `
  const intro = document.querySelector('[data-act=intro]'); if (intro) { intro.click(); return; }
  const option = document.querySelector('.option:not([disabled])'); if (option) option.click();
  const answer = document.querySelector('#answer');
  if (answer && !answer.readOnly) {
    const tiles = [...document.querySelectorAll('.letter-tile')];
    if (tiles.length) tiles.forEach((tile) => tile.click()); else { answer.value = 'x'; answer.dispatchEvent(new Event('input')); }
    document.querySelector('[data-act=check]').click();
  }
  document.querySelector('[data-act=reveal]')?.click();
  await new Promise((r) => setTimeout(r, 120));
  const spell = document.querySelector('#spellBox');
  if (spell) {
    const word = spell.dataset.answer.normalize('NFD').replace(/[\\u0300\\u0301]/g, '').normalize('NFC');
    document.querySelector('[data-act=spell-write]')?.click();
    await new Promise((r) => setTimeout(r, 120));
    const input = document.querySelector('#spellInput');
    if (input) { input.value = word; input.dispatchEvent(new Event('input')); document.querySelector('[data-act=spell-check]')?.click(); }
    await new Promise((r) => setTimeout(r, 120));
    if (!document.querySelector('.spell-target.ok') && document.querySelector('#spellBox')) throw new Error('spelling not completed');
  }
  document.querySelector('[data-act=next]:not([disabled]), [data-act=yes]')?.click();`;

for (let i = 0; i < 12; i++) await step(`study (recall): card ${i + 1}`, answerCard);
await step("speech: solutions read aloud with the local voice only", `
  const spoken = window.__spoken;
  if (!spoken.length) throw new Error('nothing was spoken');
  if (spoken.some((s) => s.voice === 'Online Russian')) throw new Error('online voice used');
  if (spoken.some((s) => /[\u0300\u0301]/.test(s.text))) throw new Error('stress marks not removed: ' + spoken[0].text);`);
await step("study: quit", `document.querySelector('[data-act="quit"]').click()`);
await step("layout: stat tiles contain their text", `document.querySelector('[data-nav="home"]').click();
  const tiles = [...document.querySelectorAll('.tiles .tile')];
  if (tiles.length !== 3) throw new Error('expected 3 tiles, got ' + tiles.length);
  for (const tile of tiles) {
    const box = tile.getBoundingClientRect();
    for (const el of tile.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.bottom > box.bottom + 0.5 || r.top < box.top - 0.5) throw new Error('text overflows tile: ' + el.textContent);
    }
  }`);
await step("settings: copy mode, always, letters", `document.querySelector('[data-nav="settings"]').click();
  const set = (k, v) => { const el = document.querySelector('[data-set="' + k + '"]'); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
  set('spelling.when', 'always'); set('spelling.mode', 'copy'); set('scaffold', 'letters'); set('choiceUntilPhase', '0');`);
await step("practice round", `document.querySelector('[data-nav="home"]').click(); document.querySelector('[data-act="practice"]').click()`);
for (let i = 0; i < 8; i++) await step(`practice (letters): card ${i + 1}`, answerCard);
await step("settings: choice phases back", `document.querySelector('[data-act="quit"]').click(); document.querySelector('[data-nav="settings"]').click();
  const el = document.querySelector('[data-set="choiceUntilPhase"]'); el.value = '2'; el.dispatchEvent(new Event('change', { bubbles: true }));`);
await step("practice round (copy)", `document.querySelector('[data-nav="home"]').click(); document.querySelector('[data-act="practice"]').click()`);
for (let i = 0; i < 8; i++) await step(`practice (copy): card ${i + 1}`, answerCard);
await step("study: quit", `document.querySelector('[data-act="quit"]').click()`);
await escape();

// Inbox: files written by the Claude connector are imported automatically, but never during a study round.
const inboxDir = join(dataDir, "inbox");
const libraryDecks = () => JSON.parse(readFileSync(join(dataDir, "library.json"), "utf8")).decks;
const libraryCards = (deckId) => JSON.parse(readFileSync(join(dataDir, "library.json"), "utf8")).cards.filter((c) => c.deckId === deckId);
async function waitFor(name, fn) {
  for (let i = 0; i < 40; i++) { try { if (fn()) { console.log(`✓ ${name}`); return; } } catch { /* file being replaced */ } await sleep(250); }
  problems.push(`${name}: timed out`);
  console.log(`✗ ${name}`);
}
const inboxDeck = (cards, extra = {}) => JSON.stringify({ format: "drem.deck", version: 1,
  deck: { name: "Inbox Smoke", kind: "general", contentLanguage: "en" }, cards, ...extra });
mkdirSync(inboxDir, { recursive: true });
await step("inbox: start a study round", `document.querySelector('[data-nav="home"]').click(); document.querySelector('[data-act="practice"]').click()`);
writeFileSync(join(inboxDir, "20261207-120000-smoke-aaaaaa.json"), inboxDeck([{ id: "i1", type: "text", question: "One?", answer: "1" }], { inbox: { folder: ["Claude"] } }));
await sleep(1500);
if (libraryDecks().some((d) => d.name === "Inbox Smoke")) problems.push("inbox: imported during a study round");
await step("inbox: quit the round", `document.querySelector('[data-act="quit"]').click()`);
await waitFor("inbox: deck imported after the round", () => libraryDecks().some((d) => d.name === "Inbox Smoke"));
await waitFor("inbox: file moved to imported/", () => readdirSync(join(inboxDir, "imported")).length === 1 && !existsSync(join(inboxDir, "20261207-120000-smoke-aaaaaa.json")));
const smokeDeck = libraryDecks().find((d) => d.name === "Inbox Smoke");
writeFileSync(join(inboxDir, "20261207-120001-add-bbbbbb.json"), inboxDeck([{ id: "i2", type: "text", question: "Two?", answer: "2" }], { inbox: { deckId: smokeDeck?.id } }));
await waitFor("inbox: cards added to the existing deck", () => libraryCards(smokeDeck.id).length === 2 && libraryDecks().filter((d) => d.name === "Inbox Smoke").length === 1);
writeFileSync(join(inboxDir, "20261207-120002-broken-cccccc.json"), "{ not json");
await waitFor("inbox: broken file moved to failed/", () => readdirSync(join(inboxDir, "failed")).length === 1);
const smokeCard = libraryCards(smokeDeck.id).find((c) => c.externalId === "i1");
writeFileSync(join(inboxDir, "20261207-120003-progress-dddddd.json"), JSON.stringify({ format: "drem.changes", version: 1, operations: [
  { op: "setProgress", card: smokeCard.id, phase: 4 },
  { op: "updateCard", card: smokeCard.id, fields: { explanation: "edited" } },
  { op: "updateDeck", deck: smokeDeck.id, name: "Inbox Smoke" },
] }));
await waitFor("inbox: changes applied", () => {
  const c = libraryCards(smokeDeck.id).find((x) => x.id === smokeCard.id);
  return c.progress.phase === 4 && c.content.explanation === "edited";
});
await waitFor("inbox: backup before changes", () => readdirSync(join(dataDir, "backups")).some((f) => f.startsWith("library-before-changes-")));
writeFileSync(join(inboxDir, "20261207-120004-bad-eeeeee.json"), JSON.stringify({ format: "drem.changes", version: 1, operations: [
  { op: "setProgress", card: smokeCard.id, phase: 2 }, { op: "deleteCard", card: "missing" },
] }));
await waitFor("inbox: invalid changes rejected as a whole", () => readdirSync(join(inboxDir, "failed")).length === 2
  && libraryCards(smokeDeck.id).find((x) => x.id === smokeCard.id).progress.phase === 4);
await step("inbox: deck visible in the sidebar", `if (![...document.querySelectorAll('#sidebar [data-deck]')].some((b) => b.textContent.includes('Inbox Smoke'))) throw new Error('missing');`);
await step("settings: speech voices list local voices only", `document.querySelector('[data-nav="settings"]').click();
  const opts = [...document.querySelectorAll('select[data-voice="ru"] option')].map((o) => o.value);
  if (opts.join() !== 'system:Local Irina') throw new Error('voices: ' + opts.join());
  window.__spoken.length = 0;
  document.querySelector('[data-speak-test="ru"]').click();
  if (window.__spoken[0]?.voice !== 'Local Irina') throw new Error('test phrase not spoken');
  if (!document.querySelector('[data-act="silero-install"]')) throw new Error('neural voice install button missing');`);
await step("settings: neural voice consent names every host", `document.querySelector('[data-act="silero-install"]').click();
  const text = document.querySelector('.modal')?.textContent ?? '';
  for (const host of ['files.pythonhosted.org', 'pypi.org', 'github.com', 'download.pytorch.org', 'models.silero.ai', 'CC BY-NC']) {
    if (!text.includes(host)) throw new Error('consent text misses ' + host);
  }
  document.querySelector('.modal-foot .btn:not(.primary)').click();`);
await step("settings: categories switch and search finds rows across them", `document.querySelector('[data-nav="settings"]').click();
  document.querySelector('[data-tab="keyboard"]').click();
  if (document.querySelector('#pane-keyboard').hidden || !document.querySelector('#pane-general').hidden) throw new Error('tab switch failed');
  const s = document.querySelector('#settingsSearch');
  s.value = 'backup'; s.dispatchEvent(new Event('input'));
  const visible = [...document.querySelectorAll('.settings-pane')].filter((p) => !p.hidden).map((p) => p.dataset.pane);
  if (!visible.includes('data')) throw new Error('search did not find backup: ' + visible.join());
  const shown = [...document.querySelectorAll('.settings-pane .set-row')].filter((r) => r.offsetParent);
  if (!shown.length || shown.some((r) => !/backup/i.test(r.textContent))) throw new Error('rows without a match are visible');
  s.value = 'zzzz'; s.dispatchEvent(new Event('input'));
  if (document.querySelector('.settings-empty').hidden) throw new Error('no-results message missing');
  s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  if (s.value || document.querySelector('#pane-keyboard').hidden) throw new Error('escape did not restore the category');`);
await step("settings: open inbox row", `document.querySelector('[data-nav="settings"]').click(); if (!document.querySelector('[data-act="inbox"]')) throw new Error('missing');`);

ws.close();
const exited = new Promise((r) => app.once("exit", r));
app.kill();
await exited;
rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("\nUI smoke test passed");
process.exit(0);
