import { languages, layoutFor } from "../../core/languages/index.js";
import { HOST_LAYOUTS, identifyHostLayout } from "../../core/languages/keyboards.js";
import { migrate } from "../../core/migrations.js";
import { DEFAULT_SETTINGS } from "../../core/settings.js";
import { decodeText } from "../../core/io/encoding.js";
import { describeError } from "../../core/errors.js";
import { today } from "../../core/dates.js";
import { isFormat } from "../../core/app.js";
import { deckSpeechLang } from "../../core/speech.js";
import { getLanguage } from "../../core/languages/index.js";
import { currentVoice, installSilero, sileroAvailable, sileroProgress, sileroStatus, speak, uninstallSilero, voiceOptions } from "../speech.js";
import { createKeyboard } from "../components/keyboard.js";
import { confirmDialog, modal, toast } from "../components/overlay.js";
import { $, esc, formatBytes, icon, on } from "../dom.js";
import { CATALOGS, errorText, languageLabel, layoutLabel, locale, systemLocale, t } from "../i18n.js";
import { store } from "../store.js";

const BACKUP_FORMAT = "drem.backup";

const select = (key, options, value) => `<select class="input setting" data-set="${key}">${options
  .map(([v, label]) => `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>`;

const toggle = (key, value, label, desc = "") => `<label class="set-row switch"><span class="sl">${esc(label)}${desc ? `<div class="d">${esc(desc)}</div>` : ""}</span>
  <input type="checkbox" data-set="${key}" ${value ? "checked" : ""}></label>`;

const row = (label, desc, control) => `<div class="set-row"><div class="sl">${esc(label)}${desc ? `<div class="d">${esc(desc)}</div>` : ""}</div>${control}</div>`;

const CATEGORIES = [
  { id: "general", icon: "settings", label: "settings.appearance", desc: "settings.appearanceDesc" },
  { id: "study", icon: "play", label: "settings.system", desc: "settings.systemDesc" },
  { id: "questions", icon: "choice", label: "settings.questions", desc: "settings.questionsDesc" },
  { id: "writing", icon: "text", label: "settings.writing", desc: "settings.writingDesc" },
  { id: "speech", icon: "speaker", label: "speech.title", desc: "speech.desc" },
  { id: "keyboard", icon: "keyboard", label: "settings.keyboard", desc: "settings.keyboardDesc" },
  { id: "data", icon: "folder", label: "settings.data", desc: "settings.dataDesc" },
];

/** A card with an optional heading; empty rows are dropped. */
const group = (title, rows, desc = "") => {
  const body = rows.filter(Boolean).join("");
  return body ? `<div class="card settings-section">${title ? `<h3>${esc(title)}</h3>` : ""}${desc ? `<p class="group-desc">${esc(desc)}</p>` : ""}${body}</div>` : "";
};

/** Languages the library actually uses, each with its installed voices or a hint how to add one. */
function speechGroups(st) {
  const langs = [...new Set(store.library.decks.map(deckSpeechLang))].filter(Boolean)
    .sort((a, b) => languageLabel(a).localeCompare(languageLabel(b), locale()));
  const supported = Boolean(globalThis.speechSynthesis) || sileroAvailable();
  const voiceRows = langs.map((lang) => {
    const list = voiceOptions(lang);
    const control = list.length
      ? `<div class="voice-pick"><select class="input" data-voice="${lang}">${list.map((v) => `<option value="${esc(v.id)}" ${currentVoice(lang)?.id === v.id ? "selected" : ""}>${esc(v.label)}</option>`).join("")}</select>
        <button class="btn" data-speak-test="${lang}">${icon("speaker")}${t("speech.test")}</button></div>`
      : `<span class="muted small">${esc(t("speech.noVoice"))}</span>`;
    return row(languageLabel(lang), list.length ? "" : t("speech.installHint", { language: languageLabel(lang) }), control);
  }).join("");
  return [
    group("", [
      toggle("speech.enabled", st.speech.enabled, t("speech.enabled"), t("speech.enabledHint")),
      toggle("speech.autoPlay", st.speech.autoPlay, t("speech.autoPlay"), t("speech.autoPlayHint")),
      row(t("speech.rate"), "", select("speech.rate", [[0.7, t("speech.rateSlow")], [0.9, t("speech.rateCalm")], [1, t("speech.rateNormal")]], st.speech.rate)),
    ]),
    group(t("speech.voices"), [
      supported ? voiceRows || row(t("speech.noSpeakingDecks"), "", "") : row(t("speech.unsupported"), "", ""),
    ], t("speech.voicesHint")),
    sileroAvailable() ? group(t("speech.neuralTitle"), [sileroRow()]) : "",
  ];
}

function sileroRow() {
  const s = sileroStatus();
  if (s.state === "installing") {
    return row(t("speech.neuralLabel"), t("speech.neuralInstalling"), `<span class="muted small" id="sileroProgress">${esc(progressText(sileroProgress()))}</span>`);
  }
  if (s.state === "ready") {
    const langs = Object.entries(s.languages ?? {}).map(([l, v]) => t("speech.neuralLanguage", { language: languageLabel(l), count: v.speakers.length })).join(" · ");
    return row(t("speech.neuralReady"), `${langs} · ${formatBytes(s.bytes ?? 0)}`, `<button class="btn" data-act="silero-remove">${icon("trash")}${t("speech.neuralRemove")}</button>`);
  }
  return row(t("speech.neuralLabel"), t("speech.neuralHint"), `<button class="btn primary" data-act="silero-install">${icon("import")}${t("speech.neuralInstall")}</button>`);
}

const norm = (text) => text.toLocaleLowerCase(locale()).normalize("NFD").replace(/\p{M}/gu, "");

/** Category tabs (arrow keys move between them) and a search that filters rows across all categories. */
function bindNavigation(main) {
  const tabs = [...main.querySelectorAll("[data-tab]")];
  const panes = [...main.querySelectorAll("[data-pane]")];
  const search = $("#settingsSearch", main);
  const empty = $(".settings-empty", main);

  const show = (id, focus = false) => {
    store.view.settingsTab = id;
    for (const tab of tabs) {
      const on = tab.dataset.tab === id;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on) tab.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      if (on && focus) tab.focus();
    }
    for (const pane of panes) pane.hidden = pane.dataset.pane !== id;
  };

  const filter = () => {
    const q = norm(search.value.trim());
    store.view.settingsQuery = search.value;
    main.classList.toggle("searching", Boolean(q));
    if (!q) {
      for (const el of main.querySelectorAll(".settings-pane .set-row, .settings-section")) el.hidden = false;
      for (const tab of tabs) tab.classList.remove("dim");
      empty.hidden = true;
      return show(store.view.settingsTab ?? "general");
    }
    let hits = 0;
    for (const pane of panes) {
      const paneHit = norm(pane.querySelector(".pane-title").textContent).includes(q);
      let paneCount = 0;
      for (const section of pane.querySelectorAll(".settings-section")) {
        const sectionHit = paneHit || norm(section.querySelector("h3")?.textContent ?? "").includes(q);
        let count = 0;
        for (const r of section.querySelectorAll(".set-row")) {
          const label = r.querySelector(".sl")?.textContent ?? r.textContent;
          r.hidden = !(sectionHit || norm(label).includes(q));
          if (!r.hidden) count++;
        }
        section.hidden = count === 0;
        paneCount += count;
      }
      pane.hidden = paneCount === 0;
      main.querySelector(`#tab-${pane.dataset.pane}`).classList.toggle("dim", paneCount === 0);
      hits += paneCount;
    }
    for (const tab of tabs) tab.setAttribute("aria-selected", "false");
    empty.hidden = hits > 0;
  };

  main.querySelector(".settings-nav").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-tab]");
    if (!tab) return;
    if (search.value) { search.value = ""; filter(); }
    show(tab.dataset.tab);
    main.scrollIntoView?.({ block: "start" });
  });
  main.querySelector(".settings-nav").addEventListener("keydown", (e) => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const next = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    show(tabs[(next + tabs.length) % tabs.length].dataset.tab, true);
  });
  search.addEventListener("input", filter);
  search.addEventListener("keydown", (e) => { if (e.key === "Escape" && search.value) { search.value = ""; filter(); } });
  if (search.value) filter();
}

