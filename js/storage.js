/**
 * storage.js — IndexedDB auto-persistence + Portable JSON Log Export/Import (Method B)
 * Runs 100% client-side (works on both file:// and http://localhost).
 */
(function (global) {
  "use strict";

  const DB_NAME = "LexFlowWebDB";
  const DB_VERSION = 2;
  const STORE_NAME = "state_store";
  const HANDLE_STORE_NAME = "file_handles";
  const STATE_KEY = "lexflow_state_v1";
  const UNSAVED_KEY = "lexflow_unsaved_meta_v1";

  let _dbPromise = null;
  let _memoryState = null;

  function cloneDeep(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function defaultSettings() {
    return {
      theme: "midnight",       // midnight | emerald | sunset | rose | amoled | light
      accentColor: "#3b82f6",
      bgImage: "",             // DataURL or URL for custom wallpaper
      bgOverlay: 0.78,         // 0.3 .. 0.95 dark/light readability veil
      bgBlur: 4,               // px blur on wallpaper
      fontFamily: "sans",      // sans | serif | mono
      cardScale: "normal",     // compact | normal | large
      autoSpeak: true,
      ttsLang: "en-US",        // en-US | en-GB
      ttsRate: 0.95,
      soundFx: true,
      autoNextSpeed: "normal", // fast | normal | slow | manual
      userName: "",
      motto: ""
    };
  }

  function defaultRelProgress() {
    return {
      daily_limit: 15,
      last_studied_date: null,
      today_learned_count: 0,
      learned_keys: [],
      daily_history: {},
      active_session: null
    };
  }

  function defaultEmptyState() {
    return {
      version: 1,
      app: "LexFlow Web",
      exported_at: new Date().toISOString(),
      active_deck_id: null,
      decks: {},
      deck_progress: {},
      quiz_decks: {},
      synonym_decks: {},
      antonym_decks: {},
      reviews: { "30min": [], "1day": [], "3day": [], "7day": [] },
      review_meta: { items: {} },
      rel_reviews: {
        synonym: { "30min": [], "1day": [], "3day": [], "7day": [] },
        antonym: { "30min": [], "1day": [], "3day": [], "7day": [] }
      },
      rel_review_meta: { items: {} },
      rel_progress: {
        synonym: defaultRelProgress(),
        antonym: defaultRelProgress()
      },
      mistakes: [],
      quiz_mistakes: [],
      synonym_mistakes: [],
      antonym_mistakes: [],
      stats: {},
      session_logs: [],
      settings: defaultSettings()
    };
  }

  function openDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error("IndexedDB không khả dụng trên trình duyệt này."));
        return;
      }
      const req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
        if (!db.objectStoreNames.contains(HANDLE_STORE_NAME)) {
          db.createObjectStore(HANDLE_STORE_NAME);
        }
      };
      req.onsuccess = function (e) {
        resolve(e.target.result);
      };
      req.onerror = function (e) {
        reject(e.target.error || new Error("Lỗi mở IndexedDB"));
      };
    });
    return _dbPromise;
  }

  async function idbGet(key) {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      // Fallback to localStorage if IDB blocked (e.g. strict private browsing)
      try {
        const raw = global.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : undefined;
      } catch (_) {
        return undefined;
      }
    }
  }

  async function idbSet(key, value) {
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(value, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      try {
        global.localStorage.setItem(key, JSON.stringify(value));
      } catch (_) {
        console.warn("Unable to persist state to storage:", err);
      }
    }
  }

  function normalizeState(raw) {
    const base = defaultEmptyState();
    const s = Object.assign(base, raw || {});
    s.decks = s.decks || {};
    s.deck_progress = s.deck_progress || {};
    s.quiz_decks = s.quiz_decks || {};
    s.synonym_decks = s.synonym_decks || {};
    s.antonym_decks = s.antonym_decks || {};
    s.reviews = Object.assign({ "30min": [], "1day": [], "3day": [], "7day": [] }, s.reviews || {});
    for (const st of ["30min", "1day", "3day", "7day"]) {
      if (!Array.isArray(s.reviews[st])) s.reviews[st] = [];
    }
    s.review_meta = s.review_meta || { items: {} };
    if (!s.review_meta.items) s.review_meta.items = {};

    s.rel_reviews = s.rel_reviews || {};
    for (const m of ["synonym", "antonym"]) {
      s.rel_reviews[m] = Object.assign({ "30min": [], "1day": [], "3day": [], "7day": [] }, s.rel_reviews[m] || {});
      for (const st of ["30min", "1day", "3day", "7day"]) {
        if (!Array.isArray(s.rel_reviews[m][st])) s.rel_reviews[m][st] = [];
      }
    }
    s.rel_review_meta = s.rel_review_meta || { items: {} };
    if (!s.rel_review_meta.items) s.rel_review_meta.items = {};

    s.rel_progress = s.rel_progress || {};
    for (const m of ["synonym", "antonym"]) {
      s.rel_progress[m] = Object.assign(defaultRelProgress(), s.rel_progress[m] || {});
      if (!Array.isArray(s.rel_progress[m].learned_keys)) s.rel_progress[m].learned_keys = [];
      if (!s.rel_progress[m].daily_history) s.rel_progress[m].daily_history = {};
    }

    s.mistakes = Array.isArray(s.mistakes) ? s.mistakes : [];
    s.quiz_mistakes = Array.isArray(s.quiz_mistakes) ? s.quiz_mistakes : [];
    s.synonym_mistakes = Array.isArray(s.synonym_mistakes) ? s.synonym_mistakes : [];
    s.antonym_mistakes = Array.isArray(s.antonym_mistakes) ? s.antonym_mistakes : [];
    s.stats = s.stats || {};
    s.session_logs = Array.isArray(s.session_logs) ? s.session_logs : [];
    s.settings = Object.assign(defaultSettings(), s.settings || {});
    return s;
  }

  function getUnsavedMeta() {
    try {
      const raw = global.localStorage.getItem(UNSAVED_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return { dirtyCount: 0, lastSavedAt: null };
  }

  function setUnsavedMeta(meta) {
    try {
      global.localStorage.setItem(UNSAVED_KEY, JSON.stringify(meta));
    } catch (_) {}
  }

  async function initState() {
    // Request persistent storage so browser won't evict study data
    if (global.navigator && global.navigator.storage && global.navigator.storage.persist) {
      global.navigator.storage.persist().catch(() => {});
    }

    let saved = await idbGet(STATE_KEY);
    let loadedFromIdb = Boolean(saved);
    if (!saved && global.LEXFLOW_SEED_STATE) {
      saved = cloneDeep(global.LEXFLOW_SEED_STATE);
      await idbSet(STATE_KEY, saved);
      setUnsavedMeta({
        dirtyCount: 0,
        lastSavedAt: saved.exported_at || new Date().toISOString()
      });
    }
    _memoryState = normalizeState(saved);
    return { state: _memoryState, loadedFromIdb };
  }

  function getState() {
    if (!_memoryState) {
      _memoryState = normalizeState(global.LEXFLOW_SEED_STATE ? cloneDeep(global.LEXFLOW_SEED_STATE) : null);
    }
    return _memoryState;
  }

  async function saveState(markDirty = true) {
    if (!_memoryState) return;
    _memoryState.exported_at = new Date().toISOString();
    await idbSet(STATE_KEY, _memoryState);
    if (markDirty) {
      const meta = getUnsavedMeta();
      meta.dirtyCount = (meta.dirtyCount || 0) + 1;
      setUnsavedMeta(meta);
    }
    if (typeof global.onLexFlowStorageChange === "function") {
      global.onLexFlowStorageChange(getUnsavedMeta());
    }
  }

  function exportLogFile() {
    const state = cloneDeep(getState());
    state.exported_at = new Date().toISOString();

    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
    const filename = `lexflow_log_${stamp}.json`;

    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    const meta = { dirtyCount: 0, lastSavedAt: state.exported_at };
    setUnsavedMeta(meta);
    if (typeof global.onLexFlowStorageChange === "function") {
      global.onLexFlowStorageChange(meta);
    }
    return filename;
  }

  async function importLogObject(obj) {
    if (!obj || typeof obj !== "object" || (!obj.decks && !obj.deck_progress && !obj.reviews)) {
      throw new Error("Tệp JSON không đúng định dạng Log của LexFlow!");
    }
    _memoryState = normalizeState(obj);
    await idbSet(STATE_KEY, _memoryState);
    const meta = { dirtyCount: 0, lastSavedAt: obj.exported_at || new Date().toISOString() };
    setUnsavedMeta(meta);
    if (typeof global.onLexFlowStorageChange === "function") {
      global.onLexFlowStorageChange(meta);
    }
    return _memoryState;
  }

  function supportsFilePicker() {
    return Boolean(typeof global.showOpenFilePicker === "function" && global.isSecureContext);
  }

  async function saveFileHandle(key, handle) {
    if (!key || !handle) return;
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
        const store = tx.objectStore(HANDLE_STORE_NAME);
        const req = store.put(
          { handle, name: handle.name || "", savedAt: new Date().toISOString() },
          key
        );
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (_) {}
  }

  async function getFileHandleRecord(key) {
    if (!key) return null;
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(HANDLE_STORE_NAME, "readonly");
        const store = tx.objectStore(HANDLE_STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return null;
    }
  }

  async function removeFileHandle(key) {
    if (!key) return;
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
        const store = tx.objectStore(HANDLE_STORE_NAME);
        const req = store.delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (_) {}
  }

  async function clearAllFileHandles() {
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
        const store = tx.objectStore(HANDLE_STORE_NAME);
        const req = store.clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (_) {}
  }

  async function resetToSeedState() {
    if (!global.LEXFLOW_SEED_STATE) {
      throw new Error("Không tìm thấy dữ liệu gốc ban đầu.");
    }
    await clearAllFileHandles();
    return importLogObject(cloneDeep(global.LEXFLOW_SEED_STATE));
  }

  function downloadCsvFile(filename, headers, rows) {
    const escapeCell = (val) => {
      const s = String(val == null ? "" : val);
      if (/[",\r\n]/.test(s)) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    };
    const lines = [headers.map(escapeCell).join(",")];
    for (const r of rows) {
      lines.push(headers.map((h) => escapeCell(r[h] || "")).join(","));
    }
    // Add UTF-8 BOM so Excel opens Vietnamese cleanly
    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  global.LexStorage = {
    initState,
    getState,
    saveState,
    exportLogFile,
    importLogObject,
    resetToSeedState,
    getUnsavedMeta,
    downloadCsvFile,
    defaultSettings,
    cloneDeep,
    supportsFilePicker,
    saveFileHandle,
    getFileHandleRecord,
    removeFileHandle,
    clearAllFileHandles
  };
})(window);
