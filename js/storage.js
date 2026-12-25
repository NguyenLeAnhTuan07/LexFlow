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
  const AUTO_LOG_HANDLE_KEY = "auto_log:default";
  const STATE_KEY = "lexflow_state_v1";
  const PRE_FSRS_BACKUP_KEY = "lexflow_state_pre_fsrs_backup";
  const UNSAVED_KEY = "lexflow_unsaved_meta_v1";

  let _dbPromise = null;
  let _memoryState = null;
  let _loadedFromIdb = false;
  let _initialized = false;

  function cloneDeep(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function defaultSettings() {
    return {
      theme: "midnight",       // midnight | emerald | sunset | rose | amoled | ocean | nord | espresso | light | sakura | paper | mint | custom
      customBg: "#111827",
      customSurface: "#1f2937",
      customText: "#f3f4f6",
      accentColor: "#3b82f6",
      bgImage: "",             // DataURL or URL for custom wallpaper
      bgOverlay: 0.78,         // 0.3 .. 0.95 dark/light readability veil
      bgBlur: 4,               // px blur on wallpaper
      fontFamily: "sans",      // sans | serif | mono
      cardScale: "normal",     // compact | normal | large
      surfaceStyle: "glass",   // glass | solid
      uiBlur: 16,              // 0 .. 32 px frosted glass blur
      autoSpeak: true,
      ttsLang: "en-US",        // en-US | en-GB
      ttsRate: 0.95,
      soundFx: true,
      autoNextSpeed: "normal", // fast | normal | slow | manual
      skipFlashcard: false,
      fsrsRetention: 0.9,      // tỉ lệ nhớ mục tiêu của FSRS (0.8 .. 0.95)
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

  function defaultGrammarProgress() {
    return {
      mastered: {},        // { [tenseId]: true }
      tense_stats: {},     // { [tenseId]: { correct: 0, wrong: 0 } }
      mistakes: [],        // [exerciseId, ...]
      custom_exercises: [] // AI-imported / custom grammar exercises
    };
  }

  function defaultPetState() {
    return {
      enabled: true,
      mode: "roam", // "roam" | "stay"
      stayX: null,
      stayY: null,
      avoidCenter: false,
      name: "Mochi",
      breed: "orange",
      coins: 60,
      totalEarnedCoins: 60,
      xp: 0,
      hunger: 82,
      happiness: 85,
      energy: 90,
      lastTickAt: Date.now(),
      lastDailyBonusDate: null,
      inventory: { dry_fish: 2, milk: 1 },
      ownedToys: ["yarn_ball"],
      placedToys: ["yarn_ball"],
      propPositions: {},
      ownedAccessories: [],
      equippedAccessory: null,
      ownedBreeds: ["orange"],
      stats: { mealsFed: 0, petsGiven: 0, toysPlayed: 0 }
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
      srs_cards: {},
      rel_cards: { synonym: {}, antonym: {} },
      rel_progress: {
        synonym: defaultRelProgress(),
        antonym: defaultRelProgress()
      },
      mistakes: [],
      quiz_mistakes: [],
      synonym_mistakes: [],
      antonym_mistakes: [],
      grammar_progress: defaultGrammarProgress(),
      stats: {},
      session_logs: [],
      settings: defaultSettings(),
      pet: defaultPetState()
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
      const idbVal = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (idbVal !== undefined) return idbVal;
    } catch (_) {}
    // Fallback to localStorage if IDB blocked or empty after fallback write
    try {
      const raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : undefined;
    } catch (_) {
      return undefined;
    }
  }

  async function idbSet(key, value) {
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || req.error);
        tx.onabort = () => reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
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
    const gp = Object.assign(defaultGrammarProgress(), s.grammar_progress || {});
    gp.mastered = gp.mastered && typeof gp.mastered === "object" ? gp.mastered : {};
    gp.tense_stats = gp.tense_stats && typeof gp.tense_stats === "object" ? gp.tense_stats : {};
    gp.mistakes = Array.isArray(gp.mistakes) ? gp.mistakes : [];
    gp.custom_exercises = Array.isArray(gp.custom_exercises) ? gp.custom_exercises : [];
    s.grammar_progress = gp;
    s.stats = s.stats || {};
    s.session_logs = Array.isArray(s.session_logs) ? s.session_logs : [];
    s.settings = Object.assign(defaultSettings(), s.settings || {});
    const clampNeed = (v, fallback) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : fallback;
    };
    const pDef = defaultPetState();
    const pRaw = s.pet && typeof s.pet === "object" ? s.pet : {};
    const pet = Object.assign(pDef, pRaw);
    pet.enabled = pet.enabled !== false;
    if (pRaw.mode === "hidden") {
      pet.enabled = false;
      pet.mode = "roam";
    } else if (pRaw.mode === "corner") {
      pet.mode = "stay";
    } else {
      pet.mode = pRaw.mode === "stay" ? "stay" : "roam";
    }
    pet.stayX = pRaw.stayX !== null && pRaw.stayX !== undefined && Number.isFinite(Number(pRaw.stayX)) ? Number(pRaw.stayX) : null;
    pet.stayY = pRaw.stayY !== null && pRaw.stayY !== undefined && Number.isFinite(Number(pRaw.stayY)) ? Number(pRaw.stayY) : null;
    pet.avoidCenter = Boolean(pRaw.avoidCenter);
    pet.name = typeof pet.name === "string" && pet.name.trim() ? pet.name.trim().slice(0, 24) : "Mochi";
    pet.breed = typeof pet.breed === "string" && pet.breed ? pet.breed : "orange";
    pet.coins = Math.max(0, Math.floor(Number(pet.coins) || 0));
    pet.totalEarnedCoins = Math.max(pet.coins, Math.floor(Number(pet.totalEarnedCoins) || 0));
    pet.xp = Math.max(0, Math.floor(Number(pet.xp) || 0));
    pet.hunger = clampNeed(pRaw.hunger, 82);
    pet.happiness = clampNeed(pRaw.happiness, 85);
    pet.energy = clampNeed(pRaw.energy, 90);
    pet.lastTickAt = Number.isFinite(Number(pRaw.lastTickAt)) ? Number(pRaw.lastTickAt) : Date.now();
    pet.lastDailyBonusDate = typeof pet.lastDailyBonusDate === "string" ? pet.lastDailyBonusDate : null;
    pet.inventory = pet.inventory && typeof pet.inventory === "object" && !Array.isArray(pet.inventory) ? pet.inventory : {};
    pet.ownedToys = Array.isArray(pet.ownedToys) ? pet.ownedToys : ["yarn_ball"];
    pet.placedToys = Array.isArray(pet.placedToys) ? pet.placedToys : ["yarn_ball"];
    const normPropPos = {};
    if (pRaw.propPositions && typeof pRaw.propPositions === "object" && !Array.isArray(pRaw.propPositions)) {
      for (const [tid, pos] of Object.entries(pRaw.propPositions)) {
        if (!pos || typeof pos !== "object") continue;
        const px = Number(pos.x);
        if (!Number.isFinite(px)) continue;
        const pyRaw = pos.y;
        const py = pyRaw === null || pyRaw === undefined ? null : Number(pyRaw);
        normPropPos[tid] = {
          x: Math.round(px),
          y: py !== null && Number.isFinite(py) ? Math.round(py) : null
        };
      }
    }
    pet.propPositions = normPropPos;
    pet.ownedAccessories = Array.isArray(pet.ownedAccessories) ? pet.ownedAccessories : [];
    pet.equippedAccessory = typeof pet.equippedAccessory === "string" ? pet.equippedAccessory : null;
    pet.ownedBreeds = Array.isArray(pet.ownedBreeds) ? pet.ownedBreeds : ["orange"];
    if (!pet.ownedBreeds.includes("orange")) pet.ownedBreeds.unshift("orange");
    const stRaw = pRaw.stats && typeof pRaw.stats === "object" ? pRaw.stats : {};
    pet.stats = {
      mealsFed: Math.max(0, Math.floor(Number(stRaw.mealsFed) || 0)),
      petsGiven: Math.max(0, Math.floor(Number(stRaw.petsGiven) || 0)),
      toysPlayed: Math.max(0, Math.floor(Number(stRaw.toysPlayed) || 0))
    };
    s.pet = pet;
    global.LexFSRS.migrateState(s);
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
    _loadedFromIdb = loadedFromIdb;
    if (!saved && global.LEXFLOW_SEED_STATE) {
      saved = cloneDeep(global.LEXFLOW_SEED_STATE);
      await idbSet(STATE_KEY, saved);
      setUnsavedMeta({
        dirtyCount: 0,
        lastSavedAt: saved.exported_at || new Date().toISOString()
      });
    }
    const needsUpgrade = Boolean(saved) && saved.srs_version !== global.LexFSRS.SRS_VERSION;
    if (needsUpgrade && !saved.srs_version && loadedFromIdb) {
      // Giữ nguyên bản dữ liệu 4 mốc cũ trước khi chuyển sang FSRS
      await idbSet(PRE_FSRS_BACKUP_KEY, cloneDeep(saved));
    }
    _memoryState = normalizeState(saved);
    _initialized = true;
    if (needsUpgrade) await idbSet(STATE_KEY, _memoryState);
    return { state: _memoryState, loadedFromIdb };
  }

  function getState() {
    if (!_memoryState) {
      _memoryState = normalizeState(global.LEXFLOW_SEED_STATE ? cloneDeep(global.LEXFLOW_SEED_STATE) : null);
    }
    return _memoryState;
  }

  let _saveTimer = null;

  // Ghi ngay phần đang chờ (gọi khi ẩn/đóng tab)
  function flushState() {
    if (!_saveTimer) return Promise.resolve();
    clearTimeout(_saveTimer);
    _saveTimer = null;
    return idbSet(STATE_KEY, _memoryState);
  }

  // Một câu trả lời gọi saveState nhiều lần → gộp thành một lần ghi IndexedDB
  function saveState(markDirty = true) {
    if (!_memoryState || !_initialized) return;
    _memoryState.exported_at = new Date().toISOString();
    if (!_saveTimer) _saveTimer = setTimeout(flushState, 0);
    if (markDirty) {
      const meta = getUnsavedMeta();
      meta.dirtyCount = (meta.dirtyCount || 0) + 1;
      setUnsavedMeta(meta);
    }
    if (typeof global.onLexFlowStorageChange === "function") {
      global.onLexFlowStorageChange(getUnsavedMeta(), Boolean(markDirty));
    }
  }

  global.addEventListener("pagehide", flushState);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushState();
  });

  // ── Âm thanh / ảnh từ Anki: CSDL riêng, không nằm trong file Log .json ──
  const MEDIA_DB_NAME = "LexFlowMediaDB";
  const MEDIA_STORE = "media";
  let _mediaDbPromise = null;

  function openMediaDB() {
    if (!_mediaDbPromise) {
      _mediaDbPromise = new Promise((resolve, reject) => {
        const req = global.indexedDB.open(MEDIA_DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(MEDIA_STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return _mediaDbPromise;
  }

  async function mediaTx(mode, run) {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE, mode);
      const req = run(tx.objectStore(MEDIA_STORE));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("Không đủ dung lượng lưu trữ"));
    });
  }

  const deckMediaRange = (deckId) => IDBKeyRange.bound(`${deckId}::`, `${deckId}::\uffff`);

  function putMediaBatch(entries) {
    return mediaTx("readwrite", (store) => {
      for (const [key, blob] of entries) store.put(blob, key);
    });
  }

  async function getMedia(key) {
    try {
      return (await mediaTx("readonly", (store) => store.get(key))) || null;
    } catch (_) {
      return null;
    }
  }

  async function removeDeckMedia(deckId) {
    try {
      await mediaTx("readwrite", (store) => store.delete(deckMediaRange(deckId)));
    } catch (_) {}
  }

  function serializeStateForExport() {
    const state = cloneDeep(getState());
    state.exported_at = new Date().toISOString();
    return {
      state,
      json: JSON.stringify(state, null, 2)
    };
  }

  function exportLogFile() {
    const { state, json } = serializeStateForExport();

    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
    const filename = `lexflow_log_${stamp}.json`;

    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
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
    if (!obj || typeof obj !== "object" || (!obj.decks && !obj.deck_progress && !obj.reviews && !obj.srs_cards)) {
      throw new Error("Tệp JSON không đúng định dạng Log của LexFlow!");
    }
    clearTimeout(_saveTimer);
    _saveTimer = null;
    _memoryState = normalizeState(obj);
    _initialized = true;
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

  function supportsAutoLogPicker() {
    return Boolean(typeof global.showSaveFilePicker === "function" && global.isSecureContext);
  }

  async function getAutoLogInfo() {
    const rec = await getFileHandleRecord(AUTO_LOG_HANDLE_KEY);
    if (!rec || !rec.handle) return { linked: false, name: "", permission: "none" };
    let permission = "prompt";
    try {
      permission = await rec.handle.queryPermission({ mode: "readwrite" });
    } catch (_) {
      permission = "denied";
    }
    return {
      linked: true,
      name: rec.name || rec.handle.name || "lexflow_auto_log.json",
      handle: rec.handle,
      permission
    };
  }

  async function writeAutoLogNow({ requestPermission = false } = {}) {
    const rec = await getFileHandleRecord(AUTO_LOG_HANDLE_KEY);
    if (!rec || !rec.handle) return { status: "unlinked" };
    const name = rec.name || rec.handle.name || "lexflow_auto_log.json";
    try {
      let perm = await rec.handle.queryPermission({ mode: "readwrite" });
      if (perm === "prompt" && requestPermission) {
        perm = await rec.handle.requestPermission({ mode: "readwrite" });
      }
      if (perm !== "granted") {
        return {
          status: perm === "prompt" ? "needs_permission" : "broken",
          name,
          reason: `Chưa được cấp quyền ghi vào file "${name}".`
        };
      }
      const { state, json } = serializeStateForExport();
      const writable = await rec.handle.createWritable();
      await writable.write(json);
      await writable.close();
      setUnsavedMeta({ dirtyCount: 0, lastSavedAt: state.exported_at });
      return { status: "saved", name, savedAt: state.exported_at };
    } catch (err) {
      return {
        status: "broken",
        name,
        reason: `Không ghi được vào file "${name}" (${err && err.message ? err.message : "mất đường dẫn hoặc file bị xóa"}).`
      };
    }
  }

  async function syncAutoLogOnStartup({ requestPermission = false } = {}) {
    const rec = await getFileHandleRecord(AUTO_LOG_HANDLE_KEY);
    if (!rec || !rec.handle) return { status: "unlinked" };
    const name = rec.name || rec.handle.name || "lexflow_auto_log.json";
    try {
      let perm = await rec.handle.queryPermission({ mode: "readwrite" });
      if (perm === "prompt" && requestPermission) {
        perm = await rec.handle.requestPermission({ mode: "readwrite" });
      }
      if (perm === "prompt") {
        return { status: "needs_permission", name };
      }
      if (perm !== "granted") {
        return {
          status: "broken",
          name,
          reason: `Không còn quyền đọc/ghi file Log tự động "${name}".`
        };
      }

      const file = await rec.handle.getFile();
      if (file.size === 0) {
        await writeAutoLogNow();
        return { status: "initialized", name: file.name || name };
      }

      const text = await file.text();
      let obj;
      try {
        obj = JSON.parse(text);
      } catch (_) {
        return {
          status: "invalid",
          name: file.name || name,
          reason: `File "${file.name || name}" không phải JSON hợp lệ.`
        };
      }
      if (!obj || typeof obj !== "object" || (!obj.decks && !obj.deck_progress && !obj.reviews && !obj.srs_cards)) {
        return {
          status: "invalid",
          name: file.name || name,
          reason: `File "${file.name || name}" không đúng định dạng Log của LexFlow.`
        };
      }

      const fileTime = Date.parse(obj.exported_at || "") || 0;
      const curTime = Date.parse((getState() && getState().exported_at) || "") || 0;
      if (!_loadedFromIdb || (fileTime && fileTime > curTime)) {
        await importLogObject(obj);
        _loadedFromIdb = true;
        return { status: "loaded", name: file.name || name };
      }
      if (curTime > fileTime) {
        await writeAutoLogNow();
        return { status: "pushed", name: file.name || name };
      }
      setUnsavedMeta({ dirtyCount: 0, lastSavedAt: getState().exported_at || new Date().toISOString() });
      return { status: "in_sync", name: file.name || name };
    } catch (err) {
      return {
        status: "broken",
        name,
        reason: `Không mở được file Log tự động "${name}" (file có thể đã bị xóa, đổi tên hoặc chuyển sang thư mục khác).`
      };
    }
  }

  async function bindAutoLogHandle(handle) {
    if (!handle) return null;
    await saveFileHandle(AUTO_LOG_HANDLE_KEY, handle);
    return handle.name || "lexflow_auto_log.json";
  }

  async function unbindAutoLogHandle() {
    await removeFileHandle(AUTO_LOG_HANDLE_KEY);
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
    flushState,
    putMediaBatch,
    getMedia,
    removeDeckMedia,
    exportLogFile,
    importLogObject,
    resetToSeedState,
    getUnsavedMeta,
    downloadCsvFile,
    defaultSettings,
    defaultPetState,
    cloneDeep,
    supportsFilePicker,
    supportsAutoLogPicker,
    serializeStateForExport,
    getAutoLogInfo,
    writeAutoLogNow,
    syncAutoLogOnStartup,
    bindAutoLogHandle,
    unbindAutoLogHandle,
    saveFileHandle,
    getFileHandleRecord,
    removeFileHandle,
    clearAllFileHandles
  };
})(window);