function progressText(p) {
  if (!p) return t("speech.stage.start");
  const pct = p.fraction ? ` ${Math.round(p.fraction * 100)} %` : "";
  return t(`speech.stage.${p.stage}`, { language: p.language ? languageLabel(p.language) : "" }) + pct;
}

async function installNeural() {
  const ok = await modal({
    title: t("speech.neuralConfirmTitle"),
    body: t("speech.neuralConfirmText").split("\n\n").map((p) => `<p class="muted">${esc(p)}</p>`).join(""),
    actions: [{ label: t("common.cancel"), value: false }, { label: t("speech.neuralInstall"), value: true, primary: true }],
  });
  if (!ok) return;
  const showProgress = (p) => {
    const el = document.querySelector("#sileroProgress");
    if (el) el.textContent = progressText(p);
  };
  const result = await installSilero(showProgress);
  if (result.ok) toast(t("speech.neuralDone"), 6000);
  else toast(t("speech.neuralFailed", { message: result.error.split("\n")[0] }), 12000);
}

async function removeNeural() {
  if (!(await confirmDialog(t("speech.neuralRemoveTitle"), t("speech.neuralRemoveText"), t("speech.neuralRemove")))) return;
  await uninstallSilero();
}

function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((o, k) => (o[k] ??= {}), obj)[last] = value;
}

