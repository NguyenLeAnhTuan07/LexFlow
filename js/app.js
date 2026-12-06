/**
 * app.js — LexFlow Pure Web UI Controller
 * Connects IndexedDB + Method B Save/Restore Log, Item-Level SRS, 3-Step Reflex Trainer,
 * Quiz Mode, Vocab/Quiz Editors, and 7-Day Stats & Log Viewer.
 */
(function (global) {
  "use strict";

  const {
    REVIEW_STAGES,
    STAGE_LABELS,
    NEXT_STAGE,
    STEP_FLASHCARD,
    STEP_MC,
    STEP_TYPING_EN,
    getDeckStats,
    setDeckDailyLimit,
    resetDeckProgress,
    getReviewSummary,
    getDueStages,
    getMistakes,
    getWeeklyStats,
    getTotalStats,
    deckKeyStr,
    shuffleArray,
    WordTrainer
  } = global.LexSRS;

  // ── App State ─────────────────────────────────────────────
  let activeTab = "learn";
  let trainer = null;
  let fcFlipped = false;
  let mcAnswered = false;
  let currentMcChoices = [];
  let waitingForNext = false;
  let sessionCompleted = false;
  let autoNextTimer = null;

  // Quiz state
  let quizQuestions = [];
  let quizInMistakeMode = false;
  let quizQueue = [];
  let quizCurrent = null;
  let quizTotalSession = 0;
  let quizCorrect = 0;
  let quizWrong = 0;
  let quizAnswered = false;
  let quizTimerId = null;
  let quizAutoNextId = null;
  let quizEditorDeckName = null;
  let vocabEditorDeckId = null;
  let relEditorDeckName = null;
  let pendingRelinkCallback = null;
  let autoLogWriteTimer = null;
  let autoLogWarnedNeedPerm = false;

  // Synonyms & Antonyms state
  let relMode = "synonym"; // "synonym" | "antonym"
  let relRowsPool = [];
  let relItemsPool = [];
  let relQueue = [];
  let relCurrent = null;
  let relTotalSession = 0;
  let relCorrect = 0;
  let relWrong = 0;
  let relAnswered = false;
  let relWaitingForNext = false;
  let relAutoNextId = null;
  let relSourceType = "daily"; // "daily" | "review" | "mistake"
  let relStudyMode = "daily";  // "daily" | "today" | "learned" | "all"
  let relStage = null;
  let relFailedKeys = new Set();
  let relPassedCount = 0;

  const $ = (id) => document.getElementById(id);

  // ── Toast Notifications ───────────────────────────────────
  function showToast(msg, type = "info", duration = 3400) {
    const stack = $("toast-stack");
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  // ── Settings, Sound FX & Speech Pronunciation ─────────────
  let _audioCtx = null;

  function getSettings() {
    const st = global.LexStorage.getState();
    return Object.assign(global.LexStorage.defaultSettings(), st.settings || {});
  }

  function parseHexRgb(hex) {
    const clean = String(hex || "").replace("#", "");
    const full = clean.length === 3 ? clean.replace(/(.)/g, "$1$1") : clean;
    const num = parseInt(full, 16);
    if (Number.isNaN(num) || full.length !== 6) return { r: 59, g: 130, b: 246 };
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function hexToRgba(hex, alpha) {
    const { r, g, b } = parseHexRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function mixHex(hexA, hexB, weightB = 0.5) {
    const a = parseHexRgb(hexA);
    const b = parseHexRgb(hexB);
    const w = Math.max(0, Math.min(1, weightB));
    const toHex = (n) => Math.round(n).toString(16).padStart(2, "0");
    return `#${toHex(a.r * (1 - w) + b.r * w)}${toHex(a.g * (1 - w) + b.g * w)}${toHex(a.b * (1 - w) + b.b * w)}`;
  }

  function isLightHex(hex) {
    const { r, g, b } = parseHexRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150;
  }

  const LIGHT_THEMES = new Set(["light", "sakura", "paper", "mint"]);
  const CUSTOM_THEME_VARS = [
    "--bg", "--bg-grad", "--surface", "--surface-2", "--surface-3",
    "--header-bg", "--border", "--text", "--text-muted",
    "--glass-surface", "--glass-surface-2", "--glass-border", "--glass-highlight", "--ambient-bg"
  ];

  function applyPersonalizationSettings() {
    const s = getSettings();
    const root = document.documentElement;
    const theme = s.theme || "midnight";
    const accent = s.accentColor || "#3b82f6";
    const customBg = s.customBg || "#111827";
    const customSurface = s.customSurface || "#1f2937";
    const customText = s.customText || "#f3f4f6";
    const isLight = theme === "custom" ? isLightHex(customBg) : LIGHT_THEMES.has(theme);

    root.setAttribute("data-theme", theme);
    root.setAttribute("data-scheme", isLight ? "light" : "dark");
    root.setAttribute("data-font", s.fontFamily || "sans");
    root.setAttribute("data-scale", s.cardScale || "normal");
    root.setAttribute("data-surface", s.surfaceStyle || "glass");

    if (theme === "custom") {
      const s2 = mixHex(customSurface, customText, isLight ? 0.05 : 0.07);
      const s3 = mixHex(customSurface, customText, isLight ? 0.11 : 0.14);
      root.style.setProperty("--bg", customBg);
      root.style.setProperty("--bg-grad", `radial-gradient(circle at top center, ${mixHex(customBg, accent, 0.14)} 0%, ${customBg} 65%)`);
      root.style.setProperty("--surface", customSurface);
      root.style.setProperty("--surface-2", s2);
      root.style.setProperty("--surface-3", s3);
      root.style.setProperty("--header-bg", hexToRgba(customBg, 0.88));
      root.style.setProperty("--border", hexToRgba(customText, isLight ? 0.15 : 0.16));
      root.style.setProperty("--text", customText);
      root.style.setProperty("--text-muted", mixHex(customText, customBg, 0.36));
      root.style.setProperty("--glass-surface", hexToRgba(customSurface, isLight ? 0.68 : 0.58));
      root.style.setProperty("--glass-surface-2", hexToRgba(s2, isLight ? 0.74 : 0.62));
      root.style.setProperty("--glass-border", hexToRgba(customText, isLight ? 0.12 : 0.13));
      root.style.setProperty("--glass-highlight", isLight ? "rgba(255, 255, 255, 0.85)" : "rgba(255, 255, 255, 0.08)");
      root.style.setProperty(
        "--ambient-bg",
        `radial-gradient(680px circle at 12% 10%, ${hexToRgba(accent, isLight ? 0.18 : 0.24)}, transparent 58%), ` +
        `radial-gradient(600px circle at 88% 22%, ${hexToRgba(customSurface, isLight ? 0.25 : 0.3)}, transparent 60%), ${customBg}`
      );
    } else {
      CUSTOM_THEME_VARS.forEach((v) => root.style.removeProperty(v));
    }

    root.style.setProperty("--primary", accent);
    root.style.setProperty("--primary-hover", accent);
    root.style.setProperty("--primary-soft", hexToRgba(accent, 0.18));
    root.style.setProperty("--bg-overlay", String(s.bgOverlay ?? 0.78));
    root.style.setProperty("--bg-blur", `${s.bgBlur ?? 4}px`);
    root.style.setProperty("--ui-blur", `${Number(s.uiBlur ?? 16)}px`);

    const layer = $("bg-wallpaper-layer");
    if (s.bgImage) {
      layer.style.backgroundImage = `url("${s.bgImage}")`;
      document.body.classList.add("has-wallpaper");
    } else {
      layer.style.backgroundImage = "";
      document.body.classList.remove("has-wallpaper");
    }

    const mottoEl = $("user-motto-label");
    if (mottoEl) {
      const parts = [];
      if (s.userName && s.userName.trim()) parts.push(`👋 ${s.userName.trim()}`);
      if (s.motto && s.motto.trim()) parts.push(s.motto.trim());
      if (parts.length) {
        mottoEl.textContent = parts.join(" — ");
        mottoEl.classList.remove("hidden");
      } else {
        mottoEl.textContent = "";
        mottoEl.classList.add("hidden");
      }
    }
  }

  function playSfx(kind) {
    const s = getSettings();
    if (!s.soundFx) return;
    const AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!_audioCtx) _audioCtx = new AudioCtx();
      if (_audioCtx.state === "suspended") _audioCtx.resume();
      const now = _audioCtx.currentTime;
      if (kind === "correct") {
        [523.25, 659.25].forEach((freq, i) => {
          const osc = _audioCtx.createOscillator();
          const gain = _audioCtx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + i * 0.08);
          gain.gain.setValueAtTime(0.08, now + i * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.16);
          osc.connect(gain);
          gain.connect(_audioCtx.destination);
          osc.start(now + i * 0.08);
          osc.stop(now + i * 0.08 + 0.17);
        });
      } else {
        const osc = _audioCtx.createOscillator();
        const gain = _audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.linearRampToValueAtTime(160, now + 0.18);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.connect(gain);
        gain.connect(_audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.21);
      }
    } catch (_) {}
  }

  async function speakEnglish(text, e, force = true) {
    if (e) e.stopPropagation();
    const s = getSettings();
    if (!force && !s.autoSpeak) return;
    if (!text) return;

    const preferredAccent = s.ttsLang === "en-GB" ? "UK" : "US";
    const voices = global.speechSynthesis && typeof global.speechSynthesis.getVoices === "function"
      ? global.speechSynthesis.getVoices()
      : [];

    // If OS has no Web Speech voices (e.g. Linux without TTS), try real-human dictionary audio first
    if ((!global.speechSynthesis || !voices.length) && global.LexDict) {
      const played = await global.LexDict.trySpeakWithDictAudio(text, preferredAccent);
      if (played) return;
    }

    if (!global.speechSynthesis) return;
    try {
      global.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(String(text));
      utter.lang = s.ttsLang || "en-US";
      utter.rate = Number(s.ttsRate) || 0.95;
      global.speechSynthesis.speak(utter);
    } catch (_) {}
  }

  function getAutoNextDelay(isCorrect) {
    const speed = getSettings().autoNextSpeed || "normal";
    if (speed === "manual") return null;
    if (speed === "fast") return isCorrect ? 450 : 1100;
    if (speed === "slow") return isCorrect ? 1800 : 3200;
    return isCorrect ? 950 : 1900;
  }

  // ── Storage Status Pill (Method B Indicator) ──────────────
  function renderStorageStatus(meta) {
    const m = meta || global.LexStorage.getUnsavedMeta();
    const pill = $("log-status-pill");
    const dot = $("log-status-dot");
    const btn = $("btn-save-log");
    if (!pill || !btn) return;

    if (m.dirtyCount > 0) {
      pill.className = "log-status-pill dirty";
      pill.textContent = `🟡 Chưa xuất file (+${m.dirtyCount} thay đổi)`;
      if (dot) dot.className = "status-dot dirty";
      if (!btn.classList.contains("menu-item")) {
        btn.classList.remove("btn-outline", "btn-primary");
        btn.classList.add("btn-amber");
      }
    } else {
      pill.className = "log-status-pill clean";
      let timeTxt = "";
      if (m.lastSavedAt) {
        const d = new Date(m.lastSavedAt);
        if (!Number.isNaN(d.getTime())) {
          const pad = (n) => String(n).padStart(2, "0");
          timeTxt = ` lúc ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        }
      }
      pill.textContent = `✅ Log đã sao lưu${timeTxt}`;
      if (dot) dot.className = "status-dot clean";
      if (!btn.classList.contains("menu-item")) {
        btn.classList.remove("btn-amber");
        btn.classList.add("btn-primary");
      }
    }
  }
  global.onLexFlowStorageChange = function (meta, markDirty) {
    renderStorageStatus(meta);
    if (markDirty) scheduleAutoLogWrite();
  };

  // ── Auto-Log File Sync (File System Access API) ───────────
  async function refreshAutoLogUI() {
    const btn = $("btn-auto-log");
    const banner = $("auto-log-banner");
    const bannerText = $("auto-log-banner-text");
    if (!btn) return;
    const isMenu = btn.classList.contains("menu-item");

    const info = await global.LexStorage.getAutoLogInfo();
    if (!info.linked) {
      btn.textContent = "📌 Log tự động";
      btn.className = isMenu ? "menu-item" : "btn btn-outline btn-sm";
      if (banner) banner.classList.add("hidden");
      return;
    }

    if (info.permission === "granted") {
      btn.textContent = `📌 Tự lưu: ${info.name}`;
      btn.className = isMenu ? "menu-item menu-item-primary" : "btn btn-success btn-sm";
      if (banner) banner.classList.add("hidden");
    } else if (info.permission === "prompt") {
      btn.textContent = "🔒 Cấp quyền Log tự động";
      btn.className = isMenu ? "menu-item menu-item-primary" : "btn btn-amber btn-sm";
      if (banner && bannerText) {
        bannerText.textContent = `📌 File Log tự động "${info.name}" đang chờ xác nhận quyền đọc/ghi — bấm để tự nạp & bật đồng bộ hai chiều.`;
        banner.classList.remove("hidden");
      }
    } else {
      btn.textContent = "⚠️ Lỗi Log tự động";
      btn.className = isMenu ? "menu-item menu-item-danger" : "btn btn-danger btn-sm";
      if (banner) banner.classList.add("hidden");
    }
  }

  function scheduleAutoLogWrite() {
    if (autoLogWriteTimer) clearTimeout(autoLogWriteTimer);
    autoLogWriteTimer = setTimeout(() => {
      autoLogWriteTimer = null;
      flushAutoLogWrite();
    }, 500);
  }

  async function flushAutoLogWrite(requestPermission = false) {
    const res = await global.LexStorage.writeAutoLogNow({ requestPermission });
    if (res.status === "unlinked") return res;
    if (res.status === "saved") {
      autoLogWarnedNeedPerm = false;
      renderStorageStatus();
      await refreshAutoLogUI();
    } else if (res.status === "needs_permission") {
      if (!autoLogWarnedNeedPerm) {
        autoLogWarnedNeedPerm = true;
        await refreshAutoLogUI();
      }
    } else if (res.status === "broken") {
      await refreshAutoLogUI();
      openMissingAutoLogModal(res.name, res.reason);
    }
    return res;
  }

  function openMissingAutoLogModal(name, reason) {
    openModal({
      title: "⚠️ Không mở được file Log tự động",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
          File Log tự động: <strong>${escapeHtml(name || "lexflow_auto_log.json")}</strong><br><br>
          <span style="color:#fca5a5;">${escapeHtml(reason || "Không tìm thấy hoặc không truy cập được file.")}</span><br><br>
          Dữ liệu trong trình duyệt vẫn còn nguyên. Bạn có thể <strong>chọn lại đường dẫn file Log</strong> hoặc <strong>gỡ liên kết</strong> (nút <code>💾 Lưu Log</code> ngoài vẫn dùng bình thường).
        </p>`,
      actions: [
        {
          label: "📂 Chọn lại file Log tự động",
          cls: "btn-primary",
          onClick: () => pickAutoLogFile()
        },
        {
          label: "🗑️ Gỡ liên kết file này",
          cls: "btn-danger",
          onClick: async () => {
            await global.LexStorage.unbindAutoLogHandle();
            await refreshAutoLogUI();
            showToast("Đã gỡ liên kết file Log tự động.", "info");
          }
        },
        { label: "Để sau", cls: "btn-outline" }
      ]
    });
  }

  async function handleAutoLogSyncResult(res, { quietIfInSync = true } = {}) {
    if (!res || res.status === "unlinked") {
      await refreshAutoLogUI();
      return;
    }
    if (res.status === "loaded") {
      renderInitialView();
      await refreshAutoLogUI();
      showToast(`📌 Đã tự động nạp Log từ "${res.name}"!`, "success", 3800);
    } else if (res.status === "pushed") {
      renderStorageStatus();
      await refreshAutoLogUI();
      if (!quietIfInSync) showToast(`📌 Đã ghi tiến độ mới nhất vào "${res.name}"!`, "success");
    } else if (res.status === "initialized") {
      renderStorageStatus();
      await refreshAutoLogUI();
      showToast(`📌 Đã khởi tạo & liên kết Log tự động "${res.name}"!`, "success");
    } else if (res.status === "in_sync") {
      renderStorageStatus();
      await refreshAutoLogUI();
      if (!quietIfInSync) showToast(`📌 Dữ liệu đang đồng bộ với "${res.name}"!`, "info");
    } else if (res.status === "needs_permission") {
      await refreshAutoLogUI();
    } else if (res.status === "broken" || res.status === "invalid") {
      await refreshAutoLogUI();
      openMissingAutoLogModal(res.name, res.reason);
    }
  }

  async function applyExistingAutoLogImport(handle, obj, filename) {
    await global.LexStorage.importLogObject(obj);
    await global.LexStorage.bindAutoLogHandle(handle);
    applyPersonalizationSettings();
    renderSrsBadges();
    renderDeckBar();
    renderQuizDeckList();
    rebuildCombinedQuizPool();
    renderRelationsSetup();
    if (activeTab === "stats") renderStatsTab();
    const state = global.LexStorage.getState();
    if (state.active_deck_id && state.decks[state.active_deck_id]) {
      startTrainer({ sourceType: "deck", deckId: state.active_deck_id, studyMode: "daily" });
    }
    await refreshAutoLogUI();
    showToast(`📌 Đã nạp Log từ "${filename}" và bật tự lưu!`, "success", 4000);
  }

  async function pickAutoLogFile() {
    if (!global.LexStorage.supportsAutoLogPicker()) {
      openModal({
        title: "ℹ️ Trình duyệt chưa hỗ trợ ghi thẳng vào file",
        bodyHtml: `
          <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
            Tính năng tự động ghi đè vào một file trong thư mục yêu cầu <strong>File System Access API</strong> (<code>showSaveFilePicker</code>), hiện chỉ hoạt động khi mở qua <code>https://</code> (như GitHub Pages) hoặc <code>http://localhost</code>.<br><br>
            <strong>Lưu ý cho Brave / Brave Origin:</strong> mặc định Brave tắt API này — bạn cần vào <code>brave://flags/#file-system-access-api</code> chuyển sang <strong>Enabled</strong> rồi Relaunch trình duyệt (và không mở qua <code>file://</code>).<br><br>
            Nếu bạn đang mở qua <code>file://</code> hoặc dùng Firefox, vẫn dùng <strong>💾 Lưu Log</strong> và <strong>📂 Nạp Log</strong> bình thường.
          </p>`,
        actions: [{ label: "Đã hiểu", cls: "btn-primary" }]
      });
      return;
    }
    try {
      const handle = await global.showSaveFilePicker({
        suggestedName: "lexflow_auto_log.json",
        types: [
          {
            description: "LexFlow Auto Log (.json)",
            accept: { "application/json": [".json"] }
          }
        ]
      });
      const existing = await handle.getFile();
      if (existing.size > 0) {
        let parsed = null;
        try {
          const obj = JSON.parse(await existing.text());
          if (obj && typeof obj === "object" && (obj.decks || obj.deck_progress || obj.reviews)) {
            parsed = obj;
          }
        } catch (_) {}
        if (parsed) {
          openModal({
            title: "📌 File Log đã có sẵn dữ liệu",
            bodyHtml: `
              <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
                File <strong>${escapeHtml(existing.name)}</strong> đã có sẵn dữ liệu Log của LexFlow.<br><br>
                Bạn muốn <strong>nạp dữ liệu từ file này vào web</strong> hay <strong>ghi đè tiến độ hiện tại</strong> lên file?
              </p>`,
            actions: [
              {
                label: "📥 Nạp từ file vào web & bật tự lưu",
                cls: "btn-primary",
                onClick: () => applyExistingAutoLogImport(handle, parsed, existing.name)
              },
              {
                label: "💾 Ghi đè tiến độ hiện tại lên file",
                cls: "btn-amber",
                onClick: async () => {
                  await global.LexStorage.bindAutoLogHandle(handle);
                  await flushAutoLogWrite(true);
                  showToast(`📌 Đã liên kết & ghi Log vào "${existing.name}"!`, "success", 3800);
                }
              },
              { label: "Hủy", cls: "btn-outline" }
            ]
          });
          return;
        }
      }
      await global.LexStorage.bindAutoLogHandle(handle);
      const writeRes = await flushAutoLogWrite(true);
      if (writeRes.status === "saved") {
        showToast(`📌 Đã bật tự động lưu & nạp Log vào "${handle.name}"!`, "success", 4000);
      }
    } catch (err) {
      if (err && err.name !== "AbortError") {
        showToast(`Không thể chọn file Log tự động: ${err.message}`, "error", 4200);
      }
    }
  }

  async function openAutoLogManagerModal() {
    const info = await global.LexStorage.getAutoLogInfo();
    if (!info.linked) {
      await pickAutoLogFile();
      return;
    }
    const permText = info.permission === "granted"
      ? "✅ Đang bật tự động ghi & nạp"
      : info.permission === "prompt"
        ? "🔒 Chờ bấm cấp quyền cho phiên mở trình duyệt này"
        : "⚠️ Mất quyền hoặc không tìm thấy file";

    openModal({
      title: "📌 Quản lý File Log tự động",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
          File đang liên kết: <strong>${escapeHtml(info.name)}</strong><br>
          Trạng thái: <strong>${permText}</strong><br><br>
          Mỗi khi bạn học xong hoặc sửa bộ từ, LexFlow sẽ tự động ghi đè vào file này (nút <code>💾 Lưu Log</code> ngoài vẫn dùng độc lập bình thường).
        </p>`,
      actions: [
        {
          label: info.permission === "prompt" ? "🔓 Cấp quyền & Đồng bộ ngay" : "🔄 Ghi Log vào file ngay",
          cls: "btn-primary",
          onClick: async () => {
            if (info.permission === "prompt") {
              const res = await global.LexStorage.syncAutoLogOnStartup({ requestPermission: true });
              await handleAutoLogSyncResult(res, { quietIfInSync: false });
            } else {
              const res = await flushAutoLogWrite(true);
              if (res.status === "saved") showToast(`Đã ghi Log mới nhất vào "${res.name}"!`, "success");
            }
          }
        },
        {
          label: "📥 Nạp lại Log từ file này",
          cls: "btn-outline",
          onClick: async () => {
            try {
              const f = await info.handle.getFile();
              await handleImportLogFile(f);
            } catch (err) {
              openMissingAutoLogModal(info.name, `Không mở được file "${info.name}": ${err.message}`);
            }
          }
        },
        {
          label: "📂 Chọn file Log khác",
          cls: "btn-amber",
          onClick: () => pickAutoLogFile()
        },
        {
          label: "🗑️ Gỡ liên kết tự động",
          cls: "btn-danger",
          onClick: async () => {
            await global.LexStorage.unbindAutoLogHandle();
            await refreshAutoLogUI();
            showToast("Đã tắt tự lưu Log vào file.", "info");
          }
        },
        { label: "Đóng", cls: "btn-outline" }
      ]
    });
  }

  // ── Dictionary Lookup Modal (Free Dictionary API + Cambridge/Oxford) ──
  function getCurrentStudyWord() {
    if (activeTab === "learn" && trainer && trainer.current && !sessionCompleted) {
      return trainer.current.en || "";
    }
    if (activeTab === "relations" && !$("rel-play-area").classList.contains("hidden") && relCurrent) {
      return relCurrent.qWord || "";
    }
    return "";
  }

  function renderDictionaryResult(res) {
    const body = $("dict-result-body");
    const camLink = $("dict-link-cambridge");
    const oxfLink = $("dict-link-oxford");
    if (!body) return;

    const links = res || global.LexDict.buildExternalLinks("");
    if (camLink) camLink.href = links.cambridgeUrl;
    if (oxfLink) oxfLink.href = links.oxfordUrl;

    if (!res || res.empty) {
      body.innerHTML = `<p style="color:var(--text-muted);font-size:0.9rem;">Nhập một từ tiếng Anh ở ô phía trên rồi nhấn <strong>Enter</strong> hoặc <strong>🔍 Tra</strong> để xem IPA, phát âm giọng thật và định nghĩa.</p>`;
      return;
    }

    if (!res.found) {
      const msg = res.offline
        ? res.error
        : `Không tìm thấy mục từ <strong>"${escapeHtml(res.word)}"</strong> trong Free Dictionary API (có thể là cụm từ dài hoặc dạng biến thể).`;
      body.innerHTML = `
        <div class="dict-meaning-block">
          <p style="color:#fca5a5;font-size:0.9rem;margin-bottom:6px;">${msg}</p>
          <p style="color:var(--text-muted);font-size:0.84rem;">Bạn có thể bấm 2 nút <strong>Cambridge</strong> hoặc <strong>Oxford</strong> phía trên để tra trực tiếp từ này trên từ điển chuẩn.</p>
        </div>`;
      return;
    }

    const ipaBadges = [];
    const audioButtons = [];
    const seenIpaText = new Set();
    res.phonetics.forEach((p) => {
      if (p.text && !seenIpaText.has(p.text)) {
        seenIpaText.add(p.text);
        ipaBadges.push(`<span class="dict-ipa">${escapeHtml(p.text)}</span>`);
      }
      if (p.audio) {
        const label = p.accent ? `🔊 ${p.accent}` : "🔊 Nghe";
        audioButtons.push(`<button type="button" class="dict-audio-btn" data-audio="${escapeHtml(p.audio)}">${label}</button>`);
      }
    });

    const meaningsHtml = res.meanings
      .map((m) => {
        const defs = m.definitions
          .map((d) => `
            <li>
              <div>${escapeHtml(d.definition)}</div>
              ${d.example ? `<div class="dict-def-ex">"${escapeHtml(d.example)}"</div>` : ""}
            </li>`)
          .join("");
        return `
          <div class="dict-meaning-block">
            ${m.partOfSpeech ? `<span class="dict-pos-tag">${escapeHtml(m.partOfSpeech)}</span>` : ""}
            <ol class="dict-def-list">${defs}</ol>
          </div>`;
      })
      .join("");

    const synHtml = res.synonyms.length
      ? `<div class="dict-chip-wrap"><span style="font-size:0.8rem;color:var(--text-muted);font-weight:700;">Đồng nghĩa:</span>${res.synonyms
          .map((w) => `<button type="button" class="dict-word-chip" data-lookup="${escapeHtml(w)}">${escapeHtml(w)}</button>`)
          .join("")}</div>`
      : "";
    const antHtml = res.antonyms.length
      ? `<div class="dict-chip-wrap"><span style="font-size:0.8rem;color:var(--text-muted);font-weight:700;">Trái nghĩa:</span>${res.antonyms
          .map((w) => `<button type="button" class="dict-word-chip" data-lookup="${escapeHtml(w)}">${escapeHtml(w)}</button>`)
          .join("")}</div>`
      : "";

    body.innerHTML = `
      <div class="dict-head">
        <span class="dict-headword">${escapeHtml(res.word)}</span>
        ${ipaBadges.join("")}
        ${audioButtons.join("")}
      </div>
      ${meaningsHtml}
      ${synHtml}
      ${antHtml}
    `;

    body.querySelectorAll(".dict-audio-btn").forEach((btn) => {
      btn.onclick = () => global.LexDict.playAudioUrl(btn.dataset.audio);
    });
    body.querySelectorAll(".dict-word-chip").forEach((chip) => {
      chip.onclick = () => {
        const w = chip.dataset.lookup;
        if ($("dict-search-input")) $("dict-search-input").value = w;
        runDictionarySearch(w);
      };
    });
  }

  async function runDictionarySearch(rawWord) {
    const body = $("dict-result-body");
    const camLink = $("dict-link-cambridge");
    const oxfLink = $("dict-link-oxford");
    const clean = global.LexDict.cleanLookupQuery(rawWord);
    const links = global.LexDict.buildExternalLinks(clean);
    if (camLink) camLink.href = links.cambridgeUrl;
    if (oxfLink) oxfLink.href = links.oxfordUrl;

    if (!clean) {
      renderDictionaryResult({ empty: true, ...links });
      return;
    }
    if (body) {
      body.innerHTML = `<p style="color:var(--text-muted);font-size:0.9rem;">⏳ Đang tra từ <strong>"${escapeHtml(clean)}"</strong>...</p>`;
    }
    const res = await global.LexDict.lookup(clean);
    if (!isModalOpen() || !$("dict-result-body")) return;
    renderDictionaryResult(res);
  }

  function openDictionaryModal(initialWord = "", e = null) {
    if (e) e.stopPropagation();
    if (!global.LexDict) return;
    const clean = global.LexDict.cleanLookupQuery(initialWord);
    const links = global.LexDict.buildExternalLinks(clean);

    openModal({
      title: "📖 Tra từ điển nhanh",
      bodyHtml: `
        <div class="dict-search-row">
          <input id="dict-search-input" type="text" class="text-input" value="${escapeHtml(clean)}" placeholder="Nhập từ tiếng Anh cần tra..." autocomplete="off" spellcheck="false" />
          <button id="dict-search-btn" type="button" class="btn btn-primary btn-sm">🔍 Tra</button>
        </div>
        <div class="dict-ext-links">
          <a id="dict-link-cambridge" class="dict-ext-link" href="${escapeHtml(links.cambridgeUrl)}" target="_blank" rel="noopener noreferrer">📘 Mở Cambridge Dictionary ↗</a>
          <a id="dict-link-oxford" class="dict-ext-link" href="${escapeHtml(links.oxfordUrl)}" target="_blank" rel="noopener noreferrer">📕 Mở Oxford Learner's ↗</a>
        </div>
        <div id="dict-result-body" class="dict-result-body"></div>
      `,
      actions: [{ label: "Đóng (Esc)", cls: "btn-outline" }]
    });

    setTimeout(() => {
      const input = $("dict-search-input");
      const btn = $("dict-search-btn");
      if (btn) btn.onclick = () => runDictionarySearch(input ? input.value : "");
      if (input) {
        input.onkeydown = (ev) => {
          if (ev.key === "Enter") {
            ev.preventDefault();
            runDictionarySearch(input.value);
          }
        };
        if (!clean) input.focus();
      }
      runDictionarySearch(clean);
    }, 10);
  }

  // ── Modals ────────────────────────────────────────────────
  function openModal({ title, bodyHtml, actions = [] }) {
    $("modal-title").textContent = title;
    $("modal-body").innerHTML = bodyHtml;
    const footer = $("modal-actions");
    footer.innerHTML = "";
    for (const act of actions) {
      const b = document.createElement("button");
      b.className = `btn ${act.cls || ""}`;
      b.textContent = act.label;
      b.onclick = () => {
        if (act.close !== false) closeModal();
        if (act.onClick) act.onClick();
      };
      footer.appendChild(b);
    }
    $("modal-backdrop").classList.remove("hidden");
  }

  function closeModal() {
    $("modal-backdrop").classList.add("hidden");
  }

  function isModalOpen() {
    return !$("modal-backdrop").classList.contains("hidden");
  }

  // ── Tab Navigation ────────────────────────────────────────
  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll(".nav-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tab);
    });
    document.querySelectorAll(".tab-pane").forEach((p) => {
      p.classList.toggle("hidden", p.id !== `tab-${tab}`);
    });
    if (tab === "stats") renderStatsTab();
    if (tab === "quiz") updateQuizMistakeBadge();
    if (tab === "relations") renderRelationsSetup();
  }

  function promptNewFileModal({ title, placeholder, defaultName, onConfirm }) {
    openModal({
      title,
      bodyHtml: `
        <div class="field-group">
          <label>Tên file (.csv):</label>
          <input id="new-file-name-input" type="text" class="text-input" value="${escapeHtml(defaultName)}" placeholder="${escapeHtml(placeholder)}" />
        </div>`,
      actions: [
        {
          label: "📄 Tạo file",
          cls: "btn-primary",
          onClick: () => {
            const raw = ($("new-file-name-input").value || "").trim();
            if (!raw) return;
            const clean = /\.csv$/i.test(raw) ? raw : `${raw}.csv`;
            onConfirm(clean);
          }
        },
        { label: "Hủy", cls: "btn-outline" }
      ]
    });
    setTimeout(() => {
      const inp = $("new-file-name-input");
      if (!inp) return;
      inp.focus();
      inp.select();
      inp.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const raw = (inp.value || "").trim();
          if (!raw) return;
          const clean = /\.csv$/i.test(raw) ? raw : `${raw}.csv`;
          closeModal();
          onConfirm(clean);
        }
      };
    }, 15);
  }

  // ── SRS Badge Strip ───────────────────────────────────────
  function formatCountdown(targetDate) {
    const diffMs = targetDate.getTime() - Date.now();
    if (diffMs <= 0) return "đến hạn";
    const totalMins = Math.floor(diffMs / 60000);
    if (totalMins >= 1440) {
      const days = Math.floor(totalMins / 1440);
      const hrs = Math.floor((totalMins % 1440) / 60);
      return hrs > 0 ? `${days}d ${hrs}h` : `${days} ngày`;
    }
    if (totalMins >= 60) {
      const hrs = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      return `${hrs}h ${mins}p`;
    }
    const secs = Math.floor((diffMs % 60000) / 1000);
    return `${String(totalMins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function renderSrsBadges() {
    const summary = getReviewSummary();
    for (const stage of REVIEW_STAGES) {
      const card = $(`srs-card-${stage}`);
      const sub = $(`srs-sub-${stage}`);
      const info = summary[stage];
      card.classList.remove("due", "waiting");

      if (info.count === 0) {
        sub.textContent = "0 từ";
      } else if (info.is_due) {
        card.classList.add("due");
        sub.textContent = `🔔 ${info.due_count}/${info.count} từ cần ôn`;
      } else if (info.due_time) {
        card.classList.add("waiting");
        sub.textContent = `📚 ${info.count} từ · còn ${formatCountdown(info.due_time)}`;
      } else {
        sub.textContent = `${info.count} từ`;
      }
    }

    const mistakes = getMistakes();
    const mCard = $("srs-card-mistake");
    const mSub = $("srs-sub-mistake");
    mCard.classList.toggle("mistake-has", mistakes.length > 0);
    mSub.textContent = mistakes.length > 0 ? `⚠️ ${mistakes.length} từ sai` : "0 từ sai";
  }

  // ── Deck Selector & Deck Bar ──────────────────────────────
  function renderDeckBar() {
    const state = global.LexStorage.getState();
    const deckIds = Object.keys(state.decks || {});
    const sel = $("deck-select");
    sel.innerHTML = "";

    if (!deckIds.length) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "— Chưa có bộ từ —";
      sel.appendChild(opt);
      $("deck-prog-pill").textContent = "0/0 từ";
      $("deck-today-pill").textContent = "Hôm nay: 0/15";
      $("btn-deck-limit").disabled = true;
      $("btn-deck-review").disabled = true;
      $("btn-deck-extra").disabled = true;
      $("btn-deck-reset").disabled = true;
      if ($("btn-deck-relink")) $("btn-deck-relink").disabled = true;
      if ($("btn-deck-delete")) $("btn-deck-delete").disabled = true;
      hideVocabSourceBanner();
      return;
    }

    if (!state.active_deck_id || !state.decks[state.active_deck_id]) {
      state.active_deck_id = deckIds[0];
    }

    for (const id of deckIds) {
      const d = state.decks[id];
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = `📚 ${d.name} (${(d.words || []).length} từ)`;
      if (id === state.active_deck_id) opt.selected = true;
      sel.appendChild(opt);
    }

    const stats = getDeckStats(state.active_deck_id);
    $("deck-prog-pill").textContent = `Tiến độ: ${stats.learned}/${stats.total} từ (${stats.percent}%)`;
    $("deck-today-pill").textContent = `🎯 Hôm nay: ${stats.today_learned}/${stats.daily_limit}`;
    $("btn-deck-limit").textContent = `⚙️ ${stats.daily_limit} từ/ngày`;
    $("btn-deck-limit").disabled = false;
    $("btn-deck-review").disabled = stats.learned === 0;
    $("btn-deck-extra").disabled = false;
    $("btn-deck-reset").disabled = false;
    if ($("btn-deck-relink")) $("btn-deck-relink").disabled = false;
    if ($("btn-deck-delete")) $("btn-deck-delete").disabled = false;
  }

  // ── Source File Handles & Missing-File Recovery ───────────
  const PICKER_TYPES_VOCAB = [
    {
      description: "Tệp từ vựng (.csv, .xlsx, .xls, .apkg, .txt, .tsv)",
      accept: {
        "text/csv": [".csv"],
        "text/plain": [".txt", ".tsv"],
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
        "application/vnd.ms-excel": [".xls"],
        "application/zip": [".apkg"]
      }
    }
  ];

  const PICKER_TYPES_TABLE = [
    {
      description: "Tệp bảng (.csv, .xlsx, .xls, .tsv)",
      accept: {
        "text/csv": [".csv"],
        "text/plain": [".txt", ".tsv"],
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
        "application/vnd.ms-excel": [".xls"]
      }
    }
  ];

  function getHandleKey(kind, id) {
    return `${kind}:${id}`;
  }

  function showVocabSourceBanner(text) {
    const banner = $("vocab-source-banner");
    const label = $("vocab-source-text");
    if (!banner || !label) return;
    label.textContent = text;
    banner.classList.remove("hidden");
  }

  function hideVocabSourceBanner() {
    const banner = $("vocab-source-banner");
    if (banner) banner.classList.add("hidden");
  }

  async function pickEntriesWithFallback({ multiple = false, pickerTypes, fallbackInputId, onEntries }) {
    if (global.LexStorage.supportsFilePicker()) {
      try {
        const handles = await global.showOpenFilePicker({
          multiple,
          types: pickerTypes,
          excludeAcceptAllOption: false
        });
        const entries = [];
        for (const h of handles) {
          entries.push({ file: await h.getFile(), handle: h });
        }
        if (entries.length) await onEntries(entries);
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    const input = $(fallbackInputId);
    if (!input) return;
    if (fallbackInputId === "input-relink-file") {
      pendingRelinkCallback = async (file) => {
        await onEntries([{ file, handle: null }]);
      };
    }
    input.click();
  }

  function getDeckDisplayName(kind, id) {
    const state = global.LexStorage.getState();
    if (kind === "vocab") return state.decks?.[id]?.name || id;
    if (kind === "quiz") return state.quiz_decks?.[id]?.sourceName || state.quiz_decks?.[id]?.name || id;
    const storeKey = kind === "antonym" ? "antonym_decks" : "synonym_decks";
    return state[storeKey]?.[id]?.sourceName || state[storeKey]?.[id]?.name || id;
  }

  function getDeckObject(kind, id) {
    const state = global.LexStorage.getState();
    if (kind === "vocab") return state.decks?.[id] || null;
    if (kind === "quiz") return state.quiz_decks?.[id] || null;
    const storeKey = kind === "antonym" ? "antonym_decks" : "synonym_decks";
    return state[storeKey]?.[id] || null;
  }

  function getDeckItemCount(kind, deck) {
    if (!deck) return 0;
    return kind === "vocab"
      ? (Array.isArray(deck.words) ? deck.words.length : 0)
      : (Array.isArray(deck.items) ? deck.items.length : 0);
  }

  async function applyParsedFileToDeck(kind, id, file, handle) {
    const state = global.LexStorage.getState();
    if (kind === "vocab") {
      const words = await global.LexParsers.parseVocabFile(file);
      if (!words.length) throw new Error("Không tìm thấy từ vựng hợp lệ trong file!");
      if (!state.decks) state.decks = {};
      state.decks[id] = {
        id,
        name: file.name,
        words,
        sourceName: file.name,
        sourceLastModified: file.lastModified
      };
      state.active_deck_id = id;
    } else if (kind === "quiz") {
      const items = await global.LexParsers.parseQuizFile(file);
      if (!items.length) throw new Error("File không có câu hỏi trắc nghiệm hợp lệ!");
      if (!state.quiz_decks) state.quiz_decks = {};
      state.quiz_decks[id] = {
        name: id,
        items,
        selected: true,
        sourceName: file.name,
        sourceLastModified: file.lastModified
      };
    } else {
      const items = await global.LexParsers.parseRelationFile(file, kind);
      if (!items.length) throw new Error("File cần tối thiểu 2 cột từ hợp lệ trên mỗi dòng!");
      const storeKey = kind === "antonym" ? "antonym_decks" : "synonym_decks";
      if (!state[storeKey]) state[storeKey] = {};
      state[storeKey][id] = {
        name: id,
        items,
        selected: true,
        sourceName: file.name,
        sourceLastModified: file.lastModified
      };
    }

    if (handle) {
      await global.LexStorage.saveFileHandle(getHandleKey(kind, id), handle);
    }
    global.LexStorage.saveState(true);
  }

  async function verifyDeckSource(kind, id, { interactive = false } = {}) {
    const deck = getDeckObject(kind, id);
    const displayName = getDeckDisplayName(kind, id);
    const rec = await global.LexStorage.getFileHandleRecord(getHandleKey(kind, id));

    if (rec && rec.handle) {
      try {
        let perm = await rec.handle.queryPermission({ mode: "read" });
        if (perm === "prompt" && interactive) {
          perm = await rec.handle.requestPermission({ mode: "read" });
        }
        if (perm === "prompt") {
          return { status: "needs_permission", name: rec.name || displayName, handle: rec.handle };
        }
        if (perm === "denied") {
          return {
            status: "broken",
            name: rec.name || displayName,
            reason: `Không có quyền truy cập file "${rec.name || displayName}" hoặc đường dẫn đã mất.`
          };
        }
        const file = await rec.handle.getFile();
        if (deck && deck.sourceLastModified && file.lastModified !== deck.sourceLastModified) {
          await applyParsedFileToDeck(kind, id, file, rec.handle);
          return { status: "updated", name: file.name };
        }
        if (!deck || getDeckItemCount(kind, deck) === 0) {
          await applyParsedFileToDeck(kind, id, file, rec.handle);
          return { status: "updated", name: file.name };
        }
        return { status: "ok", name: file.name };
      } catch (err) {
        return {
          status: "broken",
          name: rec.name || displayName,
          reason: `Không mở được file "${rec.name || displayName}" (file có thể đã bị xóa, đổi tên hoặc di chuyển sang thư mục khác).`
        };
      }
    }

    if (!deck) {
      return {
        status: "missing_data",
        name: displayName,
        reason: `Không tìm thấy dữ liệu của bộ "${id}".`
      };
    }
    if (getDeckItemCount(kind, deck) === 0 && !deck.userCreatedEmpty) {
      return {
        status: "missing_data",
        name: displayName,
        reason: `File "${displayName}" hiện không có dữ liệu hoặc bị thiếu đường dẫn nguồn.`
      };
    }
    return { status: "ok", name: displayName };
  }

  function refreshViewsAfterDeckChange(kind) {
    renderSrsBadges();
    renderDeckBar();
    renderQuizDeckList();
    rebuildCombinedQuizPool();
    renderRelationsSetup();
    if (!$("vocab-editor-drawer").classList.contains("hidden")) renderVocabEditorTab();
    if (!$("quiz-editor-drawer").classList.contains("hidden")) renderQuizEditorTable();
    if (!$("rel-editor-drawer").classList.contains("hidden")) renderRelEditor();
    if (kind === "vocab") hideVocabSourceBanner();
  }

  async function deleteDeckByKind(kind, id) {
    const state = global.LexStorage.getState();
    if (kind === "vocab") {
      if (state.decks) delete state.decks[id];
      if (state.deck_progress) delete state.deck_progress[id];
      await global.LexStorage.removeFileHandle(getHandleKey("vocab", id));
      if (state.active_deck_id === id) {
        const remaining = Object.keys(state.decks || {});
        state.active_deck_id = remaining[0] || null;
      }
      global.LexStorage.saveState(true);
      refreshViewsAfterDeckChange("vocab");
      if (state.active_deck_id && state.decks[state.active_deck_id]) {
        startTrainer({ sourceType: "deck", deckId: state.active_deck_id, studyMode: "daily" });
      } else {
        trainer = null;
        $("flashcard-view").classList.add("hidden");
        $("mc-view").classList.add("hidden");
        $("typing-view").classList.add("hidden");
        $("completion-view").classList.add("hidden");
        $("learn-empty-view").classList.remove("hidden");
        $("direction-banner").textContent = "Chưa có bộ từ nào. Hãy mở file mới để bắt đầu!";
        $("session-source-badge").textContent = "Chưa có phiên học";
        $("session-stats-line").textContent = "";
        $("learn-progress-fill").style.width = "0%";
      }
    } else if (kind === "quiz") {
      if (state.quiz_decks) delete state.quiz_decks[id];
      await global.LexStorage.removeFileHandle(getHandleKey("quiz", id));
      global.LexStorage.saveState(true);
      refreshViewsAfterDeckChange("quiz");
    } else {
      const storeKey = kind === "antonym" ? "antonym_decks" : "synonym_decks";
      if (state[storeKey]) delete state[storeKey][id];
      await global.LexStorage.removeFileHandle(getHandleKey(kind, id));
      if (!Object.keys(state[storeKey] || {}).length) {
        global.LexSRS.clearRelActiveSession(kind);
      }
      global.LexStorage.saveState(true);
      refreshViewsAfterDeckChange(kind);
    }
  }

  async function relinkDeckFromPicker(kind, id, onRecovered) {
    const isVocab = kind === "vocab";
    const input = $("input-relink-file");
    if (input) {
      input.accept = isVocab ? ".csv,.xlsx,.xls,.apkg,.txt,.tsv" : ".csv,.xlsx,.xls,.tsv";
    }
    await pickEntriesWithFallback({
      multiple: false,
      pickerTypes: isVocab ? PICKER_TYPES_VOCAB : PICKER_TYPES_TABLE,
      fallbackInputId: "input-relink-file",
      onEntries: async (entries) => {
        const entry = entries[0];
        if (!entry) return;
        try {
          await applyParsedFileToDeck(kind, id, entry.file, entry.handle);
          refreshViewsAfterDeckChange(kind);
          showToast(`Đã cập nhật lại đường dẫn file "${entry.file.name}" (giữ nguyên tiến độ)!`, "success", 3800);
          if (typeof onRecovered === "function") onRecovered(entry.file);
        } catch (err) {
          showToast(`Lỗi đọc file: ${err.message}`, "error", 4500);
        }
      }
    });
  }

  function openMissingFileModal({ kind, id, reason, onRecovered, onDeleted }) {
    const displayName = getDeckDisplayName(kind, id);
    openModal({
      title: "⚠️ Không mở được file đang học",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
          File / bộ đang học dở: <strong>${escapeHtml(displayName)}</strong><br><br>
          <span style="color:#fca5a5;">${escapeHtml(reason)}</span><br><br>
          Bạn có thể <strong>chọn lại đường dẫn tới file</strong> để tiếp tục học (tiến độ cũ vẫn được giữ nguyên), hoặc <strong>xóa bỏ</strong> mục này khỏi danh sách.
        </p>`,
      actions: [
        {
          label: "📂 Chọn lại đường dẫn / file",
          cls: "btn-primary",
          onClick: () => relinkDeckFromPicker(kind, id, onRecovered)
        },
        {
          label: "🗑️ Xóa đi",
          cls: "btn-danger",
          onClick: async () => {
            await deleteDeckByKind(kind, id);
            showToast(`Đã xóa "${displayName}" khỏi danh sách.`, "info");
            if (typeof onDeleted === "function") onDeleted();
          }
        },
        { label: "Để sau", cls: "btn-outline" }
      ]
    });
  }

  async function openVocabDeckWithVerify(deckId, studyMode = "daily", extraBatch = false) {
    if (!deckId) return;
    const res = await verifyDeckSource("vocab", deckId, { interactive: true });
    if (res.status === "broken" || res.status === "missing_data") {
      openMissingFileModal({
        kind: "vocab",
        id: deckId,
        reason: res.reason,
        onRecovered: () => startTrainer({ sourceType: "deck", deckId, studyMode, extraBatch })
      });
      return;
    }
    if (res.status === "updated") {
      refreshViewsAfterDeckChange("vocab");
      showToast(`Đã đồng bộ nội dung mới từ "${res.name}"!`, "info");
    } else {
      hideVocabSourceBanner();
    }
    startTrainer({ sourceType: "deck", deckId, studyMode, extraBatch });
  }

  // ── Learning Flow (WordTrainer) ───────────────────────────
  function cancelAutoNext() {
    if (autoNextTimer) {
      clearTimeout(autoNextTimer);
      autoNextTimer = null;
    }
  }

  function updateStepBadges(step) {
    [1, 2, 3].forEach((n) => {
      const el = $(`step-badge-${n}`);
      el.classList.remove("active", "done");
      if (n < step) el.classList.add("done");
      else if (n === step) el.classList.add("active");
    });
  }

  function updateSessionStatsLine() {
    if (!trainer) return;
    const tot = trainer.correctCount + trainer.wrongCount;
    const acc = tot ? Math.round((trainer.correctCount * 100) / tot) : 0;
    $("session-stats-line").textContent = `✅ ${trainer.correctCount}  ❌ ${trainer.wrongCount}  |  🎯 ${acc}%  |  🔥 ${trainer.streak}`;
  }

  function startTrainer(opts) {
    cancelAutoNext();
    sessionCompleted = false;
    waitingForNext = false;
    mcAnswered = false;
    fcFlipped = false;

    trainer = new WordTrainer(opts);
    const state = global.LexStorage.getState();
    if (opts.sourceType === "deck" && opts.deckId) {
      state.active_deck_id = opts.deckId;
      global.LexStorage.saveState(false);
    }

    renderDeckBar();
    renderSrsBadges();
    toggleVocabEditor(false);
    switchTab("learn");

    if (trainer.sourceType === "deck") {
      const activeDeck = state.decks?.[opts.deckId];
      if (!activeDeck || !Array.isArray(activeDeck.words) || !activeDeck.words.length) {
        $("flashcard-view").classList.add("hidden");
        $("mc-view").classList.add("hidden");
        $("typing-view").classList.add("hidden");
        $("completion-view").classList.add("hidden");
        $("learn-empty-view").classList.remove("hidden");
        $("direction-banner").textContent = "Bộ từ này hiện chưa có từ vựng nào.";
        $("session-source-badge").textContent = opts.deckId || "Trống";
        $("session-stats-line").textContent = "";
        $("learn-progress-fill").style.width = "0%";
        return;
      }
      if (trainer.sessionStatus === "QUOTA_REACHED") {
        showQuotaReachedModal(opts.deckId);
        return;
      }
      if (trainer.sessionStatus === "NO_TODAY_WORDS") {
        showToast("Hôm nay bạn chưa học từ mới nào để ôn tập!", "warn");
        showCompletionView();
        return;
      }
      if (trainer.sessionStatus === "NO_LEARNED_WORDS") {
        showToast("Bạn chưa học từ nào trong bộ từ này!", "warn");
        showCompletionView();
        return;
      }
      if (trainer.sessionStatus === "ALL_COMPLETED") {
        showToast("Chúc mừng! Bạn đã học hết toàn bộ từ trong bộ này!", "success");
        showCompletionView();
        return;
      }
    } else if (!trainer.batchWords.length) {
      showToast("Không có từ nào trong danh sách đã chọn!", "warn");
      showCompletionView();
      return;
    }

    $("session-source-badge").textContent = `${trainer.title} (${trainer.batchWords.length} từ)`;
    $("learn-empty-view").classList.add("hidden");
    $("completion-view").classList.add("hidden");
    nextQuestion();
  }

  function nextQuestion() {
    cancelAutoNext();
    waitingForNext = false;
    mcAnswered = false;
    fcFlipped = false;

    if (!trainer) return;
    let word = trainer.nextWord();
    if (!word) {
      showCompletionView();
      return;
    }
    if (word.action === "STEP_CHANGED") {
      updateStepBadges(word.newStep);
      showToast(`Chuyển sang Bước ${word.newStep}/3!`, "info", 1800);
      word = trainer.nextWord();
      if (!word) {
        showCompletionView();
        return;
      }
    }

    const info = trainer.getStepInfo();
    updateStepBadges(info.step);
    const pct = info.overallTotal ? (info.overallDone / info.overallTotal) * 100 : 0;
    $("learn-progress-fill").style.width = `${pct}%`;
    $("learn-remain-label").textContent = `Bước ${info.step}/3 • ${info.doneInStep}/${info.totalInStep} từ`;
    updateSessionStatsLine();

    $("feedback-line").textContent = "";
    $("feedback-line").className = "feedback-line";
    $("example-note").textContent = "";

    $("flashcard-view").classList.add("hidden");
    $("mc-view").classList.add("hidden");
    $("typing-view").classList.add("hidden");
    $("completion-view").classList.add("hidden");

    if (trainer.currentStyle === "flashcard") {
      $("direction-banner").textContent = "🎴 Bước 1: Flashcard — Xem từ mới & ví dụ (Space hoặc Click để lật)";
      $("fc-word").textContent = word.en;
      $("fc-pos").textContent = word.pos ? `(${word.pos})` : "";
      $("fc-meaning").textContent = word.vi;
      $("fc-example").textContent = word.example ? `📖 ${word.example}` : "";
      $("fc-example-vi").textContent = word.translate_example ? `🇻🇳 ${word.translate_example}` : "";
      $("flashcard-el").classList.remove("flipped");
      $("btn-fc-action").textContent = "🔄 Lật thẻ xem nghĩa (Space)";
      $("btn-fc-action").className = "btn btn-primary btn-lg";
      $("flashcard-view").classList.remove("hidden");
    } else if (trainer.currentStyle === "multiple_choice") {
      $("direction-banner").textContent = "🎯 Bước 2: Trắc nghiệm (Anh ➔ Việt) — Chọn đáp án đúng [1-4]";
      const q = trainer.getQuestion();
      $("mc-prompt-word").textContent = q.question;
      $("mc-prompt-pos").textContent = q.type ? `(${q.type})` : "";

      currentMcChoices = trainer.getChoices();
      const grid = $("mc-grid");
      grid.innerHTML = "";
      currentMcChoices.forEach((choice, idx) => {
        const b = document.createElement("button");
        b.className = "mc-btn";
        b.innerHTML = `<span class="mc-key">${idx + 1}</span><span>${escapeHtml(choice.text)}</span>`;
        b.onclick = () => onMcSelect(choice, b);
        grid.appendChild(b);
      });
      $("mc-view").classList.remove("hidden");
    } else {
      $("direction-banner").textContent = "⌨️ Bước 3: Gõ phản xạ (Việt ➔ Anh) — Gõ từ tiếng Anh tương ứng";
      const q = trainer.getQuestion();
      $("typing-prompt-word").textContent = q.question;
      $("typing-prompt-pos").textContent = q.type ? `(${q.type})` : "";
      const input = $("typing-input");
      input.disabled = false;
      input.value = "";
      $("typing-view").classList.remove("hidden");
      setTimeout(() => input.focus(), 20);
    }
  }

  function onFlashcardAction() {
    if (!trainer || trainer.currentStyle !== "flashcard" || sessionCompleted) return;
    if (!fcFlipped) {
      fcFlipped = true;
      $("flashcard-el").classList.add("flipped");
      $("btn-fc-action").textContent = "Tiếp tục sang từ tiếp theo ➔ (Space / Enter)";
      $("btn-fc-action").className = "btn btn-success btn-lg";
      speakEnglish(trainer.current.en, null, false);
    } else {
      fcFlipped = false;
      trainer.checkAnswer("seen");
      nextQuestion();
    }
  }

  function onSkipFlashcard() {
    if (!trainer || sessionCompleted) return;
    if (trainer.skipFlashcardStep()) {
      cancelAutoNext();
      fcFlipped = false;
      $("flashcard-el").classList.remove("flipped");
      updateStepBadges(STEP_MC);
      showToast("Đã bỏ qua Flashcard — chuyển sang Bước 2: Trắc nghiệm!", "info", 2200);
      nextQuestion();
    }
  }

  function onMcSelect(choice, btnEl) {
    if (!trainer || trainer.currentStyle !== "multiple_choice" || mcAnswered || waitingForNext) return;
    mcAnswered = true;
    waitingForNext = true;

    const { isCorrect, word } = trainer.checkAnswer(choice.text);
    const allBtns = Array.from($("mc-grid").querySelectorAll(".mc-btn"));
    allBtns.forEach((b, idx) => {
      b.disabled = true;
      if (currentMcChoices[idx] && currentMcChoices[idx].correct) {
        b.classList.add("correct");
      } else if (b === btnEl && !isCorrect) {
        b.classList.add("wrong");
      }
    });

    playSfx(isCorrect ? "correct" : "wrong");
    if (isCorrect) {
      $("feedback-line").textContent = "✔ Chính xác! (Enter / Space để qua nhanh)";
      $("feedback-line").className = "feedback-line ok";
      speakEnglish(word.en, null, false);
    } else {
      $("feedback-line").textContent = `✘ Sai rồi → Đáp án: ${word.vi}  (Enter / Space để tiếp tục)`;
      $("feedback-line").className = "feedback-line err";
    }
    if (word.example) {
      $("example-note").textContent = `📖 ${word.example}${word.translate_example ? " — " + word.translate_example : ""}`;
    }

    updateSessionStatsLine();
    renderSrsBadges();
    renderDeckBar();
    const delay = getAutoNextDelay(isCorrect);
    if (delay !== null) autoNextTimer = setTimeout(nextQuestion, delay);
  }

  function onTypingSubmit() {
    if (!trainer || trainer.currentStyle !== "typing" || sessionCompleted) return;
    if (waitingForNext) {
      cancelAutoNext();
      nextQuestion();
      return;
    }

    const input = $("typing-input");
    const val = input.value.trim();
    if (!val) return;

    const q = trainer.getQuestion();
    const { isCorrect, word } = trainer.checkAnswer(val);
    waitingForNext = true;
    input.disabled = true;

    playSfx(isCorrect ? "correct" : "wrong");
    if (isCorrect) {
      $("feedback-line").textContent = `✔ Chính xác! "${q.answer}"  (Enter / Space để tiếp tục)`;
      $("feedback-line").className = "feedback-line ok";
      speakEnglish(q.answer, null, false);
    } else {
      $("feedback-line").textContent = `✘ Chưa đúng → Đáp án: ${q.answer}  (Enter / Space để tiếp tục)`;
      $("feedback-line").className = "feedback-line err";
      speakEnglish(q.answer, null, false);
    }

    if (word.example) {
      $("example-note").textContent = `📖 ${word.example}${word.translate_example ? " — " + word.translate_example : ""}`;
    }

    updateSessionStatsLine();
    renderSrsBadges();
    renderDeckBar();
    const delay = getAutoNextDelay(isCorrect);
    if (delay !== null) autoNextTimer = setTimeout(nextQuestion, delay);
  }

  function showCompletionView() {
    cancelAutoNext();
    sessionCompleted = true;
    waitingForNext = false;

    $("flashcard-view").classList.add("hidden");
    $("mc-view").classList.add("hidden");
    $("typing-view").classList.add("hidden");
    $("learn-empty-view").classList.add("hidden");
    $("feedback-line").textContent = "";
    $("example-note").textContent = "";
    $("direction-banner").textContent = "🎉 Hoàn thành phiên học!";
    $("learn-progress-fill").style.width = "100%";

    if (trainer && trainer.batchWords.length) {
      trainer.finalizeSessionLog();
    }

    let corr = trainer ? trainer.correctCount : 0;
    let wrng = trainer ? trainer.wrongCount : 0;
    if (trainer && trainer.batchWords.length === 0) {
      const todayEntry = (global.LexStorage.getState().stats || {})[global.LexSRS.toLocalDateStr()];
      if (todayEntry) {
        corr = todayEntry.correct || 0;
        wrng = todayEntry.wrong || 0;
      }
    }
    const tot = corr + wrng;
    const acc = tot ? Math.round((corr * 100) / tot) : 0;

    $("comp-correct").textContent = corr;
    $("comp-wrong").textContent = wrng;
    $("comp-acc").textContent = `${acc}%`;

    let msg = "";
    const state = global.LexStorage.getState();
    const activeId = state.active_deck_id;
    const stats = activeId ? getDeckStats(activeId) : null;

    if (trainer && trainer.sourceType === "review" && trainer.stage) {
      const nextS = NEXT_STAGE[trainer.stage];
      msg = `Hoàn thành ôn tập chặng ${STAGE_LABELS[trainer.stage]}!\n` +
        `✅ ${trainer.passedWords.length} từ thăng cấp lên ${nextS === "30min" ? "đã thuộc hoàn toàn" : STAGE_LABELS[nextS]}` +
        (trainer.failedWords.length ? ` • 🔁 ${trainer.failedWords.length} từ hẹn ôn lại.` : ".");
    } else if (trainer && trainer.sourceType === "mistake") {
      msg = "Hoàn thành phiên chữa lỗi! Các từ trả lời đúng đã được gỡ khỏi danh sách Mistakes.";
    } else if (stats) {
      msg = `📅 Hôm nay: ${stats.today_learned}/${stats.daily_limit} từ mới • 📚 Tổng tiến độ: ${stats.learned}/${stats.total} từ (${stats.percent}%).\n` +
        `⏰ Các từ hoàn thành đã được nạp độc lập vào mốc SRS 30 phút.`;
    }
    $("comp-summary-text").textContent = msg;

    const actions = $("completion-actions");
    actions.innerHTML = "";

    if (activeId && state.decks[activeId] && stats) {
      const btnExtra = document.createElement("button");
      btnExtra.className = "btn btn-primary btn-lg";
      btnExtra.textContent = `➕ Học tiếp ${stats.daily_limit} từ mới tiếp theo (${activeId})`;
      btnExtra.onclick = () => startTrainer({ sourceType: "deck", deckId: activeId, studyMode: "daily", extraBatch: true });
      actions.appendChild(btnExtra);

      if (stats.today_learned > 0) {
        const btnToday = document.createElement("button");
        btnToday.className = "btn btn-outline";
        btnToday.textContent = `🔁 Ôn lại ${stats.today_learned} từ đã học hôm nay`;
        btnToday.onclick = () => startTrainer({ sourceType: "deck", deckId: activeId, studyMode: "today" });
        actions.appendChild(btnToday);
      }
    }

    const btnSave = document.createElement("button");
    btnSave.className = "btn btn-success";
    btnSave.textContent = "💾 Lưu file Log ngay (.json)";
    btnSave.onclick = handleSaveLogClick;
    actions.appendChild(btnSave);

    $("completion-view").classList.remove("hidden");
    renderSrsBadges();
    renderDeckBar();
  }

  // ── Modals Actions ────────────────────────────────────────
  function showQuotaReachedModal(deckId) {
    const stats = getDeckStats(deckId);
    openModal({
      title: "🎉 Đã đạt mục tiêu hôm nay!",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.92rem;">
          Bộ từ: <strong>${escapeHtml(deckId)}</strong><br>
          Hôm nay bạn đã hoàn thành <strong>${stats.today_learned}/${stats.daily_limit}</strong> từ mới.<br>
          Tổng tiến độ: <strong>${stats.learned}/${stats.total} từ (${stats.percent}%)</strong>.
        </p>`,
      actions: [
        {
          label: `➕ Học tiếp ${stats.daily_limit} từ mới tiếp theo`,
          cls: "btn-primary",
          onClick: () => startTrainer({ sourceType: "deck", deckId, studyMode: "daily", extraBatch: true })
        },
        ...(stats.today_learned > 0
          ? [{
              label: `🔁 Ôn lại ${stats.today_learned} từ hôm nay`,
              cls: "btn-outline",
              onClick: () => startTrainer({ sourceType: "deck", deckId, studyMode: "today" })
            }]
          : []),
        {
          label: `📚 Ôn toàn bộ ${stats.learned} từ đã học`,
          cls: "btn-success",
          onClick: () => startTrainer({ sourceType: "deck", deckId, studyMode: "learned" })
        },
        {
          label: "Xem tổng kết",
          cls: "btn-outline",
          onClick: () => showCompletionView()
        }
      ]
    });
  }

  function openDeckReviewModal() {
    const deckId = global.LexStorage.getState().active_deck_id;
    if (!deckId) return;
    const stats = getDeckStats(deckId);
    const todayInfo = global.LexSRS.getSessionWords(deckId, "today");
    const todayLabel = todayInfo.dateUsed && todayInfo.dateUsed !== global.LexSRS.toLocalDateStr()
      ? `ngày gần nhất (${todayInfo.dateUsed})`
      : "hôm nay";

    openModal({
      title: "🔁 Chọn chế độ ôn tập",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.9rem;">Ôn lại từ vựng trong bộ <strong>${escapeHtml(deckId)}</strong> theo lộ trình 3 bước:</p>`,
      actions: [
        ...(todayInfo.words.length > 0
          ? [{
              label: `📅 Ôn ${todayInfo.words.length} từ học ${todayLabel}`,
              cls: "btn-primary",
              onClick: () => startTrainer({ sourceType: "deck", deckId, studyMode: "today" })
            }]
          : []),
        {
          label: `📚 Ôn toàn bộ ${stats.learned} từ đã học`,
          cls: "btn-success",
          onClick: () => startTrainer({ sourceType: "deck", deckId, studyMode: "learned" })
        },
        {
          label: "⚡ Học tất cả từ trong bộ (Cram)",
          cls: "btn-amber",
          onClick: () => startTrainer({ sourceType: "deck", deckId, studyMode: "all" })
        },
        { label: "Đóng", cls: "btn-outline" }
      ]
    });
  }

  function openDailyLimitModal() {
    const deckId = global.LexStorage.getState().active_deck_id;
    if (!deckId) return;
    const stats = getDeckStats(deckId);
    const presets = [5, 10, 15, 20, 30, 50];
    openModal({
      title: "⚙️ Đặt mục tiêu số từ mới mỗi ngày",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.86rem;">Hiện tại: <strong>${stats.daily_limit} từ/ngày</strong></p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;" id="limit-preset-row">
          ${presets.map((n) => `<button class="btn ${n === stats.daily_limit ? "btn-primary" : "btn-outline"}" data-limit="${n}">${n} từ</button>`).join("")}
        </div>
        <div class="field-group" style="margin-top:10px;">
          <label>Hoặc nhập số tùy chỉnh:</label>
          <input type="number" id="custom-limit-input" class="text-input" min="1" max="500" value="${stats.daily_limit}" />
        </div>`,
      actions: [
        {
          label: "Lưu thay đổi",
          cls: "btn-primary",
          onClick: () => {
            const val = parseInt($("custom-limit-input").value, 10) || 15;
            setDeckDailyLimit(deckId, val);
            renderDeckBar();
            showToast(`Đã đặt mục tiêu ${Math.max(1, val)} từ/ngày`, "success");
          }
        },
        { label: "Hủy", cls: "btn-outline" }
      ]
    });
    setTimeout(() => {
      document.querySelectorAll("#limit-preset-row button").forEach((b) => {
        b.onclick = () => {
          $("custom-limit-input").value = b.dataset.limit;
        };
      });
    }, 10);
  }

  function onClickReviewStage(stage) {
    const summary = getReviewSummary()[stage];
    if (!summary || summary.count === 0) {
      showToast(`Chặng ${STAGE_LABELS[stage]} hiện chưa có từ nào!`, "info");
      return;
    }
    if (summary.due_count > 0) {
      startTrainer({ sourceType: "review", stage, reviewAll: false });
      return;
    }

    const remain = summary.due_time ? `còn ${formatCountdown(summary.due_time)}` : "chưa đến hạn";
    openModal({
      title: "⏰ Ôn tập sớm",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.92rem;">
        Các từ ở mốc <strong>${STAGE_LABELS[stage]}</strong> (${remain} mới đến hạn).<br><br>
        Bạn có muốn chủ động ôn sớm toàn bộ <strong>${summary.count} từ</strong> này không?
      </p>`,
      actions: [
        {
          label: `Ôn sớm ${summary.count} từ`,
          cls: "btn-primary",
          onClick: () => startTrainer({ sourceType: "review", stage, reviewAll: true })
        },
        { label: "Để sau", cls: "btn-outline" }
      ]
    });
  }

  function checkDueOnStartup() {
    const due = getDueStages();
    if (!due.length) return;
    const summary = getReviewSummary();
    const listHtml = due
      .map((s) => `<li><strong>${STAGE_LABELS[s]}</strong>: ${summary[s].due_count} từ đã đến hạn</li>`)
      .join("");
    openModal({
      title: "⏰ Nhắc ôn tập đến hạn",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.92rem;">Bạn có từ vựng đã đến hạn ôn tập theo chu trình SRS:</p>
                 <ul style="margin:6px 0 6px 20px;color:#fcd34d;font-size:0.9rem;">${listHtml}</ul>
                 <p style="color:var(--text-muted);font-size:0.85rem;">Chọn một chặng bên dưới để ôn ngay hoặc để sau:</p>`,
      actions: [
        ...due.map((s) => ({
          label: `🔔 Ôn ${STAGE_LABELS[s]} (${summary[s].due_count} từ)`,
          cls: "btn-amber",
          onClick: () => startTrainer({ sourceType: "review", stage: s, reviewAll: false })
        })),
        { label: "Để sau", cls: "btn-outline" }
      ]
    });
  }

  // ── Personalization & Author Donate Modals ────────────────
  function copyTextToClipboard(txt, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(
        () => showToast(`Đã copy ${label}: ${txt}`, "success"),
        () => showToast(`Số ${label}: ${txt}`, "info")
      );
    } else {
      showToast(`Số ${label}: ${txt}`, "info");
    }
  }

  function openDonateModal() {
    openModal({
      title: "☕ Ủng hộ tác giả — LexFlow",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.9rem;line-height:1.55;">
          Cảm ơn bạn đã sử dụng <strong>LexFlow</strong>! Nếu ứng dụng giúp ích cho việc học của bạn,
          bạn có thể mời tác giả <strong>Nguyễn Lê Anh Tuấn</strong> một ly cà phê nhé 💙
        </p>
        <div class="donate-box">
          <div class="donate-info">
            <span class="donate-label">📱 Ví điện tử MOMO</span>
            <span class="donate-val">0835787489</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-copy-momo">📋 Copy</button>
        </div>
        <div class="donate-box">
          <div class="donate-info">
            <span class="donate-label">🏦 Ngân hàng MBbank</span>
            <span class="donate-val">240120076868</span>
          </div>
          <button type="button" class="btn btn-success btn-sm" id="btn-copy-mb">📋 Copy</button>
        </div>
        <p style="color:var(--text-muted);font-size:0.8rem;text-align:center;">
          Chúc bạn học tập thật tốt và bứt phá mục tiêu từ vựng 🚀
        </p>`,
      actions: [{ label: "Đóng", cls: "btn-outline" }]
    });
    setTimeout(() => {
      const mBtn = $("btn-copy-momo");
      const mbBtn = $("btn-copy-mb");
      if (mBtn) mBtn.onclick = () => copyTextToClipboard("0835787489", "MOMO");
      if (mbBtn) mbBtn.onclick = () => copyTextToClipboard("240120076868", "MBbank");
    }, 10);
  }

  function resizeImageToDataUrl(file, maxDim = 1600) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Không đọc được file ảnh."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Tệp không phải ảnh hợp lệ."));
        img.onload = () => {
          let w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function openPersonalizeModal() {
    const state = global.LexStorage.getState();
    const s = getSettings();
    const snapshot = Object.assign({}, s);

    const themes = [
      { id: "midnight", name: "Midnight", dot: "#161d2f" },
      { id: "ocean", name: "Ocean", dot: "#0c263a" },
      { id: "nord", name: "Nord", dot: "#2b3344" },
      { id: "emerald", name: "Emerald", dot: "#0d2b22" },
      { id: "sunset", name: "Sunset", dot: "#2d1822" },
      { id: "rose", name: "Violet", dot: "#291834" },
      { id: "espresso", name: "Espresso", dot: "#261b14" },
      { id: "amoled", name: "AMOLED", dot: "#000000" },
      { id: "light", name: "Sáng (Light)", dot: "#f1f5f9" },
      { id: "sakura", name: "Sakura", dot: "#fce7f3" },
      { id: "paper", name: "Giấy ấm", dot: "#f6f1e7" },
      { id: "mint", name: "Bạc hà", dot: "#dcfce7" },
      { id: "custom", name: "🎨 Tự chọn", dot: "conic-gradient(#3b82f6, #ec4899, #22c55e, #f59e0b, #3b82f6)" }
    ];
    const accents = ["#3b82f6", "#22c55e", "#f59e0b", "#ec4899", "#a855f7", "#06b6d4"];

    openModal({
      title: "🎨 Cá nhân hóa LexFlow",
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:12px;max-height:66vh;overflow-y:auto;padding-right:4px;">
          <div class="form-grid" style="grid-template-columns:1fr 1fr;">
            <div class="field-group">
              <label>Tên của bạn</label>
              <input id="ps-name" type="text" class="text-input" value="${escapeHtml(s.userName || "")}" placeholder="vd: Tuấn" />
            </div>
            <div class="field-group">
              <label>Châm ngôn động lực</label>
              <input id="ps-motto" type="text" class="text-input" value="${escapeHtml(s.motto || "")}" placeholder="vd: 1% better every day" />
            </div>
          </div>

          <div class="field-group">
            <label>Giao diện màu sắc (Theme)</label>
            <div class="theme-swatches" id="ps-theme-grid">
              ${themes.map((t) => `
                <button type="button" class="theme-pill ${s.theme === t.id ? "active" : ""}" data-theme="${t.id}">
                  <span class="swatch-dot" style="background:${t.dot}"></span><span>${t.name}</span>
                </button>`).join("")}
            </div>
            <div id="ps-custom-theme-box" class="form-grid ${s.theme === "custom" ? "" : "hidden"}" style="grid-template-columns:repeat(3, 1fr);margin-top:8px;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--surface-2);">
              <div class="field-group">
                <label for="ps-custom-bg">Nền trang</label>
                <input id="ps-custom-bg" type="color" value="${escapeHtml(s.customBg || "#111827")}" style="width:100%;height:32px;border:none;background:none;cursor:pointer;" />
              </div>
              <div class="field-group">
                <label for="ps-custom-surface">Nền khung</label>
                <input id="ps-custom-surface" type="color" value="${escapeHtml(s.customSurface || "#1f2937")}" style="width:100%;height:32px;border:none;background:none;cursor:pointer;" />
              </div>
              <div class="field-group">
                <label for="ps-custom-text">Màu chữ</label>
                <input id="ps-custom-text" type="color" value="${escapeHtml(s.customText || "#f3f4f6")}" style="width:100%;height:32px;border:none;background:none;cursor:pointer;" />
              </div>
            </div>
          </div>

          <div class="field-group">
            <label>Màu nhấn (Accent)</label>
            <div class="accent-row" id="ps-accent-row">
              ${accents.map((c) => `
                <button type="button" class="accent-dot ${s.accentColor === c ? "active" : ""}" data-accent="${c}" style="background:${c}"></button>`).join("")}
              <input id="ps-accent-picker" type="color" value="${escapeHtml(s.accentColor || "#3b82f6")}" style="width:32px;height:28px;border:none;background:none;cursor:pointer;" />
            </div>
          </div>

          <div class="form-grid" style="grid-template-columns:1fr 1fr;">
            <div class="field-group">
              <label>Kiểu nền khung (Surface)</label>
              <select id="ps-surface-style" class="select-input">
                <option value="glass" ${(s.surfaceStyle || "glass") === "glass" ? "selected" : ""}>✨ Kính mờ (Frosted Glass)</option>
                <option value="solid" ${s.surfaceStyle === "solid" ? "selected" : ""}>⬛ Nền đặc (Solid)</option>
              </select>
            </div>
            <div class="field-group">
              <label>Độ mờ kính khung (<span id="ps-ui-blur-val">${Number(s.uiBlur ?? 16)}px</span>)</label>
              <input id="ps-ui-blur" type="range" min="0" max="32" value="${Number(s.uiBlur ?? 16)}" ${s.surfaceStyle === "solid" ? "disabled" : ""} />
            </div>
          </div>

          <div class="field-group">
            <label>Ảnh nền cá nhân (Wallpaper)</label>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <button type="button" id="ps-bg-pick" class="btn btn-outline btn-sm">🖼️ Chọn ảnh từ máy</button>
              <button type="button" id="ps-bg-clear" class="btn btn-outline btn-sm">🗑️ Xóa ảnh nền</button>
              <input id="ps-bg-file" type="file" accept="image/*" class="hidden" />
            </div>
            <div class="form-grid" style="grid-template-columns:1fr 1fr;margin-top:6px;">
              <div class="field-group">
                <label>Độ tối phủ nền: <span id="ps-overlay-val">${Math.round((s.bgOverlay ?? 0.78) * 100)}%</span></label>
                <input id="ps-overlay" type="range" min="30" max="95" value="${Math.round((s.bgOverlay ?? 0.78) * 100)}" />
              </div>
              <div class="field-group">
                <label>Độ mờ (Blur): <span id="ps-blur-val">${s.bgBlur ?? 4}px</span></label>
                <input id="ps-blur" type="range" min="0" max="16" value="${s.bgBlur ?? 4}" />
              </div>
            </div>
          </div>

          <div class="form-grid" style="grid-template-columns:1fr 1fr;">
            <div class="field-group">
              <label>Phông chữ</label>
              <select id="ps-font" class="select-input">
                <option value="sans" ${s.fontFamily === "sans" ? "selected" : ""}>Hiện đại (Sans-serif)</option>
                <option value="serif" ${s.fontFamily === "serif" ? "selected" : ""}>Sách / Học thuật (Serif)</option>
                <option value="mono" ${s.fontFamily === "mono" ? "selected" : ""}>Kỹ thuật (Monospace)</option>
              </select>
            </div>
            <div class="field-group">
              <label>Cỡ chữ Flashcard &amp; Đáp án</label>
              <select id="ps-scale" class="select-input">
                <option value="compact" ${s.cardScale === "compact" ? "selected" : ""}>Gọn (86%)</option>
                <option value="normal" ${s.cardScale === "normal" ? "selected" : ""}>Tiêu chuẩn (100%)</option>
                <option value="large" ${s.cardScale === "large" ? "selected" : ""}>Chữ lớn (122%)</option>
              </select>
            </div>
          </div>

          <div class="form-grid" style="grid-template-columns:1fr 1fr;">
            <div class="field-group">
              <label>Giọng đọc phát âm</label>
              <select id="ps-tts-lang" class="select-input">
                <option value="en-US" ${s.ttsLang === "en-US" ? "selected" : ""}>🇺🇸 Tiếng Anh (US)</option>
                <option value="en-GB" ${s.ttsLang === "en-GB" ? "selected" : ""}>🇬🇧 Tiếng Anh (UK)</option>
              </select>
            </div>
            <div class="field-group">
              <label>Tốc độ đọc: <span id="ps-tts-rate-val">${s.ttsRate ?? 0.95}x</span></label>
              <input id="ps-tts-rate" type="range" min="65" max="125" value="${Math.round((s.ttsRate ?? 0.95) * 100)}" />
            </div>
          </div>

          <div class="form-grid" style="grid-template-columns:1fr 1fr;">
            <div class="field-group">
              <label>Tốc độ chuyển câu sau khi trả lời</label>
              <select id="ps-autonext" class="select-input">
                <option value="fast" ${s.autoNextSpeed === "fast" ? "selected" : ""}>⚡ Nhanh (0.45s)</option>
                <option value="normal" ${s.autoNextSpeed === "normal" ? "selected" : ""}>⏱️ Vừa (0.95s)</option>
                <option value="slow" ${s.autoNextSpeed === "slow" ? "selected" : ""}>🐢 Chậm (1.8s)</option>
                <option value="manual" ${s.autoNextSpeed === "manual" ? "selected" : ""}>✋ Thủ công (Tự bấm Enter/Space)</option>
              </select>
            </div>
            <div class="field-group" style="justify-content:center;gap:8px;">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input id="ps-autospeak" type="checkbox" ${s.autoSpeak ? "checked" : ""} /> Tự phát âm khi lật thẻ / đúng
              </label>
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input id="ps-sfx" type="checkbox" ${s.soundFx ? "checked" : ""} /> Âm thanh phản hồi (Đúng/Sai)
              </label>
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input id="ps-skip-fc" type="checkbox" ${s.skipFlashcard ? "checked" : ""} /> Tự động bỏ qua Flashcard (vào thẳng Trắc nghiệm)
              </label>
            </div>
          </div>
        </div>`,
      actions: [
        {
          label: "💾 Lưu cài đặt cá nhân",
          cls: "btn-primary",
          onClick: () => {
            global.LexStorage.saveState(true);
            showToast("Đã lưu thiết lập cá nhân hóa!", "success");
          }
        },
        {
          label: "🔄 Khôi phục mặc định",
          cls: "btn-outline",
          onClick: () => {
            state.settings = global.LexStorage.defaultSettings();
            applyPersonalizationSettings();
            global.LexStorage.saveState(true);
            showToast("Đã đặt lại giao diện mặc định!", "info");
          }
        },
        {
          label: "Hủy",
          cls: "btn-outline",
          onClick: () => {
            state.settings = snapshot;
            applyPersonalizationSettings();
          }
        }
      ]
    });

    setTimeout(() => {
      const updateLive = (patch) => {
        state.settings = Object.assign(getSettings(), patch);
        applyPersonalizationSettings();
      };

      document.querySelectorAll("#ps-theme-grid .theme-pill").forEach((b) => {
        b.onclick = () => {
          document.querySelectorAll("#ps-theme-grid .theme-pill").forEach((x) => x.classList.remove("active"));
          b.classList.add("active");
          if ($("ps-custom-theme-box")) {
            $("ps-custom-theme-box").classList.toggle("hidden", b.dataset.theme !== "custom");
          }
          updateLive({ theme: b.dataset.theme });
        };
      });

      if ($("ps-custom-bg")) $("ps-custom-bg").oninput = (e) => updateLive({ theme: "custom", customBg: e.target.value });
      if ($("ps-custom-surface")) $("ps-custom-surface").oninput = (e) => updateLive({ theme: "custom", customSurface: e.target.value });
      if ($("ps-custom-text")) $("ps-custom-text").oninput = (e) => updateLive({ theme: "custom", customText: e.target.value });

      document.querySelectorAll("#ps-accent-row .accent-dot").forEach((b) => {
        b.onclick = () => {
          document.querySelectorAll("#ps-accent-row .accent-dot").forEach((x) => x.classList.remove("active"));
          b.classList.add("active");
          $("ps-accent-picker").value = b.dataset.accent;
          updateLive({ accentColor: b.dataset.accent });
        };
      });

      $("ps-accent-picker").oninput = (e) => updateLive({ accentColor: e.target.value });
      if ($("ps-surface-style")) {
        $("ps-surface-style").onchange = (e) => {
          const val = e.target.value;
          if ($("ps-ui-blur")) $("ps-ui-blur").disabled = (val === "solid");
          updateLive({ surfaceStyle: val });
        };
      }
      if ($("ps-ui-blur")) {
        $("ps-ui-blur").oninput = (e) => {
          const v = Number(e.target.value);
          if ($("ps-ui-blur-val")) $("ps-ui-blur-val").textContent = `${v}px`;
          updateLive({ uiBlur: v });
        };
      }
      $("ps-name").oninput = (e) => updateLive({ userName: e.target.value });
      $("ps-motto").oninput = (e) => updateLive({ motto: e.target.value });
      $("ps-font").onchange = (e) => updateLive({ fontFamily: e.target.value });
      $("ps-scale").onchange = (e) => updateLive({ cardScale: e.target.value });
      $("ps-tts-lang").onchange = (e) => updateLive({ ttsLang: e.target.value });
      $("ps-autonext").onchange = (e) => updateLive({ autoNextSpeed: e.target.value });
      $("ps-autospeak").onchange = (e) => updateLive({ autoSpeak: e.target.checked });
      $("ps-sfx").onchange = (e) => updateLive({ soundFx: e.target.checked });
      if ($("ps-skip-fc")) $("ps-skip-fc").onchange = (e) => updateLive({ skipFlashcard: e.target.checked });

      $("ps-tts-rate").oninput = (e) => {
        const rate = Number(e.target.value) / 100;
        $("ps-tts-rate-val").textContent = `${rate.toFixed(2)}x`;
        updateLive({ ttsRate: rate });
      };
      $("ps-overlay").oninput = (e) => {
        const v = Number(e.target.value) / 100;
        $("ps-overlay-val").textContent = `${e.target.value}%`;
        updateLive({ bgOverlay: v });
      };
      $("ps-blur").oninput = (e) => {
        const v = Number(e.target.value);
        $("ps-blur-val").textContent = `${v}px`;
        updateLive({ bgBlur: v });
      };

      $("ps-bg-pick").onclick = () => $("ps-bg-file").click();
      $("ps-bg-clear").onclick = () => {
        updateLive({ bgImage: "" });
        showToast("Đã xóa ảnh nền!", "info");
      };
      $("ps-bg-file").onchange = async (e) => {
        if (!e.target.files[0]) return;
        try {
          const dataUrl = await resizeImageToDataUrl(e.target.files[0]);
          updateLive({ bgImage: dataUrl });
          showToast("Đã áp dụng ảnh nền cá nhân!", "success");
        } catch (err) {
          showToast(err.message, "error");
        }
        e.target.value = "";
      };
    }, 10);
  }

  // ── Save / Restore Log Handlers (Method B) ────────────────
  function handleSaveLogClick() {
    const filename = global.LexStorage.exportLogFile();
    showToast(`Đã xuất file Log: ${filename}`, "success", 4200);
  }

  async function handleImportLogFile(file) {
    try {
      const text = await file.text();
      const obj = JSON.parse(text);
      await global.LexStorage.importLogObject(obj);
      applyPersonalizationSettings();
      renderSrsBadges();
      renderDeckBar();
      renderQuizDeckList();
      rebuildCombinedQuizPool();
      renderRelationsSetup();
      if (activeTab === "stats") renderStatsTab();
      if (!$("vocab-editor-drawer").classList.contains("hidden")) renderVocabEditorTab();
      if (!$("quiz-editor-drawer").classList.contains("hidden")) renderQuizEditorTable();
      if (!$("rel-editor-drawer").classList.contains("hidden")) renderRelEditor();
      const state = global.LexStorage.getState();
      if (state.active_deck_id && state.decks[state.active_deck_id]) {
        startTrainer({ sourceType: "deck", deckId: state.active_deck_id, studyMode: "daily" });
      }
      await verifyActiveVocabOnStartup();
      scheduleAutoLogWrite();
      await refreshAutoLogUI();
      showToast(`Đã nạp thành công Log từ "${file.name}"!`, "success", 4000);
    } catch (err) {
      showToast(`Lỗi đọc file Log: ${err.message}`, "error", 4500);
    }
  }

  async function handleLoadVocabFile(fileOrEntry) {
    const file = fileOrEntry && fileOrEntry.file ? fileOrEntry.file : fileOrEntry;
    const handle = fileOrEntry && fileOrEntry.handle ? fileOrEntry.handle : null;
    if (!file) return;
    try {
      showToast(`Đang đọc "${file.name}"...`, "info", 2000);
      const words = await global.LexParsers.parseVocabFile(file);
      if (!words.length) {
        showToast("Không tìm thấy từ vựng hợp lệ trong file!", "warn");
        return;
      }
      const deckId = file.name.replace(/\.(apkg|txt|tsv|xlsx|xls)$/i, ".csv");
      const state = global.LexStorage.getState();
      state.decks[deckId] = {
        id: deckId,
        name: deckId,
        words,
        sourceName: file.name,
        sourceLastModified: file.lastModified
      };
      state.active_deck_id = deckId;
      if (handle) {
        await global.LexStorage.saveFileHandle(getHandleKey("vocab", deckId), handle);
      }
      global.LexStorage.saveState(true);
      hideVocabSourceBanner();
      showToast(`Đã nạp ${words.length} từ vào bộ "${deckId}"!`, "success");
      startTrainer({ sourceType: "deck", deckId, studyMode: "daily" });
    } catch (err) {
      showToast(`Lỗi đọc file từ vựng: ${err.message}`, "error", 4500);
    }
  }

  // ── Inline Vocab Editor Drawer ────────────────────────────
  function toggleVocabEditor(open) {
    const show = open === undefined ? $("vocab-editor-drawer").classList.contains("hidden") : open;
    $("vocab-editor-drawer").classList.toggle("hidden", !show);
    $("learn-study-wrap").classList.toggle("hidden", show);
    if (show) {
      renderVocabEditorTab();
      setTimeout(() => $("ve-word").focus(), 20);
    } else {
      renderDeckBar();
    }
  }

  function renderVocabEditorTab() {
    const state = global.LexStorage.getState();
    const sel = $("vocab-deck-select");
    const ids = Object.keys(state.decks || {});
    sel.innerHTML = "";
    if (!ids.length) {
      sel.innerHTML = `<option value="">— Chưa có bộ từ —</option>`;
      $("vocab-count-label").textContent = "0 từ";
      $("vocab-preview-body").innerHTML = "";
      return;
    }
    if (!vocabEditorDeckId || !state.decks[vocabEditorDeckId]) {
      vocabEditorDeckId = state.active_deck_id || ids[0];
    }
    ids.forEach((id) => {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = `${id} (${state.decks[id].words.length} từ)`;
      if (id === vocabEditorDeckId) opt.selected = true;
      sel.appendChild(opt);
    });

    const query = ($("vocab-search-input").value || "").trim().toLowerCase();
    const words = state.decks[vocabEditorDeckId]?.words || [];
    const indexed = words.map((w, idx) => ({ w, idx }));
    const filtered = query
      ? indexed.filter(
          ({ w }) =>
            (w.word || "").toLowerCase().includes(query) ||
            (w.meaning || "").toLowerCase().includes(query)
        )
      : indexed;

    $("vocab-count-label").textContent = `Hiển thị ${Math.min(filtered.length, 200)} / ${filtered.length} từ`;
    const tbody = $("vocab-preview-body");
    tbody.innerHTML = filtered
      .slice(-200)
      .reverse()
      .map(
        ({ w, idx }) => `
        <tr>
          <td><strong>${escapeHtml(w.word)}</strong></td>
          <td>${escapeHtml(w.type || "—")}</td>
          <td>${escapeHtml(w.meaning)}</td>
          <td>${escapeHtml(w.example || "—")}</td>
          <td>${escapeHtml(w.translate_example || "—")}</td>
          <td><button type="button" class="quiz-deck-del ve-del-row" data-idx="${idx}" title="Xóa từ này">✕</button></td>
        </tr>`
      )
      .join("");

    tbody.querySelectorAll(".ve-del-row").forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.dataset.idx);
        words.splice(i, 1);
        global.LexStorage.saveState(true);
        renderVocabEditorTab();
        renderDeckBar();
      };
    });
  }

  function handleSaveNewVocabRow() {
    const word = $("ve-word").value.trim();
    const type = $("ve-type").value.trim();
    const meaning = $("ve-meaning").value.trim();
    const example = $("ve-example").value.trim();
    const translate_example = $("ve-ex-vi").value.trim();

    if (!word || !meaning) {
      showToast("Vui lòng nhập ít nhất Từ tiếng Anh và Nghĩa tiếng Việt!", "warn");
      return;
    }
    const state = global.LexStorage.getState();
    if (!vocabEditorDeckId || !state.decks[vocabEditorDeckId]) {
      vocabEditorDeckId = "my_vocabulary.csv";
      state.decks[vocabEditorDeckId] = { id: vocabEditorDeckId, name: vocabEditorDeckId, words: [] };
      state.active_deck_id = vocabEditorDeckId;
    }

    const deck = state.decks[vocabEditorDeckId];
    const key = deckKeyStr({ word, meaning });
    if (deck.words.some((w) => deckKeyStr(w) === key)) {
      showToast(`Từ "${word}" đã có trong bộ "${vocabEditorDeckId}"!`, "warn");
      return;
    }

    deck.words.push({ word, type, meaning, example, translate_example });
    global.LexStorage.saveState(true);
    ["ve-word", "ve-type", "ve-meaning", "ve-example", "ve-ex-vi"].forEach((id) => ($(id).value = ""));
    $("ve-word").focus();
    renderVocabEditorTab();
    renderDeckBar();
    showToast(`Đã lưu "${word}" vào ${vocabEditorDeckId}!`, "success");
  }

  // ── Quiz Tab (Multi-File Support) ─────────────────────────
  function updateQuizMistakeBadge() {
    const cnt = (global.LexStorage.getState().quiz_mistakes || []).length;
    const btn = $("btn-quiz-mistakes");
    btn.textContent = cnt > 0 ? `⚠️ Ôn câu sai (${cnt} câu)` : "⚠️ Câu sai (0)";
    btn.disabled = cnt === 0;
  }

  function renderQuizDeckList() {
    const state = global.LexStorage.getState();
    const qDecks = state.quiz_decks || {};
    const names = Object.keys(qDecks);
    const listEl = $("quiz-deck-list");
    if (!names.length) {
      listEl.classList.add("hidden");
      listEl.innerHTML = "";
      return;
    }

    listEl.classList.remove("hidden");
    listEl.innerHTML = "";
    names.forEach((name) => {
      const d = qDecks[name];
      const chip = document.createElement("label");
      chip.className = `quiz-deck-chip ${d.selected ? "selected" : ""}`;
      chip.innerHTML = `
        <input type="checkbox" ${d.selected ? "checked" : ""} />
        <span>📄 ${escapeHtml(d.sourceName || name)} (${(d.items || []).length} câu)</span>
        <button type="button" class="quiz-deck-relink" title="Chọn lại đường dẫn / file (giữ tiến độ)">🔗</button>
        <button type="button" class="quiz-deck-del" title="Xóa bộ đề này">✕</button>
      `;
      const cb = chip.querySelector("input");
      cb.onchange = () => {
        d.selected = cb.checked;
        global.LexStorage.saveState(true);
        renderQuizDeckList();
        rebuildCombinedQuizPool();
      };
      chip.querySelector(".quiz-deck-relink").onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        relinkDeckFromPicker("quiz", name);
      };
      chip.querySelector(".quiz-deck-del").onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        deleteDeckByKind("quiz", name);
      };
      listEl.appendChild(chip);
    });
  }

  function rebuildCombinedQuizPool() {
    const state = global.LexStorage.getState();
    const qDecks = state.quiz_decks || {};
    const selectedNames = Object.keys(qDecks).filter((n) => qDecks[n].selected);
    const combined = [];
    selectedNames.forEach((n) => {
      (qDecks[n].items || []).forEach((item) => combined.push(item));
    });

    quizQuestions = combined;
    quizInMistakeMode = false;

    if (!combined.length) {
      $("quiz-file-label").textContent = "Chưa chọn bộ đề nào";
      $("btn-quiz-start").disabled = true;
      return;
    }

    const labelPrefix = selectedNames.length === 1 ? `📄 ${selectedNames[0]}` : `📚 Đang trộn ${selectedNames.length} file`;
    $("quiz-file-label").textContent = `${labelPrefix} (${combined.length} câu)`;
    const slider = $("quiz-num-slider");
    const maxVal = Math.min(combined.length, 150);
    slider.max = String(Math.max(1, maxVal));
    const curVal = Math.min(combined.length, parseInt(slider.value, 10) || 10);
    slider.value = String(Math.max(1, curVal));
    $("quiz-num-val").textContent = slider.value;
    $("btn-quiz-start").disabled = false;
  }

  async function verifySelectedDecks(kind, names, onAllOk) {
    for (const name of names) {
      const res = await verifyDeckSource(kind, name, { interactive: true });
      if (res.status === "broken" || res.status === "missing_data") {
        openMissingFileModal({
          kind,
          id: name,
          reason: res.reason,
          onRecovered: () => verifySelectedDecks(kind, names, onAllOk),
          onDeleted: () => {
            const remaining = names.filter((n) => n !== name && getDeckObject(kind, n));
            if (remaining.length) verifySelectedDecks(kind, remaining, onAllOk);
          }
        });
        return;
      }
      if (res.status === "updated") {
        refreshViewsAfterDeckChange(kind);
        showToast(`Đã đồng bộ nội dung mới từ "${res.name}"!`, "info");
      }
    }
    onAllOk();
  }

  async function handleQuizFileLoad(filesOrEntries) {
    const rawList = filesOrEntries instanceof FileList || Array.isArray(filesOrEntries)
      ? Array.from(filesOrEntries)
      : [filesOrEntries];
    const entries = rawList.map((x) => (x && x.file ? x : { file: x, handle: null }));
    const state = global.LexStorage.getState();
    if (!state.quiz_decks) state.quiz_decks = {};

    let totalLoaded = 0;
    let fileCount = 0;
    for (const { file, handle } of entries) {
      if (!file) continue;
      try {
        const items = await global.LexParsers.parseQuizFile(file);
        if (!items.length) {
          showToast(`"${file.name}" không có câu hỏi hợp lệ!`, "warn");
          continue;
        }
        state.quiz_decks[file.name] = {
          name: file.name,
          items,
          selected: true,
          sourceName: file.name,
          sourceLastModified: file.lastModified
        };
        if (handle) {
          await global.LexStorage.saveFileHandle(getHandleKey("quiz", file.name), handle);
        }
        totalLoaded += items.length;
        fileCount++;
      } catch (err) {
        showToast(`Lỗi đọc "${file.name}": ${err.message}`, "error");
      }
    }

    if (fileCount > 0) {
      global.LexStorage.saveState(true);
      renderQuizDeckList();
      rebuildCombinedQuizPool();
      showToast(`Đã nạp ${totalLoaded} câu từ ${fileCount} file trắc nghiệm!`, "success");
    }
  }

  async function startQuizWithVerify() {
    if (quizInMistakeMode) {
      startQuizSession();
      return;
    }
    const state = global.LexStorage.getState();
    const qDecks = state.quiz_decks || {};
    const selectedNames = Object.keys(qDecks).filter((n) => qDecks[n].selected);
    if (!selectedNames.length) {
      startQuizSession();
      return;
    }
    await verifySelectedDecks("quiz", selectedNames, () => {
      rebuildCombinedQuizPool();
      startQuizSession();
    });
  }

  function startQuizSession() {
    if (!quizQuestions.length) return;
    const n = parseInt($("quiz-num-slider").value, 10) || 10;
    quizQueue = shuffleArray(quizQuestions).slice(0, Math.min(n, quizQuestions.length));
    quizTotalSession = quizQueue.length;
    quizCorrect = 0;
    quizWrong = 0;
    quizAnswered = false;
    $("quiz-setup-area").classList.add("hidden");
    $("quiz-play-area").classList.remove("hidden");
    nextQuizQuestion();
  }

  function stopQuizTimers() {
    if (quizTimerId) clearInterval(quizTimerId);
    if (quizAutoNextId) clearTimeout(quizAutoNextId);
    quizTimerId = null;
    quizAutoNextId = null;
  }

  function nextQuizQuestion() {
    stopQuizTimers();
    quizAnswered = false;
    if (!quizQueue.length) {
      finishQuizSession();
      return;
    }

    quizCurrent = quizQueue.shift();
    const done = quizTotalSession - quizQueue.length - 1;
    $("quiz-progress-fill").style.width = `${(done / quizTotalSession) * 100}%`;
    $("quiz-remain-label").textContent = `${done + 1} / ${quizTotalSession}`;
    $("quiz-q-text").textContent = quizCurrent.question;
    $("quiz-result-line").textContent = "";
    $("quiz-result-line").className = "feedback-line";

    const contents = shuffleArray([quizCurrent.A, quizCurrent.B, quizCurrent.C, quizCurrent.D]);
    const labels = ["A", "B", "C", "D"];
    const correctText = quizCurrent[quizCurrent.answer] || "";
    const options = labels.map((lbl, idx) => ({
      label: lbl,
      text: contents[idx] || "",
      isCorrect: (contents[idx] || "") === correctText
    }));

    const grid = $("quiz-choices-grid");
    grid.innerHTML = "";
    options.forEach((opt) => {
      const b = document.createElement("button");
      b.className = "mc-btn";
      b.innerHTML = `<span class="mc-key">${opt.label}</span><span>${escapeHtml(opt.text)}</span>`;
      b.onclick = () => onQuizAnswer(opt, options, b);
      grid.appendChild(b);
    });

    const useTimer = $("quiz-timer-check").checked;
    const totalSecs = Math.max(3, parseInt($("quiz-timer-secs").value, 10) || 15);
    const bar = $("quiz-timer-fill");
    bar.classList.remove("timer-fill-danger");
    if (useTimer) {
      $("quiz-timer-row").classList.remove("hidden");
      let left = totalSecs;
      $("quiz-timer-label").textContent = `⏱ ${left}s`;
      bar.style.width = "100%";
      quizTimerId = setInterval(() => {
        left--;
        $("quiz-timer-label").textContent = `⏱ ${left}s`;
        bar.style.width = `${(left / totalSecs) * 100}%`;
        if (left <= 3) bar.classList.add("timer-fill-danger");
        if (left <= 0) {
          onQuizAnswer(null, options, null);
        }
      }, 1000);
    } else {
      $("quiz-timer-row").classList.add("hidden");
    }
  }

  function onQuizAnswer(chosen, options, btnEl) {
    if (quizAnswered) return;
    quizAnswered = true;
    stopQuizTimers();

    const state = global.LexStorage.getState();
    const isCorrect = chosen !== null && chosen.isCorrect;

    Array.from($("quiz-choices-grid").querySelectorAll(".mc-btn")).forEach((b, idx) => {
      b.disabled = true;
      if (options[idx] && options[idx].isCorrect) b.classList.add("correct");
      else if (b === btnEl && !isCorrect) b.classList.add("wrong");
    });

    playSfx(isCorrect ? "correct" : "wrong");
    if (isCorrect) {
      quizCorrect++;
      $("quiz-result-line").textContent = "✔ Đúng!";
      $("quiz-result-line").className = "feedback-line ok";
      if (quizInMistakeMode) {
        state.quiz_mistakes = state.quiz_mistakes.filter(
          (m) => m.question.trim().toLowerCase() !== quizCurrent.question.trim().toLowerCase()
        );
        global.LexStorage.saveState(true);
      }
    } else {
      quizWrong++;
      const ansLbl = quizCurrent.answer;
      const ansTxt = quizCurrent[ansLbl] || "";
      $("quiz-result-line").textContent = chosen
        ? `✘ Sai! Đáp án: ${ansLbl}. ${ansTxt}`
        : `⏱ Hết giờ! Đáp án: ${ansLbl}. ${ansTxt}`;
      $("quiz-result-line").className = "feedback-line err";

      const key = quizCurrent.question.trim().toLowerCase();
      state.quiz_mistakes = state.quiz_mistakes.filter((m) => m.question.trim().toLowerCase() !== key);
      state.quiz_mistakes.push(Object.assign({}, quizCurrent));
      global.LexStorage.saveState(true);
      quizQueue.push(quizCurrent);
    }

    updateQuizMistakeBadge();
    quizAutoNextId = setTimeout(nextQuizQuestion, 1800);
  }

  function finishQuizSession() {
    stopQuizTimers();
    const tot = quizCorrect + quizWrong;
    const acc = tot ? Math.round((quizCorrect * 100) / tot) : 0;
    global.LexSRS.appendSessionLog({
      type: "quiz",
      title: quizInMistakeMode ? "Luyện câu sai Trắc nghiệm" : "Làm bài Trắc nghiệm",
      learned_new: 0,
      correct: quizCorrect,
      wrong: quizWrong,
      accuracy: acc,
      words: []
    });
    $("quiz-play-area").classList.add("hidden");
    $("quiz-setup-area").classList.remove("hidden");
    updateQuizMistakeBadge();
    showToast(`Hoàn thành Quiz! Đúng ${quizCorrect} · Sai ${quizWrong} (${acc}%)`, "success", 4500);
  }

  // ── Synonyms & Antonyms Mode (Separate SRS, Pacing, Mistakes & Resume) ──
  const REL_FALLBACK_DISTRACTORS = [
    "ancient", "brief", "calm", "distant", "eager", "fragile", "gentle", "harsh",
    "idle", "jolly", "keen", "loyal", "modest", "narrow", "obvious", "polite"
  ];

  function getRelDeckStoreKey(mode = relMode) {
    return mode === "antonym" ? "antonym_decks" : "synonym_decks";
  }

  function getAllRelationRows(mode = relMode) {
    const state = global.LexStorage.getState();
    const store = state[getRelDeckStoreKey(mode)] || {};
    const all = [];
    Object.values(store).forEach((d) => {
      (d.items || []).forEach((item) => all.push(item));
    });
    return all;
  }

  function pauseAndSaveCurrentRelationIfActive() {
    if (
      !$("rel-play-area").classList.contains("hidden") &&
      (relQueue.length > 0 || (relCurrent && !relAnswered))
    ) {
      if (relCurrent && !relAnswered && relCurrent.raw) {
        relQueue.unshift(relCurrent.raw);
      }
      persistRelActiveSession();
    }
    stopRelationTimers();
  }

  function setRelationMode(mode) {
    const nextMode = mode === "antonym" ? "antonym" : "synonym";
    if (nextMode !== relMode) {
      pauseAndSaveCurrentRelationIfActive();
    }
    relMode = nextMode;
    $("rel-play-area").classList.add("hidden");
    $("rel-completion-area").classList.add("hidden");
    $("rel-editor-drawer").classList.add("hidden");
    $("rel-setup-area").classList.remove("hidden");
    renderRelationsSetup();
  }

  function renderRelSrsBadges() {
    const summary = global.LexSRS.getRelReviewSummary(relMode);
    REVIEW_STAGES.forEach((stage) => {
      const card = $(`rel-srs-card-${stage}`);
      const sub = $(`rel-srs-sub-${stage}`);
      if (!card || !sub) return;
      const info = summary[stage];
      card.classList.remove("due", "waiting");
      if (info.count === 0) {
        sub.textContent = "0 câu";
      } else if (info.is_due) {
        card.classList.add("due");
        sub.textContent = `🔔 ${info.due_count}/${info.count} câu cần ôn`;
      } else if (info.due_time) {
        card.classList.add("waiting");
        sub.textContent = `📚 ${info.count} câu · còn ${formatCountdown(info.due_time)}`;
      } else {
        sub.textContent = `${info.count} câu`;
      }
    });

    const mistakes = global.LexSRS.getRelMistakes(relMode);
    const mCard = $("rel-srs-card-mistake");
    const mSub = $("rel-srs-sub-mistake");
    if (mCard && mSub) {
      mCard.classList.toggle("mistake-has", mistakes.length > 0);
      mSub.textContent = mistakes.length > 0 ? `⚠️ ${mistakes.length} câu sai` : "0 câu sai";
    }

    const navBtn = $("nav-tab-relations");
    if (navBtn) {
      const totalDue = global.LexSRS.getAllRelDueCount();
      navBtn.textContent = totalDue > 0 ? `🔗 Đồng / Trái nghĩa (🔔 ${totalDue})` : "🔗 Đồng / Trái nghĩa";
    }
  }

  function renderRelationsSetup() {
    const isSyn = relMode === "synonym";
    $("btn-rel-mode-syn").className = `rel-mode-btn ${isSyn ? "active-syn" : ""}`;
    $("btn-rel-mode-ant").className = `rel-mode-btn ${!isSyn ? "active-ant" : ""}`;
    $("btn-rel-load").textContent = isSyn
      ? "📂 Chọn file Đồng nghĩa (.csv/.xlsx)"
      : "📂 Chọn file Trái nghĩa (.csv/.xlsx)";
    $("rel-bar-title").textContent = isSyn ? "🟢 Đồng nghĩa (Synonyms)" : "🔴 Trái nghĩa (Antonyms)";

    $("rel-guide-box").innerHTML = isSyn
      ? `<strong>🟢 Quy tắc Đồng nghĩa (.csv / .xlsx):</strong> Mỗi dòng gồm các từ đồng nghĩa với nhau (vd: <code>happy, joyful, cheerful, glad</code>). Hệ thống tách <strong>mỗi từ trên dòng thành 1 câu hỏi riêng</strong> để không bỏ sót từ nào; 3 đáp án nhiễu lấy ngẫu nhiên từ <strong>3 dòng khác nhau</strong>.`
      : `<strong>🔴 Quy tắc Trái nghĩa (.csv / .xlsx):</strong> Cột 1 là từ gốc, các cột sau là các từ trái nghĩa (vd: <code>hot, cold, freezing, chilly</code>). Hệ thống hỏi <strong>từng từ ở các cột sau (khác cột 1)</strong> để tìm từ trái nghĩa ở cột 1; 3 đáp án nhiễu lấy ngẫu nhiên từ <strong>cột 1 của các dòng khác</strong>.`;

    const state = global.LexStorage.getState();
    const store = state[getRelDeckStoreKey()] || {};
    const names = Object.keys(store);
    const listEl = $("rel-deck-list");

    if (!names.length) {
      listEl.classList.add("hidden");
      listEl.innerHTML = "";
    } else {
      listEl.classList.remove("hidden");
      listEl.innerHTML = "";
      names.forEach((name) => {
        const d = store[name];
        const chip = document.createElement("label");
        chip.className = `quiz-deck-chip ${d.selected ? "selected" : ""}`;
        chip.innerHTML = `
          <input type="checkbox" ${d.selected ? "checked" : ""} />
          <span>📄 ${escapeHtml(d.sourceName || name)} (${(d.items || []).length} dòng)</span>
          <button type="button" class="quiz-deck-relink" title="Chọn lại đường dẫn / file (giữ tiến độ)">🔗</button>
          <button type="button" class="quiz-deck-del" title="Xóa file này">✕</button>
        `;
        const cb = chip.querySelector("input");
        cb.onchange = () => {
          d.selected = cb.checked;
          global.LexStorage.saveState(true);
          renderRelationsSetup();
        };
        chip.querySelector(".quiz-deck-relink").onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          relinkDeckFromPicker(relMode, name);
        };
        chip.querySelector(".quiz-deck-del").onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          deleteDeckByKind(relMode, name);
        };
        listEl.appendChild(chip);
      });
    }

    // Build selected rows & expanded question items
    const selectedNames = names.filter((n) => store[n].selected);
    const combined = [];
    selectedNames.forEach((n) => {
      (store[n].items || []).forEach((item) => combined.push(item));
    });
    relRowsPool = combined;
    relItemsPool = global.LexSRS.expandRelationRows(combined, relMode);

    const stats = global.LexSRS.getRelStats(relMode, relItemsPool);
    $("rel-prog-pill").textContent = `Tiến độ: ${stats.learned}/${stats.total} câu (${stats.percent}%)`;
    $("rel-today-pill").textContent = `🎯 Hôm nay: ${stats.today_learned}/${stats.daily_limit}`;
    $("btn-rel-limit").textContent = `⚙️ ${stats.daily_limit} câu/ngày`;
    $("btn-rel-review").disabled = stats.learned === 0;
    $("btn-rel-extra").disabled = relItemsPool.length === 0;

    // Resume banner if an in-progress session exists
    const savedSess = global.LexSRS.getRelActiveSession(relMode);
    const resumeBanner = $("rel-resume-banner");
    if (savedSess && Array.isArray(savedSess.queue) && savedSess.queue.length > 0) {
      resumeBanner.classList.remove("hidden");
      $("rel-resume-text").textContent =
        `⏯️ Có phiên đang học dở (${savedSess.title || ""}) — Còn ${savedSess.queue.length}/${savedSess.totalSession} câu (✅ ${savedSess.correct || 0} · ❌ ${savedSess.wrong || 0})`;
    } else {
      resumeBanner.classList.add("hidden");
    }

    renderRelSrsBadges();

    if (!relItemsPool.length) {
      $("rel-file-label").textContent = isSyn ? "Chưa chọn file đồng nghĩa" : "Chưa chọn file trái nghĩa";
      $("rel-daily-info").textContent = "Nạp file .csv hoặc .xlsx để bắt đầu học theo mục tiêu ngày.";
      $("btn-rel-start").disabled = true;
      $("btn-rel-cram").disabled = true;
    } else {
      const prefix = selectedNames.length === 1 ? `📄 ${selectedNames[0]}` : `📚 Đang gộp ${selectedNames.length} file`;
      $("rel-file-label").textContent = `${prefix} (${combined.length} dòng ➔ ${relItemsPool.length} câu hỏi)`;
      const dailyInfo = global.LexSRS.getRelSessionItems(relMode, relItemsPool, "daily", false);
      if (dailyInfo.status === "QUOTA_REACHED") {
        $("rel-daily-info").textContent = `🎉 Đã đạt chỉ tiêu hôm nay (${stats.today_learned}/${stats.daily_limit} câu). Nhấn "➕ Học tiếp" để học thêm!`;
        $("btn-rel-start").textContent = `➕ Học tiếp ${stats.daily_limit} câu mới`;
      } else if (dailyInfo.status === "ALL_COMPLETED") {
        $("rel-daily-info").textContent = `🏆 Đã học hết toàn bộ ${stats.total} câu! Bạn có thể ôn SRS hoặc Luyện tất cả.`;
        $("btn-rel-start").textContent = `🔁 Ôn lại câu đã học`;
      } else {
        $("rel-daily-info").textContent = `📅 Chỉ tiêu còn lại hôm nay: ${dailyInfo.items.length} câu mới (còn tổng ${stats.remaining} câu chưa học).`;
        $("btn-rel-start").textContent = `▶ Học ${dailyInfo.items.length} câu hôm nay`;
      }
      $("btn-rel-start").disabled = false;
      $("btn-rel-cram").disabled = false;
    }
  }

  async function handleRelationFilesLoad(filesOrEntries) {
    const rawList = filesOrEntries instanceof FileList || Array.isArray(filesOrEntries)
      ? Array.from(filesOrEntries)
      : [filesOrEntries];
    const entries = rawList.map((x) => (x && x.file ? x : { file: x, handle: null }));
    const state = global.LexStorage.getState();
    const storeKey = getRelDeckStoreKey();
    if (!state[storeKey]) state[storeKey] = {};

    let loadedRows = 0;
    let fileCount = 0;
    for (const { file, handle } of entries) {
      if (!file) continue;
      try {
        const items = await global.LexParsers.parseRelationFile(file, relMode);
        if (!items.length) {
          showToast(`"${file.name}" cần tối thiểu 2 cột từ hợp lệ trên mỗi dòng!`, "warn");
          continue;
        }
        state[storeKey][file.name] = {
          name: file.name,
          items,
          selected: true,
          sourceName: file.name,
          sourceLastModified: file.lastModified
        };
        if (handle) {
          await global.LexStorage.saveFileHandle(getHandleKey(relMode, file.name), handle);
        }
        loadedRows += items.length;
        fileCount++;
      } catch (err) {
        showToast(`Lỗi đọc "${file.name}": ${err.message}`, "error");
      }
    }

    if (fileCount > 0) {
      global.LexStorage.saveState(true);
      renderRelationsSetup();
      const label = relMode === "synonym" ? "đồng nghĩa" : "trái nghĩa";
      showToast(`Đã nạp ${loadedRows} dòng từ ${fileCount} file ${label}!`, "success");
    }
  }

  async function startRelWithVerify(opts) {
    const state = global.LexStorage.getState();
    const store = state[getRelDeckStoreKey()] || {};
    const selectedNames = Object.keys(store).filter((n) => store[n].selected);
    if (!selectedNames.length) {
      startRelationSession(opts);
      return;
    }
    await verifySelectedDecks(relMode, selectedNames, () => {
      renderRelationsSetup();
      startRelationSession(opts);
    });
  }

  async function resumeRelWithVerify() {
    const saved = global.LexSRS.getRelActiveSession(relMode);
    if (!saved) return;
    const state = global.LexStorage.getState();
    const store = state[getRelDeckStoreKey()] || {};
    const names = Object.keys(store);
    const targetNames = names.filter((n) => store[n].selected);
    const checkList = targetNames.length ? targetNames : names;

    if (!checkList.length) {
      openModal({
        title: "⚠️ Không tìm thấy file nguồn của phiên học dở",
        bodyHtml: `
          <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
            Phiên đang học dở: <strong>${escapeHtml(saved.title || "Đồng / Trái nghĩa")}</strong><br><br>
            <span style="color:#fca5a5;">Không còn file nguồn nào trong danh sách (file có thể đã bị xóa hoặc mất đường dẫn).</span><br><br>
            Bạn có thể <strong>chọn lại file nguồn</strong> để tiếp tục phiên học dở, hoặc <strong>xóa bỏ</strong> phiên học dở này.
          </p>`,
        actions: [
          {
            label: "📂 Chọn lại đường dẫn / file",
            cls: "btn-primary",
            onClick: () => pickEntriesWithFallback({
              multiple: true,
              pickerTypes: PICKER_TYPES_TABLE,
              fallbackInputId: "input-rel-file",
              onEntries: async (entries) => {
                await handleRelationFilesLoad(entries);
                const updatedStore = global.LexStorage.getState()[getRelDeckStoreKey()] || {};
                if (Object.keys(updatedStore).length) {
                  startRelationSession({ resumeSession: saved });
                }
              }
            })
          },
          {
            label: "🗑️ Xóa phiên học dở",
            cls: "btn-danger",
            onClick: () => {
              global.LexSRS.clearRelActiveSession(relMode);
              renderRelationsSetup();
              showToast("Đã xóa phiên học dở.", "info");
            }
          },
          { label: "Để sau", cls: "btn-outline" }
        ]
      });
      return;
    }

    await verifySelectedDecks(relMode, checkList, () => {
      renderRelationsSetup();
      startRelationSession({ resumeSession: saved });
    });
  }

  function downloadSampleRelationCsv() {
    if (relMode === "synonym") {
      global.LexStorage.downloadCsvFile(
        "sample_synonyms.csv",
        ["word_1", "word_2", "word_3", "word_4"],
        [
          { word_1: "happy", word_2: "joyful", word_3: "cheerful", word_4: "glad" },
          { word_1: "big", word_2: "large", word_3: "huge", word_4: "enormous" },
          { word_1: "fast", word_2: "quick", word_3: "rapid", word_4: "swift" },
          { word_1: "smart", word_2: "intelligent", word_3: "clever", word_4: "bright" },
          { word_1: "beautiful", word_2: "pretty", word_3: "lovely", word_4: "gorgeous" },
          { word_1: "difficult", word_2: "hard", word_3: "tough", word_4: "challenging" }
        ]
      );
      showToast("Đã tải sample_synonyms.csv!", "success");
    } else {
      global.LexStorage.downloadCsvFile(
        "sample_antonyms.csv",
        ["word", "antonym_1", "antonym_2", "antonym_3"],
        [
          { word: "hot", antonym_1: "cold", antonym_2: "freezing", antonym_3: "chilly" },
          { word: "happy", antonym_1: "sad", antonym_2: "unhappy", antonym_3: "miserable" },
          { word: "fast", antonym_1: "slow", antonym_2: "sluggish", antonym_3: "" },
          { word: "strong", antonym_1: "weak", antonym_2: "fragile", antonym_3: "feeble" },
          { word: "modern", antonym_1: "ancient", antonym_2: "old", antonym_3: "outdated" },
          { word: "rich", antonym_1: "poor", antonym_2: "needy", antonym_3: "" }
        ]
      );
      showToast("Đã tải sample_antonyms.csv!", "success");
    }
  }

  function buildRelationQuestion(item, allPoolRows) {
    const qWord = item.qWord;
    const ansWord = item.mode === "antonym" ? item.base : shuffleArray(item.answers || [])[0];
    const groupWords = item.groupWords || [qWord, ansWord];

    const qLow = String(qWord || "").trim().toLowerCase();
    const forbidden = new Set(groupWords.map((w) => String(w || "").trim().toLowerCase()));

    // Also exclude words from any other row that shares qWord (prevents ambiguous distractors)
    for (const r of allPoolRows) {
      if (item.mode === "antonym") {
        const rAll = [r.base].concat(r.antonyms || []);
        if (rAll.some((w) => String(w || "").trim().toLowerCase() === qLow)) {
          forbidden.add(String(r.base || "").trim().toLowerCase());
        }
      } else {
        const rWords = r.words || [];
        if (rWords.some((w) => String(w || "").trim().toLowerCase() === qLow)) {
          rWords.forEach((w) => forbidden.add(String(w || "").trim().toLowerCase()));
        }
      }
    }

    const usedDistractors = new Set();
    const distractors = [];
    const otherRows = shuffleArray(
      allPoolRows.filter((r) => {
        if (item.mode === "antonym") {
          return String(r.base || "").trim().toLowerCase() !== String(item.base || "").trim().toLowerCase();
        }
        const rk = `syn_row|${(r.words || []).map((w) => String(w || "").trim().toLowerCase()).sort().join("|")}`;
        return rk !== item.rowKey;
      })
    );

    if (item.mode === "antonym") {
      // Antonym distractors: pick 3 random words from Column 1 (base) of other rows
      for (const other of otherRows) {
        if (distractors.length >= 3) break;
        const col1 = String(other.base || "").trim();
        const low = col1.toLowerCase();
        if (col1 && !forbidden.has(low) && !usedDistractors.has(low)) {
          usedDistractors.add(low);
          distractors.push(col1);
        }
      }
    } else {
      // Synonym distractors: pick 1 random word from each of 3 DIFFERENT other rows
      for (const other of otherRows) {
        if (distractors.length >= 3) break;
        const pick = shuffleArray(other.words || []).find((w) => {
          const low = String(w || "").trim().toLowerCase();
          return low && !forbidden.has(low) && !usedDistractors.has(low);
        });
        if (pick) {
          usedDistractors.add(pick.trim().toLowerCase());
          distractors.push(pick);
        }
      }
    }

    // Fallback only if loaded file has < 4 distinct rows
    if (distractors.length < 3) {
      for (const other of otherRows) {
        if (distractors.length >= 3) break;
        const cands = item.mode === "antonym" ? [other.base].concat(other.antonyms || []) : other.words || [];
        for (const w of cands) {
          if (distractors.length >= 3) break;
          const low = String(w || "").trim().toLowerCase();
          if (low && !forbidden.has(low) && !usedDistractors.has(low)) {
            usedDistractors.add(low);
            distractors.push(w);
          }
        }
      }
    }

    if (distractors.length < 3) {
      for (const fb of shuffleArray(REL_FALLBACK_DISTRACTORS)) {
        if (distractors.length >= 3) break;
        if (!forbidden.has(fb) && !usedDistractors.has(fb)) {
          usedDistractors.add(fb);
          distractors.push(fb);
        }
      }
    }

    const choices = shuffleArray(
      [{ text: ansWord, isCorrect: true }].concat(
        distractors.map((text) => ({ text, isCorrect: false }))
      )
    );

    return {
      raw: item,
      qWord,
      ansWord,
      groupWords,
      choices
    };
  }

  function stopRelationTimers() {
    if (relAutoNextId) {
      clearTimeout(relAutoNextId);
      relAutoNextId = null;
    }
  }

  function persistRelActiveSession() {
    if (!relQueue.length && (!relCurrent || relAnswered)) {
      global.LexSRS.clearRelActiveSession(relMode);
      return;
    }
    const remainingItems = [];
    if (relCurrent && !relAnswered && relCurrent.raw) {
      remainingItems.push(relCurrent.raw);
    }
    relQueue.forEach((it) => remainingItems.push(it));

    let title = relMode === "synonym" ? "Đồng nghĩa" : "Trái nghĩa";
    if (relSourceType === "review" && relStage) title += ` · SRS ${STAGE_LABELS[relStage]}`;
    else if (relSourceType === "mistake") title += " · Câu sai";
    else if (relStudyMode === "today") title += " · Ôn hôm nay";
    else if (relStudyMode === "learned") title += " · Ôn đã học";
    else title += " · Học mới";

    global.LexSRS.saveRelActiveSession(relMode, {
      title,
      sourceType: relSourceType,
      studyMode: relStudyMode,
      stage: relStage,
      queue: remainingItems,
      totalSession: relTotalSession,
      correct: relCorrect,
      wrong: relWrong,
      passedCount: relPassedCount,
      failedKeys: Array.from(relFailedKeys)
    });
  }

  function getDistractorRowsForRel() {
    if (relRowsPool.length) return relRowsPool;
    const all = getAllRelationRows(relMode);
    if (all.length) return all;
    // Construct pseudo-rows from queue/mistakes if user hasn't loaded original file
    const rows = [];
    const seen = new Set();
    relQueue.forEach((it) => {
      if (it.rowKey && !seen.has(it.rowKey)) {
        seen.add(it.rowKey);
        if (it.mode === "antonym") rows.push({ base: it.base, antonyms: it.groupWords.slice(1) });
        else rows.push({ words: it.groupWords });
      }
    });
    return rows;
  }

  function startRelationSession({ sourceType = "daily", studyMode = "daily", extraBatch = false, stage = null, reviewAll = false, resumeSession = null }) {
    stopRelationTimers();

    if (resumeSession) {
      relSourceType = resumeSession.sourceType || "daily";
      relStudyMode = resumeSession.studyMode || "daily";
      relStage = resumeSession.stage || null;
      relQueue = (resumeSession.queue || []).slice();
      relTotalSession = resumeSession.totalSession || relQueue.length;
      relCorrect = resumeSession.correct || 0;
      relWrong = resumeSession.wrong || 0;
      relPassedCount = resumeSession.passedCount || 0;
      relFailedKeys = new Set(resumeSession.failedKeys || []);
    } else {
      relSourceType = sourceType;
      relStudyMode = studyMode;
      relStage = stage;
      relCorrect = 0;
      relWrong = 0;
      relPassedCount = 0;
      relFailedKeys = new Set();

      if (sourceType === "mistake") {
        relQueue = shuffleArray(global.LexSRS.getRelMistakes(relMode));
        if (!relQueue.length) {
          showToast("Không có câu sai nào!", "info");
          return;
        }
      } else if (sourceType === "review" && stage) {
        let items = global.LexSRS.getRelStageItems(relMode, stage, !reviewAll);
        if (!items.length && !reviewAll) {
          items = global.LexSRS.getRelStageItems(relMode, stage, false);
        }
        if (!items.length) {
          showToast("Không có câu nào trong chặng ôn tập này!", "info");
          return;
        }
        relQueue = shuffleArray(items);
      } else {
        const res = global.LexSRS.getRelSessionItems(relMode, relItemsPool, studyMode, extraBatch);
        if (res.status === "QUOTA_REACHED") {
          showRelQuotaModal();
          return;
        }
        if (res.status === "ALL_COMPLETED") {
          showToast("🎉 Bạn đã học hết tất cả câu trong file!", "success");
          openRelReviewModal();
          return;
        }
        if (res.status === "NO_TODAY_WORDS" || res.status === "NO_LEARNED_WORDS" || !res.items.length) {
          showToast("Chưa có câu phù hợp để luyện!", "warn");
          return;
        }
        relQueue = shuffleArray(res.items);
      }
      relTotalSession = relQueue.length;
    }

    relAnswered = false;
    relWaitingForNext = false;
    relCurrent = null;

    $("rel-setup-area").classList.add("hidden");
    $("rel-completion-area").classList.add("hidden");
    $("rel-play-area").classList.remove("hidden");
    nextRelationQuestion();
  }

  function nextRelationQuestion() {
    stopRelationTimers();
    relAnswered = false;
    relWaitingForNext = false;

    if (!relQueue.length) {
      finishRelationSession();
      return;
    }

    const item = relQueue.shift();
    const poolRows = getDistractorRowsForRel();
    relCurrent = buildRelationQuestion(item, poolRows);

    persistRelActiveSession();

    const done = Math.max(0, relTotalSession - relQueue.length - 1);
    $("rel-progress-fill").style.width = `${(done / relTotalSession) * 100}%`;
    $("rel-remain-label").textContent = `${done + 1} / ${relTotalSession}`;
    $("rel-score-label").textContent = `✅ ${relCorrect} · ❌ ${relWrong}`;

    const tag = $("rel-mode-tag");
    if (relMode === "synonym") {
      tag.className = "rel-tag syn";
      tag.textContent = "🟢 Tìm từ ĐỒNG NGHĨA với:";
    } else {
      tag.className = "rel-tag ant";
      tag.textContent = "🔴 Tìm từ TRÁI NGHĨA với:";
    }

    $("rel-q-word").textContent = relCurrent.qWord;
    $("rel-result-line").textContent = "";
    $("rel-result-line").className = "feedback-line";
    $("rel-group-note").textContent = "";

    const labels = ["A", "B", "C", "D"];
    const grid = $("rel-choices-grid");
    grid.innerHTML = "";
    relCurrent.choices.forEach((opt, idx) => {
      const b = document.createElement("button");
      b.className = "mc-btn";
      b.innerHTML = `<span class="mc-key">${labels[idx] || idx + 1}</span><span>${escapeHtml(opt.text)}</span>`;
      b.onclick = () => onRelationAnswer(opt, b);
      grid.appendChild(b);
    });
  }

  function onRelationAnswer(chosen, btnEl) {
    if (!relCurrent || relAnswered || relWaitingForNext) return;
    relAnswered = true;
    relWaitingForNext = true;

    const isCorrect = chosen !== null && chosen.isCorrect;
    const allBtns = Array.from($("rel-choices-grid").querySelectorAll(".mc-btn"));
    allBtns.forEach((b, idx) => {
      b.disabled = true;
      if (relCurrent.choices[idx] && relCurrent.choices[idx].isCorrect) {
        b.classList.add("correct");
      } else if (b === btnEl && !isCorrect) {
        b.classList.add("wrong");
      }
    });

    const item = relCurrent.raw;
    global.LexSRS.recordStat(isCorrect);
    playSfx(isCorrect ? "correct" : "wrong");

    if (isCorrect) {
      relCorrect++;
      relPassedCount++;
      $("rel-result-line").textContent = `✔ Chính xác! "${relCurrent.ansWord}"  (Enter / Space để tiếp tục)`;
      $("rel-result-line").className = "feedback-line ok";
      speakEnglish(relCurrent.ansWord, null, false);

      if (relSourceType === "mistake") {
        global.LexSRS.removeRelMistake(relMode, item);
      } else if (relSourceType === "review" && relStage) {
        if (!relFailedKeys.has(item.key)) {
          global.LexSRS.promoteRelReviewItem(relMode, relStage, item);
        }
      } else if (relSourceType === "daily" && (relStudyMode === "daily" || relStudyMode === "all")) {
        global.LexSRS.markRelLearned(relMode, item);
        global.LexSRS.addRelItemsToReview(relMode, [item]);
      }
    } else {
      relWrong++;
      relFailedKeys.add(item.key);
      $("rel-result-line").textContent = `✘ Sai rồi → Đáp án: ${relCurrent.ansWord}  (Enter / Space để tiếp tục)`;
      $("rel-result-line").className = "feedback-line err";
      speakEnglish(relCurrent.ansWord, null, false);

      global.LexSRS.addRelMistake(relMode, item);
      if (relSourceType === "review" && relStage) {
        global.LexSRS.demoteRelReviewItem(relMode, relStage, item);
      }
      relQueue.push(item);
    }

    // Persist remaining queue after updating answer state
    if (relQueue.length > 0) {
      global.LexSRS.saveRelActiveSession(relMode, {
        title: relMode === "synonym" ? "Đồng nghĩa" : "Trái nghĩa",
        sourceType: relSourceType,
        studyMode: relStudyMode,
        stage: relStage,
        queue: relQueue.slice(),
        totalSession: relTotalSession,
        correct: relCorrect,
        wrong: relWrong,
        passedCount: relPassedCount,
        failedKeys: Array.from(relFailedKeys)
      });
    } else {
      global.LexSRS.clearRelActiveSession(relMode);
    }

    renderRelSrsBadges();
    $("rel-score-label").textContent = `✅ ${relCorrect} · ❌ ${relWrong}`;
    if (relMode === "synonym") {
      $("rel-group-note").textContent = `💡 Nhóm đồng nghĩa: ${relCurrent.groupWords.join(", ")}`;
    } else {
      $("rel-group-note").textContent = `💡 Trái nghĩa của "${relCurrent.raw.base}": ${relCurrent.raw.groupWords.slice(1).join(", ")}`;
    }

    const delay = getAutoNextDelay(isCorrect);
    if (delay !== null) relAutoNextId = setTimeout(nextRelationQuestion, delay);
  }

  function finishRelationSession(pausedByUser = false) {
    stopRelationTimers();
    if (pausedByUser) {
      pauseAndSaveCurrentRelationIfActive();
      $("rel-play-area").classList.add("hidden");
      $("rel-completion-area").classList.add("hidden");
      $("rel-setup-area").classList.remove("hidden");
      renderRelationsSetup();
      showToast("Đã tạm dừng và lưu tiến độ học dở!", "info");
      return;
    }

    global.LexSRS.clearRelActiveSession(relMode);
    const tot = relCorrect + relWrong;
    const acc = tot ? Math.round((relCorrect * 100) / tot) : 0;
    const modeTitle = relMode === "synonym" ? "Đồng nghĩa (Synonyms)" : "Trái nghĩa (Antonyms)";

    if (tot > 0) {
      global.LexSRS.appendSessionLog({
        type: relMode,
        title: relSourceType === "mistake" ? `Ôn câu sai · ${modeTitle}` :
               relSourceType === "review" ? `Ôn SRS ${STAGE_LABELS[relStage] || ""} · ${modeTitle}` :
               `Luyện ${modeTitle}`,
        learned_new: relSourceType === "daily" ? relPassedCount : 0,
        correct: relCorrect,
        wrong: relWrong,
        accuracy: acc,
        words: []
      });
    }

    $("rel-play-area").classList.add("hidden");
    $("rel-setup-area").classList.add("hidden");
    $("rel-comp-correct").textContent = relCorrect;
    $("rel-comp-wrong").textContent = relWrong;
    $("rel-comp-acc").textContent = `${acc}%`;

    const stats = global.LexSRS.getRelStats(relMode, relItemsPool);
    $("rel-comp-summary").textContent =
      `📅 Hôm nay: ${stats.today_learned}/${stats.daily_limit} câu mới • 📚 Tiến độ: ${stats.learned}/${stats.total} câu (${stats.percent}%).\n` +
      `⏰ Các câu học đúng đã được đưa vào chu trình SRS riêng của ${modeTitle}.`;

    const actBox = $("rel-comp-actions");
    actBox.innerHTML = "";

    if (relItemsPool.length) {
      const btnExtra = document.createElement("button");
      btnExtra.className = "btn btn-primary btn-lg";
      btnExtra.textContent = `➕ Học tiếp ${stats.daily_limit} câu mới tiếp theo`;
      btnExtra.onclick = () => startRelationSession({ sourceType: "daily", studyMode: "daily", extraBatch: true });
      actBox.appendChild(btnExtra);

      if (stats.today_learned > 0) {
        const btnToday = document.createElement("button");
        btnToday.className = "btn btn-outline";
        btnToday.textContent = `🔁 Ôn lại ${stats.today_learned} câu đã học hôm nay`;
        btnToday.onclick = () => startRelationSession({ sourceType: "daily", studyMode: "today" });
        actBox.appendChild(btnToday);
      }
    }

    const btnSave = document.createElement("button");
    btnSave.className = "btn btn-success";
    btnSave.textContent = "💾 Lưu file Log ngay (.json)";
    btnSave.onclick = handleSaveLogClick;
    actBox.appendChild(btnSave);

    const btnBack = document.createElement("button");
    btnBack.className = "btn btn-outline";
    btnBack.textContent = "↩️ Quay lại bảng điều khiển";
    btnBack.onclick = () => {
      $("rel-completion-area").classList.add("hidden");
      $("rel-setup-area").classList.remove("hidden");
      renderRelationsSetup();
    };
    actBox.appendChild(btnBack);

    $("rel-completion-area").classList.remove("hidden");
    renderRelSrsBadges();
  }

  function showRelQuotaModal() {
    const stats = global.LexSRS.getRelStats(relMode, relItemsPool);
    openModal({
      title: "🎉 Đã đạt mục tiêu hôm nay!",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.92rem;">
        Chế độ: <strong>${relMode === "synonym" ? "Đồng nghĩa" : "Trái nghĩa"}</strong><br>
        Hôm nay bạn đã hoàn thành <strong>${stats.today_learned}/${stats.daily_limit}</strong> câu mới.<br>
        Tổng tiến độ: <strong>${stats.learned}/${stats.total} câu (${stats.percent}%)</strong>.
      </p>`,
      actions: [
        {
          label: `➕ Học tiếp ${stats.daily_limit} câu mới tiếp theo`,
          cls: "btn-primary",
          onClick: () => startRelationSession({ sourceType: "daily", studyMode: "daily", extraBatch: true })
        },
        ...(stats.today_learned > 0
          ? [{
              label: `🔁 Ôn lại ${stats.today_learned} câu hôm nay`,
              cls: "btn-outline",
              onClick: () => startRelationSession({ sourceType: "daily", studyMode: "today" })
            }]
          : []),
        {
          label: `📚 Ôn toàn bộ ${stats.learned} câu đã học`,
          cls: "btn-success",
          onClick: () => startRelationSession({ sourceType: "daily", studyMode: "learned" })
        },
        { label: "Đóng", cls: "btn-outline" }
      ]
    });
  }

  function openRelReviewModal() {
    const stats = global.LexSRS.getRelStats(relMode, relItemsPool);
    const todayInfo = global.LexSRS.getRelSessionItems(relMode, relItemsPool, "today");
    openModal({
      title: "🔁 Ôn tập Đồng / Trái nghĩa đã học",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.9rem;">Chọn phạm vi câu muốn ôn lại:</p>`,
      actions: [
        ...(todayInfo.items.length > 0
          ? [{
              label: `📅 Ôn ${todayInfo.items.length} câu học gần nhất`,
              cls: "btn-primary",
              onClick: () => startRelationSession({ sourceType: "daily", studyMode: "today" })
            }]
          : []),
        {
          label: `📚 Ôn toàn bộ ${stats.learned} câu đã học`,
          cls: "btn-success",
          onClick: () => startRelationSession({ sourceType: "daily", studyMode: "learned" })
        },
        {
          label: "⚡ Luyện tất cả câu trong file",
          cls: "btn-amber",
          onClick: () => startRelationSession({ sourceType: "daily", studyMode: "all" })
        },
        { label: "Đóng", cls: "btn-outline" }
      ]
    });
  }

  function openRelLimitModal() {
    const stats = global.LexSRS.getRelStats(relMode, relItemsPool);
    const presets = [5, 10, 15, 20, 30, 50];
    openModal({
      title: "⚙️ Đặt số câu mới mỗi ngày (Đồng / Trái nghĩa)",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.86rem;">Hiện tại: <strong>${stats.daily_limit} câu/ngày</strong></p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;" id="rel-limit-presets">
          ${presets.map((n) => `<button type="button" class="btn ${n === stats.daily_limit ? "btn-primary" : "btn-outline"}" data-limit="${n}">${n} câu</button>`).join("")}
        </div>
        <div class="field-group" style="margin-top:10px;">
          <label>Hoặc nhập số tùy chỉnh:</label>
          <input type="number" id="rel-custom-limit-input" class="text-input" min="1" max="500" value="${stats.daily_limit}" />
        </div>`,
      actions: [
        {
          label: "Lưu thay đổi",
          cls: "btn-primary",
          onClick: () => {
            const val = parseInt($("rel-custom-limit-input").value, 10) || 15;
            global.LexSRS.setRelDailyLimit(relMode, val);
            renderRelationsSetup();
            showToast(`Đã đặt mục tiêu ${Math.max(1, val)} câu/ngày`, "success");
          }
        },
        { label: "Hủy", cls: "btn-outline" }
      ]
    });
    setTimeout(() => {
      document.querySelectorAll("#rel-limit-presets button").forEach((b) => {
        b.onclick = () => { $("rel-custom-limit-input").value = b.dataset.limit; };
      });
    }, 10);
  }

  function onClickRelReviewStage(stage) {
    const summary = global.LexSRS.getRelReviewSummary(relMode)[stage];
    if (!summary || summary.count === 0) {
      showToast(`Chặng ${STAGE_LABELS[stage]} chưa có câu nào!`, "info");
      return;
    }
    if (summary.due_count > 0) {
      startRelationSession({ sourceType: "review", stage, reviewAll: false });
      return;
    }
    const remain = summary.due_time ? `còn ${formatCountdown(summary.due_time)}` : "chưa đến hạn";
    openModal({
      title: "⏰ Ôn tập sớm",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.92rem;">
        Các câu trong mốc <strong>${STAGE_LABELS[stage]}</strong> (${remain} mới đến hạn).<br><br>
        Bạn có muốn ôn sớm toàn bộ <strong>${summary.count} câu</strong> này không?
      </p>`,
      actions: [
        {
          label: `Ôn sớm ${summary.count} câu`,
          cls: "btn-primary",
          onClick: () => startRelationSession({ sourceType: "review", stage, reviewAll: true })
        },
        { label: "Để sau", cls: "btn-outline" }
      ]
    });
  }

  // ── Inline Quiz Editor Drawer (Inside Quiz Tab) ──────────
  function toggleQuizEditor(open) {
    const show = open === undefined ? $("quiz-editor-drawer").classList.contains("hidden") : open;
    $("quiz-editor-drawer").classList.toggle("hidden", !show);
    $("quiz-setup-area").classList.toggle("hidden", show);
    if (show) {
      renderQuizEditorTable();
      setTimeout(() => $("qa-question").focus(), 20);
    } else {
      renderQuizDeckList();
      rebuildCombinedQuizPool();
    }
  }

  function renderQuizEditorTable() {
    const state = global.LexStorage.getState();
    if (!state.quiz_decks) state.quiz_decks = {};
    const names = Object.keys(state.quiz_decks);
    const sel = $("qa-deck-select");
    sel.innerHTML = "";

    if (!names.length) {
      sel.innerHTML = `<option value="">— Chưa có file đề —</option>`;
      $("qa-count-label").textContent = "0 câu hỏi";
      $("qa-preview-body").innerHTML = "";
      return;
    }

    if (!quizEditorDeckName || !state.quiz_decks[quizEditorDeckName]) {
      quizEditorDeckName = names[0];
    }

    names.forEach((n) => {
      const opt = document.createElement("option");
      opt.value = n;
      opt.textContent = `${n} (${(state.quiz_decks[n].items || []).length} câu)`;
      if (n === quizEditorDeckName) opt.selected = true;
      sel.appendChild(opt);
    });

    const items = state.quiz_decks[quizEditorDeckName].items || [];
    $("qa-count-label").textContent = `${items.length} câu hỏi`;
    const tbody = $("qa-preview-body");
    tbody.innerHTML = items
      .map((q, idx) => ({ q, idx }))
      .reverse()
      .map(
        ({ q, idx }) => `
        <tr>
          <td>${escapeHtml(q.question)}</td>
          <td><strong>${escapeHtml(q.answer)}</strong></td>
          <td>${escapeHtml(q.A)}</td>
          <td>${escapeHtml(q.B)}</td>
          <td>${escapeHtml(q.C)}</td>
          <td>${escapeHtml(q.D)}</td>
          <td><button type="button" class="quiz-deck-del qa-del-row" data-idx="${idx}" title="Xóa câu này">✕</button></td>
        </tr>`
      )
      .join("");

    tbody.querySelectorAll(".qa-del-row").forEach((btn) => {
      btn.onclick = () => {
        items.splice(Number(btn.dataset.idx), 1);
        global.LexStorage.saveState(true);
        renderQuizEditorTable();
        renderQuizDeckList();
        rebuildCombinedQuizPool();
      };
    });
  }

  // ── Inline Relation Editor Drawer (Create file / Add row) ──
  function toggleRelEditor(open) {
    const show = open === undefined ? $("rel-editor-drawer").classList.contains("hidden") : open;
    $("rel-editor-drawer").classList.toggle("hidden", !show);
    $("rel-setup-area").classList.toggle("hidden", show);
    if (show) {
      renderRelEditor();
      setTimeout(() => {
        if (relMode === "synonym") $("re-syn-words").focus();
        else $("re-ant-base").focus();
      }, 20);
    } else {
      renderRelationsSetup();
    }
  }

  function renderRelEditor() {
    const isSyn = relMode === "synonym";
    $("re-editor-title").textContent = isSyn
      ? "✏️ Tạo file & Thêm nhóm Đồng nghĩa"
      : "✏️ Tạo file & Thêm từ Trái nghĩa";
    $("re-syn-form").classList.toggle("hidden", !isSyn);
    $("re-ant-form").classList.toggle("hidden", isSyn);

    const state = global.LexStorage.getState();
    const storeKey = getRelDeckStoreKey();
    if (!state[storeKey]) state[storeKey] = {};
    const store = state[storeKey];
    const names = Object.keys(store);
    const sel = $("re-deck-select");
    sel.innerHTML = "";

    $("re-table-head").innerHTML = isSyn
      ? `<th>Nhóm các từ đồng nghĩa trên dòng</th><th style="width:90px;">Số từ</th><th style="width:44px;"></th>`
      : `<th>Từ gốc (Cột 1)</th><th>Các từ trái nghĩa (Cột 2+)</th><th style="width:44px;"></th>`;

    if (!names.length) {
      sel.innerHTML = `<option value="">— Chưa có file —</option>`;
      $("re-count-label").textContent = "0 dòng";
      $("re-preview-body").innerHTML = "";
      return;
    }

    if (!relEditorDeckName || !store[relEditorDeckName]) {
      relEditorDeckName = names[0];
    }

    names.forEach((n) => {
      const opt = document.createElement("option");
      opt.value = n;
      opt.textContent = `${n} (${(store[n].items || []).length} dòng)`;
      if (n === relEditorDeckName) opt.selected = true;
      sel.appendChild(opt);
    });

    const rows = store[relEditorDeckName].items || [];
    $("re-count-label").textContent = `${rows.length} dòng`;
    const tbody = $("re-preview-body");
    tbody.innerHTML = rows
      .map((r, idx) => ({ r, idx }))
      .reverse()
      .map(({ r, idx }) => {
        if (isSyn) {
          return `
            <tr>
              <td>${escapeHtml((r.words || []).join(", "))}</td>
              <td>${(r.words || []).length} từ</td>
              <td><button type="button" class="quiz-deck-del re-del-row" data-idx="${idx}" title="Xóa dòng này">✕</button></td>
            </tr>`;
        }
        return `
          <tr>
            <td><strong>${escapeHtml(r.base)}</strong></td>
            <td>${escapeHtml((r.antonyms || []).join(", "))}</td>
            <td><button type="button" class="quiz-deck-del re-del-row" data-idx="${idx}" title="Xóa dòng này">✕</button></td>
          </tr>`;
      })
      .join("");

    tbody.querySelectorAll(".re-del-row").forEach((btn) => {
      btn.onclick = () => {
        rows.splice(Number(btn.dataset.idx), 1);
        global.LexStorage.saveState(true);
        renderRelEditor();
        renderRelationsSetup();
      };
    });
  }

  function handleSaveRelRow() {
    const isSyn = relMode === "synonym";
    const state = global.LexStorage.getState();
    const storeKey = getRelDeckStoreKey();
    if (!state[storeKey]) state[storeKey] = {};
    const store = state[storeKey];

    let newItem = null;
    if (isSyn) {
      const raw = $("re-syn-words").value;
      const parts = [];
      const seen = new Set();
      raw.split(",").forEach((s) => {
        const w = s.trim();
        if (w && !seen.has(w.toLowerCase())) {
          seen.add(w.toLowerCase());
          parts.push(w);
        }
      });
      if (parts.length < 2) {
        showToast("Cần nhập ít nhất 2 từ đồng nghĩa cách nhau bởi dấu phẩy!", "warn");
        return;
      }
      newItem = { words: parts };
    } else {
      const base = $("re-ant-base").value.trim();
      const othersRaw = $("re-ant-others").value;
      const ants = [];
      const seen = new Set(base ? [base.toLowerCase()] : []);
      othersRaw.split(",").forEach((s) => {
        const w = s.trim();
        if (w && !seen.has(w.toLowerCase())) {
          seen.add(w.toLowerCase());
          ants.push(w);
        }
      });
      if (!base || !ants.length) {
        showToast("Vui lòng nhập Từ gốc (Cột 1) và ít nhất 1 từ trái nghĩa!", "warn");
        return;
      }
      newItem = { base, antonyms: ants };
    }

    if (!relEditorDeckName || !store[relEditorDeckName]) {
      const defName = isSyn ? "my_synonyms.csv" : "my_antonyms.csv";
      relEditorDeckName = defName;
      store[defName] = { name: defName, items: [], selected: true };
    }

    store[relEditorDeckName].items.push(newItem);
    store[relEditorDeckName].selected = true;
    global.LexStorage.saveState(true);

    if (isSyn) {
      $("re-syn-words").value = "";
      $("re-syn-words").focus();
    } else {
      $("re-ant-base").value = "";
      $("re-ant-others").value = "";
      $("re-ant-base").focus();
    }
    renderRelEditor();
    renderRelationsSetup();
    showToast(`Đã thêm vào "${relEditorDeckName}"!`, "success");
  }

  // ── Stats & Study Log Tab ─────────────────────────────────
  function renderStatsTab() {
    const state = global.LexStorage.getState();
    const tot = getTotalStats();
    const totalAns = tot.correct + tot.wrong;
    const acc = totalAns ? Math.round((tot.correct * 100) / totalAns) : 0;
    const activeId = state.active_deck_id;
    const dStats = activeId ? getDeckStats(activeId) : { learned: 0, total: 0 };
    const summary = getReviewSummary();
    const srsTotal = REVIEW_STAGES.reduce((sum, s) => sum + (summary[s].count || 0), 0);

    $("stat-learned-total").textContent = `${dStats.learned}`;
    $("stat-srs-total").textContent = `${srsTotal}`;
    $("stat-correct-total").textContent = `${tot.correct}`;
    $("stat-acc-total").textContent = `${acc}%`;

    // 7-day chart
    const weekly = getWeeklyStats();
    const maxVal = Math.max(10, ...weekly.map((d) => Math.max(d.correct, d.wrong)));
    const chart = $("weekly-chart");
    chart.innerHTML = weekly
      .map((d) => {
        const ch = Math.round((d.correct / maxVal) * 115);
        const wh = Math.round((d.wrong / maxVal) * 115);
        return `
          <div class="chart-col" title="${d.date}: ${d.correct} đúng, ${d.wrong} sai">
            <div class="chart-nums">${d.correct}/${d.wrong}</div>
            <div class="chart-bars">
              <div class="bar correct" style="height:${Math.max(2, ch)}px"></div>
              <div class="bar wrong" style="height:${Math.max(2, wh)}px"></div>
            </div>
            <div class="chart-label">${d.label}</div>
          </div>`;
      })
      .join("");

    // Study logs table
    const logs = state.session_logs || [];
    const tbody = $("logs-table-body");
    if (!logs.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">Chưa có lịch sử phiên học nào.</td></tr>`;
      return;
    }
    tbody.innerHTML = logs
      .slice(0, 100)
      .map((l) => {
        const dt = (l.timestamp || "").replace("T", " ").slice(0, 16);
        const wordPreview = (l.words || []).slice(0, 5).join(", ") + ((l.words || []).length > 5 ? ` (+${l.words.length - 5})` : "");
        return `
          <tr>
            <td style="white-space:nowrap;color:var(--text-muted);">${escapeHtml(dt)}</td>
            <td><strong>${escapeHtml(l.title || l.type)}</strong></td>
            <td>${l.learned_new ? `+${l.learned_new} từ mới` : "Ôn tập"}</td>
            <td>✅ ${l.correct || 0} · ❌ ${l.wrong || 0} (${l.accuracy || 0}%)</td>
            <td style="color:var(--text-muted);">${escapeHtml(wordPreview || "—")}</td>
          </tr>`;
      })
      .join("");
  }

  // ── Utilities ─────────────────────────────────────────────
  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function closeAllPopovers() {
    document.querySelectorAll(".popover-menu").forEach((m) => m.classList.add("hidden"));
    document.querySelectorAll(".popover-wrap > button[aria-expanded]").forEach((b) => {
      b.setAttribute("aria-expanded", "false");
    });
  }

  function setupPopover(btnId, menuId) {
    const btn = $(btnId);
    const menu = $(menuId);
    if (!btn || !menu) return;
    btn.onclick = (e) => {
      e.stopPropagation();
      const willOpen = menu.classList.contains("hidden");
      closeAllPopovers();
      if (willOpen) {
        menu.classList.remove("hidden");
        btn.setAttribute("aria-expanded", "true");
      }
    };
    menu.addEventListener("click", (e) => {
      if (e.target.closest(".menu-item")) {
        closeAllPopovers();
      }
    });
  }

  // ── Event Wiring & Bootstrap ──────────────────────────────
  function wireEvents() {
    setupPopover("btn-log-menu", "log-menu-popover");
    setupPopover("btn-deck-more", "deck-more-popover");
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".popover-wrap")) closeAllPopovers();
    });

    // First-time onboarding strip
    const guideStrip = $("onboarding-strip");
    const btnDismissGuide = $("btn-dismiss-guide");
    if (guideStrip) {
      let dismissed = false;
      try { dismissed = global.localStorage.getItem("lexflow_guide_dismissed") === "1"; } catch (_) {}
      if (!dismissed) guideStrip.classList.remove("hidden");
      if (btnDismissGuide) {
        btnDismissGuide.onclick = () => {
          guideStrip.classList.add("hidden");
          try { global.localStorage.setItem("lexflow_guide_dismissed", "1"); } catch (_) {}
        };
      }
    }

    // Tabs
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.onclick = () => switchTab(btn.dataset.tab);
    });

    // Modal close
    $("modal-close").onclick = closeModal;
    $("modal-backdrop").onclick = (e) => {
      if (e.target === $("modal-backdrop")) closeModal();
    };

    // Method B Save / Restore Log + Auto-Log + Personalize + Donate buttons
    $("btn-save-log").onclick = handleSaveLogClick;
    $("btn-load-log").onclick = () => $("input-log-file").click();
    if ($("btn-auto-log")) $("btn-auto-log").onclick = openAutoLogManagerModal;
    if ($("btn-autolog-grant")) {
      $("btn-autolog-grant").onclick = async () => {
        const res = await global.LexStorage.syncAutoLogOnStartup({ requestPermission: true });
        await handleAutoLogSyncResult(res, { quietIfInSync: false });
      };
    }
    if ($("btn-autolog-relink")) $("btn-autolog-relink").onclick = pickAutoLogFile;
    if ($("btn-autolog-unlink")) {
      $("btn-autolog-unlink").onclick = async () => {
        await global.LexStorage.unbindAutoLogHandle();
        await refreshAutoLogUI();
        showToast("Đã gỡ liên kết file Log tự động.", "info");
      };
    }
    if ($("btn-dict-open")) $("btn-dict-open").onclick = () => openDictionaryModal(getCurrentStudyWord());
    $("btn-personalize").onclick = openPersonalizeModal;
    $("btn-donate-footer").onclick = openDonateModal;
    $("input-log-file").onchange = (e) => {
      if (e.target.files[0]) handleImportLogFile(e.target.files[0]);
      e.target.value = "";
    };

    // SRS stage cards
    REVIEW_STAGES.forEach((stage) => {
      $(`srs-card-${stage}`).onclick = () => onClickReviewStage(stage);
    });
    $("srs-card-mistake").onclick = () => {
      if (!getMistakes().length) {
        showToast("Chưa có từ nào sai! Cố lên 💪", "info");
        return;
      }
      startTrainer({ sourceType: "mistake" });
    };

    // Deck bar controls
    $("deck-select").onchange = (e) => {
      const id = e.target.value;
      if (id) openVocabDeckWithVerify(id, "daily", false);
    };
    $("btn-open-vocab-file").onclick = () => pickEntriesWithFallback({
      multiple: false,
      pickerTypes: PICKER_TYPES_VOCAB,
      fallbackInputId: "input-vocab-file",
      onEntries: async (entries) => {
        if (entries[0]) await handleLoadVocabFile(entries[0]);
      }
    });
    $("input-vocab-file").onchange = (e) => {
      if (e.target.files[0]) handleLoadVocabFile(e.target.files[0]);
      e.target.value = "";
    };
    if ($("input-relink-file")) {
      $("input-relink-file").onchange = async (e) => {
        const file = e.target.files[0];
        const cb = pendingRelinkCallback;
        pendingRelinkCallback = null;
        e.target.value = "";
        if (file && typeof cb === "function") {
          await cb(file);
        }
      };
    }
    if ($("btn-deck-relink")) {
      $("btn-deck-relink").onclick = () => {
        const id = global.LexStorage.getState().active_deck_id;
        if (id) relinkDeckFromPicker("vocab", id, () => startTrainer({ sourceType: "deck", deckId: id, studyMode: "daily" }));
      };
    }
    if ($("btn-deck-delete")) {
      $("btn-deck-delete").onclick = () => {
        const id = global.LexStorage.getState().active_deck_id;
        if (!id) return;
        const displayName = getDeckDisplayName("vocab", id);
        openModal({
          title: "🗑️ Xác nhận xóa bộ từ",
          bodyHtml: `<p style="color:var(--text-muted);">Bạn có chắc muốn xóa bộ từ <strong>${escapeHtml(displayName)}</strong> và tiến độ của bộ này khỏi danh sách?</p>`,
          actions: [
            {
              label: "🗑️ Xóa bộ từ",
              cls: "btn-danger",
              onClick: async () => {
                await deleteDeckByKind("vocab", id);
                showToast(`Đã xóa bộ từ "${displayName}"!`, "info");
              }
            },
            { label: "Hủy", cls: "btn-outline" }
          ]
        });
      };
    }
    if ($("btn-vocab-source-check")) {
      $("btn-vocab-source-check").onclick = () => {
        const id = global.LexStorage.getState().active_deck_id;
        if (id) openVocabDeckWithVerify(id, "daily", false);
      };
    }
    if ($("btn-vocab-source-relink")) {
      $("btn-vocab-source-relink").onclick = () => {
        const id = global.LexStorage.getState().active_deck_id;
        if (id) relinkDeckFromPicker("vocab", id, () => startTrainer({ sourceType: "deck", deckId: id, studyMode: "daily" }));
      };
    }
    if ($("btn-vocab-source-delete")) {
      $("btn-vocab-source-delete").onclick = async () => {
        const id = global.LexStorage.getState().active_deck_id;
        if (!id) return;
        const displayName = getDeckDisplayName("vocab", id);
        await deleteDeckByKind("vocab", id);
        showToast(`Đã xóa "${displayName}"!`, "info");
      };
    }
    $("btn-deck-limit").onclick = openDailyLimitModal;
    $("btn-deck-review").onclick = openDeckReviewModal;
    $("btn-deck-extra").onclick = () => {
      const id = global.LexStorage.getState().active_deck_id;
      if (!id) {
        $("btn-open-vocab-file").click();
        return;
      }
      openVocabDeckWithVerify(id, "daily", true);
    };
    $("btn-deck-reset").onclick = () => {
      const id = global.LexStorage.getState().active_deck_id;
      if (!id) return;
      openModal({
        title: "⚠️ Xác nhận đặt lại tiến độ",
        bodyHtml: `<p style="color:var(--text-muted);">Đặt lại toàn bộ tiến độ bộ từ <strong>${escapeHtml(id)}</strong> về 0%?</p>`,
        actions: [
          {
            label: "Đặt lại",
            cls: "btn-danger",
            onClick: () => {
              resetDeckProgress(id);
              startTrainer({ sourceType: "deck", deckId: id, studyMode: "daily" });
              showToast("Đã đặt lại tiến độ bộ từ!", "info");
            }
          },
          { label: "Hủy", cls: "btn-outline" }
        ]
      });
    };

    // Flashcard & Typing events
    $("flashcard-el").onclick = onFlashcardAction;
    $("btn-fc-action").onclick = onFlashcardAction;
    if ($("btn-fc-skip")) $("btn-fc-skip").onclick = onSkipFlashcard;
    $("btn-speak-front").onclick = (e) => speakEnglish(trainer?.current?.en, e);
    $("btn-speak-back").onclick = (e) => speakEnglish(trainer?.current?.example || trainer?.current?.en, e);
    $("btn-speak-mc").onclick = (e) => speakEnglish(trainer?.current?.en, e);
    if ($("btn-dict-front")) $("btn-dict-front").onclick = (e) => openDictionaryModal(trainer?.current?.en, e);
    if ($("btn-dict-back")) $("btn-dict-back").onclick = (e) => openDictionaryModal(trainer?.current?.en, e);
    if ($("btn-dict-mc")) $("btn-dict-mc").onclick = (e) => openDictionaryModal(trainer?.current?.en, e);
    $("typing-form").onsubmit = (e) => {
      e.preventDefault();
      onTypingSubmit();
    };

    // Inline Vocab Editor Drawer
    $("btn-toggle-vocab-editor").onclick = () => toggleVocabEditor();
    $("btn-close-vocab-editor").onclick = () => toggleVocabEditor(false);
    $("vocab-deck-select").onchange = (e) => {
      vocabEditorDeckId = e.target.value;
      renderVocabEditorTab();
    };
    $("vocab-search-input").oninput = renderVocabEditorTab;
    $("btn-ve-new-deck").onclick = () => {
      promptNewFileModal({
        title: "📄 Tạo file từ vựng mới",
        placeholder: "ví dụ: ielts_topic_1.csv",
        defaultName: "my_vocabulary.csv",
        onConfirm: (clean) => {
          const state = global.LexStorage.getState();
          if (!state.decks[clean]) {
            state.decks[clean] = { id: clean, name: clean, words: [], userCreatedEmpty: true };
            state.active_deck_id = clean;
            global.LexStorage.saveState(true);
          }
          vocabEditorDeckId = clean;
          renderVocabEditorTab();
          renderDeckBar();
          showToast(`Đã tạo/chọn file "${clean}"!`, "success");
          setTimeout(() => $("ve-word").focus(), 20);
        }
      });
    };
    $("btn-ve-save").onclick = handleSaveNewVocabRow;
    $("btn-ve-export").onclick = () => {
      const state = global.LexStorage.getState();
      const deck = state.decks[vocabEditorDeckId];
      if (!deck) return;
      global.LexStorage.downloadCsvFile(
        deck.name,
        ["word", "type", "meaning", "example", "translate_example"],
        deck.words
      );
      showToast(`Đã tải xuống ${deck.name}`, "success");
    };
    ["ve-word", "ve-type", "ve-meaning", "ve-example", "ve-ex-vi"].forEach((id, idx, arr) => {
      $(id).addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (idx < arr.length - 1) $(arr[idx + 1]).focus();
          else handleSaveNewVocabRow();
        }
      });
    });

    // Quiz Tab + Inline Quiz Editor Drawer
    $("btn-quiz-load").onclick = () => pickEntriesWithFallback({
      multiple: true,
      pickerTypes: PICKER_TYPES_TABLE,
      fallbackInputId: "input-quiz-file",
      onEntries: async (entries) => {
        await handleQuizFileLoad(entries);
      }
    });
    $("input-quiz-file").onchange = (e) => {
      if (e.target.files && e.target.files.length) handleQuizFileLoad(e.target.files);
      e.target.value = "";
    };
    $("btn-toggle-quiz-editor").onclick = () => toggleQuizEditor();
    $("btn-qa-use").onclick = () => toggleQuizEditor(false);
    $("qa-deck-select").onchange = (e) => {
      quizEditorDeckName = e.target.value;
      renderQuizEditorTable();
    };
    $("btn-qa-new-deck").onclick = () => {
      promptNewFileModal({
        title: "📄 Tạo file đề trắc nghiệm mới",
        placeholder: "ví dụ: de_on_tap_1.csv",
        defaultName: "my_quiz.csv",
        onConfirm: (clean) => {
          const state = global.LexStorage.getState();
          if (!state.quiz_decks) state.quiz_decks = {};
          if (!state.quiz_decks[clean]) {
            state.quiz_decks[clean] = { name: clean, items: [], selected: true, userCreatedEmpty: true };
            global.LexStorage.saveState(true);
          }
          quizEditorDeckName = clean;
          renderQuizEditorTable();
          renderQuizDeckList();
          rebuildCombinedQuizPool();
          showToast(`Đã tạo/chọn file "${clean}"!`, "success");
          setTimeout(() => $("qa-question").focus(), 20);
        }
      });
    };
    $("btn-qa-save").onclick = () => {
      const q = $("qa-question").value.trim();
      const ans = $("qa-answer").value.trim().toUpperCase();
      const A = $("qa-a").value.trim();
      const B = $("qa-b").value.trim();
      const C = $("qa-c").value.trim();
      const D = $("qa-d").value.trim();
      if (!q || !["A", "B", "C", "D"].includes(ans) || !A || !B || !C || !D) {
        showToast("Vui lòng nhập đầy đủ Câu hỏi, Đáp án (A/B/C/D) và 4 lựa chọn!", "warn");
        return;
      }
      const state = global.LexStorage.getState();
      if (!state.quiz_decks) state.quiz_decks = {};
      if (!quizEditorDeckName || !state.quiz_decks[quizEditorDeckName]) {
        quizEditorDeckName = "my_quiz.csv";
        state.quiz_decks[quizEditorDeckName] = { name: quizEditorDeckName, items: [], selected: true };
      }
      state.quiz_decks[quizEditorDeckName].items.push({ question: q, answer: ans, A, B, C, D });
      state.quiz_decks[quizEditorDeckName].selected = true;
      global.LexStorage.saveState(true);

      ["qa-question", "qa-a", "qa-b", "qa-c", "qa-d"].forEach((id) => ($(id).value = ""));
      $("qa-question").focus();
      renderQuizEditorTable();
      renderQuizDeckList();
      rebuildCombinedQuizPool();
      showToast(`Đã thêm câu hỏi vào "${quizEditorDeckName}"!`, "success");
    };
    $("btn-qa-export").onclick = () => {
      const state = global.LexStorage.getState();
      const deck = state.quiz_decks && state.quiz_decks[quizEditorDeckName];
      if (!deck || !deck.items || !deck.items.length) {
        showToast("File đang chọn chưa có câu hỏi nào để xuất!", "warn");
        return;
      }
      global.LexStorage.downloadCsvFile(deck.name, ["question", "answer", "A", "B", "C", "D"], deck.items);
      showToast(`Đã xuất ${deck.name}!`, "success");
    };
    $("btn-quiz-mistakes").onclick = () => {
      const mistakes = global.LexStorage.getState().quiz_mistakes || [];
      if (!mistakes.length) return;
      quizQuestions = mistakes.slice();
      quizInMistakeMode = true;
      $("quiz-file-label").textContent = `⚠️ Quiz Mistakes (${mistakes.length} câu)`;
      $("quiz-num-slider").max = String(Math.max(1, mistakes.length));
      $("quiz-num-slider").value = String(Math.min(10, mistakes.length));
      $("quiz-num-val").textContent = $("quiz-num-slider").value;
      $("btn-quiz-start").disabled = false;
      startQuizSession();
    };
    $("quiz-num-slider").oninput = (e) => {
      $("quiz-num-val").textContent = e.target.value;
    };
    $("btn-quiz-start").onclick = startQuizWithVerify;
    $("btn-quiz-stop").onclick = finishQuizSession;

    // Synonyms & Antonyms Tab
    REVIEW_STAGES.forEach((stage) => {
      $(`rel-srs-card-${stage}`).onclick = () => onClickRelReviewStage(stage);
    });
    $("rel-srs-card-mistake").onclick = () => {
      if (!global.LexSRS.getRelMistakes(relMode).length) {
        showToast("Chưa có câu sai nào trong chế độ này!", "info");
        return;
      }
      startRelationSession({ sourceType: "mistake" });
    };
    $("btn-rel-mode-syn").onclick = () => setRelationMode("synonym");
    $("btn-rel-mode-ant").onclick = () => setRelationMode("antonym");
    $("btn-rel-load").onclick = () => pickEntriesWithFallback({
      multiple: true,
      pickerTypes: PICKER_TYPES_TABLE,
      fallbackInputId: "input-rel-file",
      onEntries: async (entries) => {
        await handleRelationFilesLoad(entries);
      }
    });
    $("input-rel-file").onchange = (e) => {
      if (e.target.files && e.target.files.length) handleRelationFilesLoad(e.target.files);
      e.target.value = "";
    };
    $("btn-rel-sample").onclick = downloadSampleRelationCsv;
    $("btn-rel-limit").onclick = openRelLimitModal;
    $("btn-rel-review").onclick = openRelReviewModal;
    $("btn-rel-extra").onclick = () =>
      startRelWithVerify({ sourceType: "daily", studyMode: "daily", extraBatch: true });
    $("btn-rel-reset").onclick = () => {
      const label = relMode === "synonym" ? "Đồng nghĩa" : "Trái nghĩa";
      openModal({
        title: `⚠️ Đặt lại tiến độ ${label}`,
        bodyHtml: `<p style="color:var(--text-muted);">Bạn có chắc muốn đặt lại toàn bộ tiến độ đã học của chế độ <strong>${label}</strong> về 0%?</p>`,
        actions: [
          {
            label: "Đặt lại",
            cls: "btn-danger",
            onClick: () => {
              global.LexSRS.resetRelProgress(relMode);
              renderRelationsSetup();
              showToast(`Đã đặt lại tiến độ ${label}!`, "info");
            }
          },
          { label: "Hủy", cls: "btn-outline" }
        ]
      });
    };
    $("btn-rel-resume").onclick = resumeRelWithVerify;
    $("btn-rel-discard").onclick = () => {
      global.LexSRS.clearRelActiveSession(relMode);
      renderRelationsSetup();
      showToast("Đã bỏ phiên học dở.", "info");
    };
    $("btn-rel-start").onclick = () =>
      startRelWithVerify({ sourceType: "daily", studyMode: "daily", extraBatch: false });
    $("btn-rel-cram").onclick = () =>
      startRelWithVerify({ sourceType: "daily", studyMode: "all" });
    $("btn-rel-stop").onclick = () => finishRelationSession(true);
    $("btn-rel-speak").onclick = (e) => speakEnglish(relCurrent?.qWord, e);
    if ($("btn-rel-dict")) $("btn-rel-dict").onclick = (e) => openDictionaryModal(relCurrent?.qWord, e);

    // Inline Relation Editor Drawer
    $("btn-toggle-rel-editor").onclick = () => toggleRelEditor();
    $("btn-close-rel-editor").onclick = () => toggleRelEditor(false);
    $("re-deck-select").onchange = (e) => {
      relEditorDeckName = e.target.value;
      renderRelEditor();
    };
    $("btn-re-new-deck").onclick = () => {
      const isSyn = relMode === "synonym";
      promptNewFileModal({
        title: isSyn ? "📄 Tạo file Đồng nghĩa mới" : "📄 Tạo file Trái nghĩa mới",
        placeholder: isSyn ? "ví dụ: ielts_synonyms.csv" : "ví dụ: ielts_antonyms.csv",
        defaultName: isSyn ? "my_synonyms.csv" : "my_antonyms.csv",
        onConfirm: (clean) => {
          const state = global.LexStorage.getState();
          const storeKey = getRelDeckStoreKey();
          if (!state[storeKey]) state[storeKey] = {};
          if (!state[storeKey][clean]) {
            state[storeKey][clean] = { name: clean, items: [], selected: true, userCreatedEmpty: true };
            global.LexStorage.saveState(true);
          }
          relEditorDeckName = clean;
          renderRelEditor();
          renderRelationsSetup();
          showToast(`Đã tạo/chọn file "${clean}"!`, "success");
        }
      });
    };
    $("btn-re-save").onclick = handleSaveRelRow;
    $("re-syn-words").onkeydown = (e) => {
      if (e.key === "Enter") { e.preventDefault(); handleSaveRelRow(); }
    };
    $("re-ant-base").onkeydown = (e) => {
      if (e.key === "Enter") { e.preventDefault(); $("re-ant-others").focus(); }
    };
    $("re-ant-others").onkeydown = (e) => {
      if (e.key === "Enter") { e.preventDefault(); handleSaveRelRow(); }
    };
    $("btn-re-export").onclick = () => {
      const state = global.LexStorage.getState();
      const store = state[getRelDeckStoreKey()] || {};
      const deck = store[relEditorDeckName];
      if (!deck || !deck.items || !deck.items.length) {
        showToast("File đang chọn chưa có dòng nào để xuất!", "warn");
        return;
      }
      if (relMode === "synonym") {
        const maxCols = Math.max(2, ...deck.items.map((r) => (r.words || []).length));
        const headers = Array.from({ length: maxCols }, (_, i) => `word_${i + 1}`);
        const rows = deck.items.map((r) => {
          const obj = {};
          headers.forEach((h, i) => { obj[h] = (r.words || [])[i] || ""; });
          return obj;
        });
        global.LexStorage.downloadCsvFile(deck.name, headers, rows);
      } else {
        const maxAnts = Math.max(1, ...deck.items.map((r) => (r.antonyms || []).length));
        const headers = ["word"].concat(Array.from({ length: maxAnts }, (_, i) => `antonym_${i + 1}`));
        const rows = deck.items.map((r) => {
          const obj = { word: r.base || "" };
          for (let i = 0; i < maxAnts; i++) obj[`antonym_${i + 1}`] = (r.antonyms || [])[i] || "";
          return obj;
        });
        global.LexStorage.downloadCsvFile(deck.name, headers, rows);
      }
      showToast(`Đã xuất ${deck.name}!`, "success");
    };

    // Stats Tab extra controls
    $("btn-stats-save-log").onclick = handleSaveLogClick;
    $("btn-stats-export-srs").onclick = () => {
      const state = global.LexStorage.getState();
      const allSrs = [];
      REVIEW_STAGES.forEach((s) => {
        (state.reviews[s] || []).forEach((w) => {
          allSrs.push(Object.assign({}, w, { stage: s }));
        });
      });
      global.LexStorage.downloadCsvFile(
        "lexflow_srs_words.csv",
        ["word", "type", "meaning", "example", "translate_example", "stage"],
        allSrs
      );
      showToast("Đã xuất danh sách từ đang ôn SRS!", "success");
    };

    // Global Keyboard Shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAllPopovers();
      if (isModalOpen()) {
        if (e.key === "Escape") closeModal();
        return;
      }

      const tag = (document.activeElement && document.activeElement.tagName || "").toLowerCase();
      const isInput = tag === "input" || tag === "textarea" || tag === "select";

      if (!isInput && (e.key === "t" || e.key === "T")) {
        e.preventDefault();
        openDictionaryModal(getCurrentStudyWord());
        return;
      }

      // Shortcuts for Synonyms / Antonyms mode
      if (activeTab === "relations" && !$("rel-play-area").classList.contains("hidden")) {
        if ((e.key === " " || e.code === "Space" || e.key === "Enter") && relWaitingForNext) {
          e.preventDefault();
          stopRelationTimers();
          nextRelationQuestion();
          return;
        }
        if (!isInput && !relAnswered && !relWaitingForNext) {
          const mapKeys = { "1": 0, "2": 1, "3": 2, "4": 3, "a": 0, "b": 1, "c": 2, "d": 3 };
          const idx = mapKeys[String(e.key).toLowerCase()];
          if (idx !== undefined) {
            const btns = $("rel-choices-grid").querySelectorAll(".mc-btn");
            if (btns[idx]) {
              e.preventDefault();
              btns[idx].click();
              return;
            }
          }
          if (e.key === "r" || e.key === "R") {
            if (relCurrent) speakEnglish(relCurrent.qWord);
            return;
          }
        }
        return;
      }

      if (activeTab !== "learn" || sessionCompleted || !trainer) return;

      if (e.key === " " || e.code === "Space") {
        if (isInput && !waitingForNext) return;
        if (trainer.currentStyle === "flashcard") {
          e.preventDefault();
          onFlashcardAction();
        } else if (waitingForNext) {
          e.preventDefault();
          cancelAutoNext();
          nextQuestion();
        }
      } else if (e.key === "Enter") {
        if (isInput && !waitingForNext) return;
        if (trainer.currentStyle === "flashcard") {
          e.preventDefault();
          onFlashcardAction();
        } else if (waitingForNext) {
          e.preventDefault();
          cancelAutoNext();
          nextQuestion();
        }
      } else if (["1", "2", "3", "4"].includes(e.key) && !isInput) {
        if (trainer.currentStyle === "multiple_choice" && !waitingForNext && !mcAnswered) {
          const idx = Number(e.key) - 1;
          const btns = $("mc-grid").querySelectorAll(".mc-btn");
          if (btns[idx]) {
            e.preventDefault();
            btns[idx].click();
          }
        }
      } else if ((e.key === "r" || e.key === "R") && !isInput) {
        if (trainer.current) speakEnglish(trainer.current.en);
      }
    });

    // Global Drag & Drop (.json log or .csv/.xlsx/.apkg deck)
    let dragCounter = 0;
    document.addEventListener("dragenter", (e) => {
      e.preventDefault();
      dragCounter++;
      $("drop-overlay").classList.remove("hidden");
    });
    document.addEventListener("dragleave", (e) => {
      e.preventDefault();
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        $("drop-overlay").classList.add("hidden");
      }
    });
    document.addEventListener("dragover", (e) => e.preventDefault());
    document.addEventListener("drop", (e) => {
      e.preventDefault();
      dragCounter = 0;
      $("drop-overlay").classList.add("hidden");
      const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
      if (!files.length) return;
      const firstLow = files[0].name.toLowerCase();
      if (firstLow.endsWith(".json")) {
        handleImportLogFile(files[0]);
      } else if (activeTab === "relations" && files.every((f) => !f.name.toLowerCase().endsWith(".apkg"))) {
        handleRelationFilesLoad(files);
      } else if (activeTab === "quiz" && files.every((f) => !f.name.toLowerCase().endsWith(".apkg"))) {
        handleQuizFileLoad(files);
      } else {
        handleLoadVocabFile(files[0]);
      }
    });
  }

  function renderInitialView() {
    applyPersonalizationSettings();
    renderStorageStatus();
    renderSrsBadges();
    renderDeckBar();
    renderQuizDeckList();
    rebuildCombinedQuizPool();
    renderRelationsSetup();

    const state = global.LexStorage.getState();
    if (state.active_deck_id && state.decks[state.active_deck_id]) {
      const stats = getDeckStats(state.active_deck_id);
      if (stats.today_learned < stats.daily_limit) {
        startTrainer({ sourceType: "deck", deckId: state.active_deck_id, studyMode: "daily" });
      } else {
        $("learn-empty-view").classList.add("hidden");
        trainer = new WordTrainer({ sourceType: "deck", deckId: state.active_deck_id, studyMode: "daily" });
        showCompletionView();
        $("direction-banner").textContent = "🎉 Đã hoàn thành mục tiêu hôm nay! Chọn Học tiếp hoặc Ôn tập SRS phía trên.";
      }
    }
  }

  async function verifyActiveVocabOnStartup() {
    const state = global.LexStorage.getState();
    const activeId = state.active_deck_id;
    if (!activeId) return;
    const res = await verifyDeckSource("vocab", activeId, { interactive: false });
    if (res.status === "broken" || res.status === "missing_data") {
      openMissingFileModal({
        kind: "vocab",
        id: activeId,
        reason: res.reason,
        onRecovered: () => startTrainer({ sourceType: "deck", deckId: activeId, studyMode: "daily" })
      });
    } else if (res.status === "needs_permission") {
      showVocabSourceBanner(`🔒 Bộ "${res.name}" có liên kết tới file gốc — bấm "Kiểm tra file gốc" để xác nhận đường dẫn hoặc chọn lại file.`);
    } else if (res.status === "updated") {
      renderInitialView();
      showToast(`Đã tự động cập nhật nội dung mới từ "${res.name}"!`, "info");
    } else {
      hideVocabSourceBanner();
    }
  }

  async function bootstrap() {
    wireEvents();
    await global.LexStorage.initState();
    renderInitialView();

    const autoLogRes = await global.LexStorage.syncAutoLogOnStartup({ requestPermission: false });
    await handleAutoLogSyncResult(autoLogRes, { quietIfInSync: true });
    await verifyActiveVocabOnStartup();

    // Live countdown refresh every second (both Vocab SRS and Relation SRS)
    setInterval(() => {
      renderSrsBadges();
      renderRelSrsBadges();
    }, 1000);
    setTimeout(checkDueOnStartup, 400);
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})(window);