const byLabel = (a, b) => a[1].localeCompare(b[1], locale());

export function renderSettings(main) {
  const st = store.library.settings;
  const detected = store.hostKeyMap ? identifyHostLayout(store.hostKeyMap) : null;
  const autoHost = detected ? t("settings.keyboardDetected", { layout: layoutLabel(detected) }) : store.hostKeyMap ? t("settings.keyboardDetectedUnknown") : "";
  const hostOptions = [["auto", `${t("settings.auto")}${autoHost ? ` (${autoHost})` : ""}`], ...HOST_LAYOUTS.map((id) => [id, layoutLabel(id)]).sort(byLabel)];
  const uiOptions = [["auto", t("settings.uiLanguageAuto", { language: CATALOGS[systemLocale()].meta.name })],
    ...Object.entries(CATALOGS).map(([code, c]) => [code, c.meta.name])];
  const sortedLanguages = languages().map((l) => ({ ...l, label: languageLabel(l.code) })).sort((a, b) => a.label.localeCompare(b.label, locale()));
  const previewLang = store.view.previewLang ?? "ru";

  const sections = {
    general: [
      group("", [
        row(t("settings.uiLanguage"), t("settings.uiLanguageHint"), select("uiLanguage", uiOptions, st.uiLanguage)),
        row(t("settings.theme"), t("settings.themeHint"), `<div class="segmented" id="theme">${[["system", t("settings.themeSystem")], ["light", t("settings.themeLight")], ["dark", t("settings.themeDark")]]
          .map(([v, l]) => `<button data-v="${v}" class="${st.theme === v ? "on" : ""}">${esc(l)}</button>`).join("")}</div>`),
      ]),
    ],
    study: [
      group(t("settings.intervals"), [
        `<div class="set-row column"><div class="sl">${t("settings.intervals")}<div class="d">${t("settings.intervalsHint")}</div></div>
          <div class="interval-grid">${[2, 3, 4, 5, 6].map((p) => `<label><span class="dot" style="background:var(--p${p})"></span>${t("phase.n", { n: p })}
            <input class="input" type="number" min="0" max="3650" data-interval="${p}" value="${st.intervals[p]}"></label>`).join("")}</div></div>`,
        row(t("settings.onWrong"), "", select("wrongAnswer", [["reset", t("settings.wrongReset")], ["stepBack", t("settings.wrongStepBack")]], st.wrongAnswer)),
      ]),
      group(t("settings.rounds"), [
        toggle("repeatWrongInSession", st.repeatWrongInSession, t("settings.repeatWrong"), t("settings.repeatWrongHint")),
        row(t("settings.sessionLimit"), t("settings.sessionLimitHint"), `<input class="input narrow" type="number" min="0" data-set="sessionLimit" data-number value="${st.sessionLimit}">`),
      ]),
    ],
    questions: [
      group(t("settings.choiceGroup"), [
        row(t("settings.choiceUntil"), t("settings.choiceUntilHint"),
          select("choiceUntilPhase", [0, 1, 2, 3, 4, 5, 6].map((n) => [n, n === 0 ? t("settings.choiceNever") : n === 6 ? t("settings.choiceAlways") : t("settings.choicePhases", { n })]), st.choiceUntilPhase)),
        row(t("settings.choiceDirection"), "", select("choiceDirection", [["mixed", t("settings.dirMixed")], ["toTarget", t("settings.dirToTarget")], ["toNative", t("settings.dirToNative")]], st.choiceDirection)),
        row(t("settings.writeDirection"), "", select("writeDirection", [["toTarget", t("settings.writeToTarget")], ["mixed", t("settings.dirMixed")]], st.writeDirection)),
      ]),
      group(t("settings.matchingGroup"), [
        toggle("matching.ignoreMarks", st.matching.ignoreMarks, t("settings.ignoreMarks"), t("settings.ignoreMarksHint")),
        toggle("matching.ignoreCase", st.matching.ignoreCase, t("settings.ignoreCase")),
      ]),
    ],
    writing: [
      group(t("settings.spellingGroup"), [
        row(t("settings.spellingWhen"), t("settings.spellingWhenHint"), select("spelling.when",
          [["newAndWrong", t("settings.spellingNewAndWrong")], ["wrong", t("settings.spellingWrong")], ["new", t("settings.spellingNew")],
            ["always", t("settings.spellingAlways")], ["never", t("settings.spellingNever")]], st.spelling.when)),
        row(t("settings.spellingMode"), t("settings.spellingModeHint"), select("spelling.mode",
          [["recall", t("settings.spellingRecall")], ["copy", t("settings.spellingCopy")]], st.spelling.mode)),
        row(t("settings.showSeconds"), t("settings.showSecondsHint"), `<input class="input narrow" type="number" min="1" max="10" data-set="spelling.showSeconds" data-number value="${st.spelling.showSeconds}">`),
        toggle("spelling.autoAdvance", st.spelling.autoAdvance, t("settings.autoAdvance"), t("settings.autoAdvanceHint")),
      ]),
      group(t("settings.scaffoldGroup"), [
        row(t("settings.scaffold"), t("settings.scaffoldHint"), select("scaffold",
          [["mixed", t("settings.scaffoldMixed")], ["letters", t("settings.scaffoldLetters")], ["hint", t("settings.scaffoldHintOnly")], ["off", t("settings.scaffoldOff")]], st.scaffold)),
        row(t("settings.scaffoldUntil"), "", select("scaffoldUntilPhase", [3, 4, 5].map((n) => [n, t("settings.untilPhase", { n })]), st.scaffoldUntilPhase)),
      ]),
    ],
    speech: speechGroups(st),
    keyboard: [
      group("", [
        row(t("settings.hostKeyboard"), t("settings.hostKeyboardHint"), select("keyboard.host", hostOptions, st.keyboard.host)),
        toggle("keyboard.physicalMapping", st.keyboard.physicalMapping, t("settings.physicalMapping"), t("settings.physicalMappingHint")),
      ]),
      group(t("settings.layouts"), [
        `<div class="set-row column"><div class="sl">${t("settings.layouts")}<div class="d">${t("settings.layoutsHint")}</div></div>
          <div class="layout-grid">${sortedLanguages.map((l) => `<label>${esc(l.label)}
            <select class="input" data-layout="${l.code}" ${l.layouts.length < 2 ? "disabled" : ""}>${l.layouts
              .map((id) => `<option value="${id}" ${layoutFor(l.code, st) === id ? "selected" : ""}>${esc(layoutLabel(id))}</option>`).join("")}</select></label>`).join("")}</div></div>`,
        `<div class="set-row column"><div class="sl">${t("settings.preview")} <select class="input narrow inline" id="previewLang" aria-label="${t("settings.preview")}">${sortedLanguages
          .map((l) => `<option value="${l.code}" ${l.code === previewLang ? "selected" : ""}>${esc(l.label)}</option>`).join("")}</select></div>
          <div id="kbPreview" class="kb-preview"></div></div>`,
      ]),
    ],
    data: [
      group("", [
        `<div class="set-row"><div class="sl">${icon("shield")} ${t("settings.offline")}<div class="d">${t("settings.offlineHint")}</div></div></div>`,
        `<div class="set-row"><div class="sl">${esc(t("settings.location"))}<div class="d">${esc(t("settings.locationHint"))}</div>
          <div class="small muted path">${esc(store.info.dataFile ?? "")}</div></div>
          <button class="btn" data-act="folder">${icon("folder")}${t("settings.openFolder")}</button></div>`,
        store.api.openInbox ? row(t("settings.connector"), t("settings.connectorHint"), `<button class="btn" data-act="inbox">${icon("import")}${t("settings.openInbox")}</button>`) : "",
      ]),
      group(t("settings.backupGroup"), [
        row(t("settings.backup"), t("settings.backupHint"), `<button class="btn" data-act="backup">${icon("export")}${t("settings.backupExport")}</button>`),
        row(t("settings.restore"), t("settings.restoreHint"), `<button class="btn danger" data-act="restore">${icon("import")}${t("settings.restoreButton")}</button>`),
      ]),
    ],
  };
  const current = CATEGORIES.some((c) => c.id === store.view.settingsTab) ? store.view.settingsTab : "general";
  const query = store.view.settingsQuery ?? "";

  main.innerHTML = `<div class="page settings-page">
    <div class="page-head"><div><h1>${t("nav.settings")}</h1><div class="sub">${t("settings.savedImmediately")}</div></div></div>
    <div class="settings-layout">
      <aside class="settings-side">
        <div class="search">${icon("search")}<input class="input" type="search" id="settingsSearch" value="${esc(query)}"
          placeholder="${t("settings.search")}" aria-label="${t("settings.search")}" aria-controls="settingsPanes"></div>
        <nav class="settings-nav" role="tablist" aria-orientation="vertical" aria-label="${t("nav.settings")}">
          ${CATEGORIES.map((c) => `<button class="nav-item" role="tab" id="tab-${c.id}" data-tab="${c.id}" aria-controls="pane-${c.id}"
            aria-selected="${c.id === current}" tabindex="${c.id === current ? 0 : -1}">${icon(c.icon)}<span class="label">${t(c.label)}</span></button>`).join("")}
        </nav>
        <div class="settings-version muted small">DREM ${esc(store.info.version ?? "")}</div>
      </aside>
      <div class="settings-panes" id="settingsPanes">
        ${CATEGORIES.map((c) => `<section class="settings-pane" role="tabpanel" id="pane-${c.id}" aria-labelledby="tab-${c.id}" data-pane="${c.id}" ${c.id === current ? "" : "hidden"}>
          <h2 class="pane-title">${t(c.label)}</h2><p class="pane-desc muted">${t(c.desc)}</p>
          ${sections[c.id].join("")}</section>`).join("")}
        <p class="settings-empty muted" hidden>${t("settings.noResults")}</p>
      </div>
    </div>
  </div>`;

  bindNavigation(main);

  const preview = () => {
    const box = $("#kbPreview", main);
    box.innerHTML = "";
    box.appendChild(createKeyboard(layoutFor($("#previewLang", main).value, store.library.settings), () => null));
  };
  preview();

  $("#theme", main).onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    st.theme = b.dataset.v;
    store.commit();
  };
  on(main, "[data-set]", "change", (_e, el) => {
    const key = el.dataset.set;
    let value = el.type === "checkbox" ? el.checked : el.value;
    if ("number" in el.dataset) value = Math.max(0, Number.parseInt(value, 10) || 0);
    if (key === "spelling.showSeconds") { value = Math.min(10, Math.max(1, value || 3)); el.value = value; }
    if (key === "choiceUntilPhase" || key === "scaffoldUntilPhase" || key === "speech.rate") value = Number(value);
    setPath(st, key, value);
    if (key === "uiLanguage") return store.commit();
    store.save();
    if (key === "keyboard.host") preview();
  });
  on(main, "[data-voice]", "change", (_e, el) => { st.speech.voices[el.dataset.voice] = el.value; store.save(); });
  on(main, "[data-speak-test]", "click", (_e, b) => {
    const lang = b.dataset.speakTest;
    const sample = store.library.cards.find((c) => c.type === "vocab" && store.library.decks.find((d) => d.id === c.deckId && deckSpeechLang(d) === lang))?.content.term;
    speak(sample ?? getLanguage(lang)?.nativeName ?? languageLabel(lang), lang);
  });
  on(main, "[data-layout]", "change", (_e, el) => { st.keyboard.layouts[el.dataset.layout] = el.value; store.save(); preview(); });
  on(main, "[data-interval]", "change", (_e, el) => {
    const p = el.dataset.interval;
    const v = Number.parseInt(el.value, 10);
    st.intervals[p] = Number.isFinite(v) && v >= 0 ? v : DEFAULT_SETTINGS.intervals[p];
    el.value = st.intervals[p];
    store.save();
  });
  $("#previewLang", main).onchange = (e) => { store.view.previewLang = e.target.value; preview(); };
  on(main, "[data-act]", "click", (_e, b) => ({ folder: () => store.api.openDataDir(), inbox: () => store.api.openInbox(), "silero-install": installNeural, "silero-remove": removeNeural, backup: exportBackup, restore: restoreBackup })[b.dataset.act]?.());
}

async function exportBackup() {
  const content = JSON.stringify({ format: BACKUP_FORMAT, createdAt: today(), library: store.library }, null, 1);
  const path = await store.api.saveFile({
    title: t("settings.backupExport"), defaultName: `DREM-Backup-${today()}.json`,
    variants: [{ label: t("settings.backupFormat"), extension: "json", content }],
  });
  if (path) toast(t("settings.backupDone", { path }), 5000);
}

async function restoreBackup() {
  const file = await store.api.openFile({ title: t("settings.restore"), extensions: ["json"], filterName: t("settings.backupFormat"), allFilesName: t("import.allFiles") });
  if (!file) return;
  if (file.error) return toast(errorText(file.error));
  let data;
  try {
    data = JSON.parse(decodeText(file.bytes));
  } catch {
    return toast(t("settings.restoreInvalid"));
  }
  if (!isFormat(data.format, "backup") || !data.library) return toast(t("settings.restoreNotBackup"), 5000);
  if (!(await confirmDialog(t("settings.restoreTitle"), t("settings.restoreText"), t("settings.restoreConfirm")))) return;
  try {
    store.library = migrate(data.library).library;
  } catch (e) {
    return toast(errorText(describeError(e)), 6000);
  }
  await store.saveNow();
  toast(t("settings.restoreDone"));
  store.go("home");
}
