/**
 * app.js — LexFlow Pure Web UI Controller
 * Connects IndexedDB + Method B Save/Restore Log, Item-Level SRS, 4-Step Reflex Trainer,
 * Quiz Mode, Vocab/Quiz Editors, and 7-Day Stats & Log Viewer.
 */
(function (global) {
  "use strict";

  const {
    REVIEW_STAGES,
    STAGE_LABELS,
    REVIEW_BATCH_SIZE,
    RATING,
    STEP_FLASHCARD,
    STEP_MC,
    STEP_TYPING_EN,
    STEP_DICTATION,
    getDeckStats,
    setDeckDailyLimit,
    resetDeckProgress,
    getReviewSummary,
    getMistakes,
    getWeeklyStats,
    getTotalStats,
    getStudyStreakStats,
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
  let typingHintLevel = 0;
  let typingNearUsed = false; // mỗi câu chỉ được báo "gần đúng" một lần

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
  let quizDeckSearchQuery = "";
  let relDeckSearchQuery = "";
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

    const greetingBar = $("user-greeting-bar");
    const nameWrap = $("user-name-wrap");
    const nameEl = $("user-name-label");
    const sepEl = $("user-greeting-sep");
    const mottoEl = $("user-motto-label");
    if (greetingBar && nameEl && mottoEl) {
      const cleanName = (s.userName || "").trim();
      const rawMotto = (s.motto || "").trim();
      const hasQuotes = rawMotto && ((rawMotto.startsWith('"') && rawMotto.endsWith('"')) || (rawMotto.startsWith("“") && rawMotto.endsWith("”")));
      const displayMotto = rawMotto ? (hasQuotes ? rawMotto : `“${rawMotto}”`) : "";

      if (cleanName) {
        nameEl.textContent = cleanName;
        if (nameWrap) nameWrap.classList.remove("hidden");
      } else {
        nameEl.textContent = "";
        if (nameWrap) nameWrap.classList.add("hidden");
      }

      if (displayMotto) {
        mottoEl.textContent = displayMotto;
        mottoEl.classList.remove("hidden");
      } else {
        mottoEl.textContent = "";
        mottoEl.classList.add("hidden");
      }

      if (sepEl) sepEl.classList.toggle("hidden", !(cleanName && displayMotto));
      greetingBar.classList.toggle("hidden", !(cleanName || displayMotto));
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

  let speakTurn = 0; // lần đọc mới nhất thắng, lần cũ còn đang tải thì bỏ

  // Thứ tự: giọng Google → giọng cài trong máy → MP3 của từ điển
  async function speakEnglish(text, e, force = true) {
    if (e) e.stopPropagation();
    const s = getSettings();
    if (!text || (!force && !s.autoSpeak)) return false;

    const turn = ++speakTurn;
    const lang = s.ttsLang || "en-US";
    const rate = Number(s.ttsRate) || 0.95;
    const synth = global.speechSynthesis;
    if (synth) synth.cancel();

    if (navigator.onLine !== false && (await global.LexDict.speakWithGoogle(text, lang, rate))) return true;
    if (turn !== speakTurn) return true;

    if (synth && synth.getVoices().length) {
      const utter = new SpeechSynthesisUtterance(String(text));
      utter.lang = lang;
      utter.rate = rate;
      synth.speak(utter);
      return true;
    }
    return global.LexDict.trySpeakWithDictAudio(text, lang === "en-GB" ? "UK" : "US");
  }

  // Đọc từ vựng: ưu tiên âm thanh gốc trong bộ Anki
  async function speakWord(word, e, force = true) {
    if (e) e.stopPropagation();
    if (!word || (!force && !getSettings().autoSpeak)) return false;
    const turn = ++speakTurn;
    const blob = word.audio ? await global.LexStorage.getMedia(word.audio) : null;
    if (turn !== speakTurn) return true;
    if (blob) {
      if (global.speechSynthesis) global.speechSynthesis.cancel();
      const url = URL.createObjectURL(blob);
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      if (await global.LexDict.playAudioUrl(url)) return true;
      if (turn !== speakTurn) return true;
    }
    return speakEnglish(word.en || word.word);
  }

  // Người học bấm nghe: ở bước gõ Việt ➔ Anh, nghe từ là đã được nhắc bài
  function speakCurrentWord(e) {
    if (!trainer || !trainer.current) return;
    if (trainer.step === STEP_TYPING_EN && !waitingForNext) trainer.markAssisted();
    speakWord(trainer.current, e);
  }

  // Mỗi lượt câu hỏi tự đọc từ đúng một lần. Trả về false nếu chưa phát được (sẽ thử lại lúc trả lời).
  let autoSpokenWord = null;
  async function autoSpeakCurrent() {
    const word = trainer && trainer.current;
    if (!word || autoSpokenWord === word) return true;
    if (trainer.step !== STEP_DICTATION && !getSettings().autoSpeak) return true;
    // Trình duyệt chặn âm thanh khi người dùng chưa chạm vào trang (thẻ đầu tiên lúc vừa mở)
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false;
    autoSpokenWord = word;
    const played = await speakWord(word);
    if (!played && autoSpokenWord === word) autoSpokenWord = null;
    return played;
  }

  // Chờ hết thời gian xem đáp án, và chờ đọc xong từ (tối đa thêm 4 giây) rồi mới qua câu
  function scheduleAutoNext(delay) {
    if (delay === null) return;
    const deadline = Date.now() + delay + 4000;
    const tick = () => {
      const speaking = global.LexDict.isAudioPlaying() || Boolean(global.speechSynthesis && global.speechSynthesis.speaking);
      if (speaking && Date.now() < deadline) autoNextTimer = setTimeout(tick, 100);
      else nextQuestion();
    };
    autoNextTimer = setTimeout(tick, delay);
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
      pill.innerHTML = `${ico("alert", "ico-amber")}<span>Chưa xuất file (+${m.dirtyCount} thay đổi)</span>`;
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
      pill.innerHTML = `${ico("check-circle", "ico-green")}<span>Log đã sao lưu${escapeHtml(timeTxt)}</span>`;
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
      btn.innerHTML = `${ico("pin")}<span>Log tự động</span>`;
      btn.className = isMenu ? "menu-item" : "btn btn-outline btn-sm";
      if (banner) banner.classList.add("hidden");
      return;
    }

    if (info.permission === "granted") {
      btn.innerHTML = `${ico("pin")}<span>Tự lưu: ${escapeHtml(info.name)}</span>`;
      btn.className = isMenu ? "menu-item menu-item-primary" : "btn btn-success btn-sm";
      if (banner) banner.classList.add("hidden");
    } else if (info.permission === "prompt") {
      btn.innerHTML = `${ico("lock")}<span>Cấp quyền Log tự động</span>`;
      btn.className = isMenu ? "menu-item menu-item-primary" : "btn btn-amber btn-sm";
      if (banner && bannerText) {
        bannerText.innerHTML = `${ico("pin", "ico-amber")} <span>File Log tự động "${escapeHtml(info.name)}" đang chờ xác nhận quyền đọc/ghi — bấm để tự nạp &amp; bật đồng bộ hai chiều.</span>`;
        banner.classList.remove("hidden");
      }
    } else {
      btn.innerHTML = `${ico("alert")}<span>Lỗi Log tự động</span>`;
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
      title: "Không mở được file Log tự động",
      icon: "alert",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
          File Log tự động: <strong>${escapeHtml(name || "lexflow_auto_log.json")}</strong><br><br>
          <span style="color:#fca5a5;">${escapeHtml(reason || "Không tìm thấy hoặc không truy cập được file.")}</span><br><br>
          Dữ liệu trong trình duyệt vẫn còn nguyên. Bạn có thể <strong>chọn lại đường dẫn file Log</strong> hoặc <strong>gỡ liên kết</strong> (nút <code>Lưu Log</code> ngoài vẫn dùng bình thường).
        </p>`,
      actions: [
        {
          label: "Chọn lại file Log tự động",
          icon: "folder",
          cls: "btn-primary",
          onClick: () => pickAutoLogFile()
        },
        {
          label: "Gỡ liên kết file này",
          icon: "trash",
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
      showToast(`Đã tự động nạp Log từ "${res.name}"!`, "success", 3800);
    } else if (res.status === "pushed") {
      renderStorageStatus();
      await refreshAutoLogUI();
      if (!quietIfInSync) showToast(`Đã ghi tiến độ mới nhất vào "${res.name}"!`, "success");
    } else if (res.status === "initialized") {
      renderStorageStatus();
      await refreshAutoLogUI();
      showToast(`Đã khởi tạo & liên kết Log tự động "${res.name}"!`, "success");
    } else if (res.status === "in_sync") {
      renderStorageStatus();
      await refreshAutoLogUI();
      if (!quietIfInSync) showToast(`Dữ liệu đang đồng bộ với "${res.name}"!`, "info");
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
    if (global.LexPet && typeof global.LexPet.syncFromState === "function") {
      global.LexPet.syncFromState();
    }
    if (activeTab === "stats") renderStatsTab();
    const state = global.LexStorage.getState();
    if (state.active_deck_id && state.decks[state.active_deck_id]) {
      startTrainer({ sourceType: "deck", deckId: state.active_deck_id, studyMode: "daily" });
    }
    await refreshAutoLogUI();
    showToast(`Đã nạp Log từ "${filename}" và bật tự lưu!`, "success", 4000);
  }

  async function pickAutoLogFile() {
    if (!global.LexStorage.supportsAutoLogPicker()) {
      openModal({
        title: "Trình duyệt chưa hỗ trợ ghi thẳng vào file",
        icon: "info",
        bodyHtml: `
          <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
            Tính năng tự động ghi đè vào một file trong thư mục yêu cầu <strong>File System Access API</strong> (<code>showSaveFilePicker</code>), hiện chỉ hoạt động khi mở qua <code>https://</code> (như GitHub Pages) hoặc <code>http://localhost</code>.<br><br>
            <strong>Lưu ý cho Brave / Brave Origin:</strong> mặc định Brave tắt API này — bạn cần vào <code>brave://flags/#file-system-access-api</code> chuyển sang <strong>Enabled</strong> rồi Relaunch trình duyệt (và không mở qua <code>file://</code>).<br><br>
            Nếu bạn đang mở qua <code>file://</code> hoặc dùng Firefox, vẫn dùng <strong>Lưu Log</strong> và <strong>Nạp Log</strong> bình thường.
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
            title: "File Log đã có sẵn dữ liệu",
            icon: "pin",
            bodyHtml: `
              <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
                File <strong>${escapeHtml(existing.name)}</strong> đã có sẵn dữ liệu Log của LexFlow.<br><br>
                Bạn muốn <strong>nạp dữ liệu từ file này vào web</strong> hay <strong>ghi đè tiến độ hiện tại</strong> lên file?
              </p>`,
            actions: [
              {
                label: "Nạp từ file vào web & bật tự lưu",
                icon: "download",
                cls: "btn-primary",
                onClick: () => applyExistingAutoLogImport(handle, parsed, existing.name)
              },
              {
                label: "Ghi đè tiến độ hiện tại lên file",
                icon: "save",
                cls: "btn-amber",
                onClick: async () => {
                  await global.LexStorage.bindAutoLogHandle(handle);
                  await flushAutoLogWrite(true);
                  showToast(`Đã liên kết & ghi Log vào "${existing.name}"!`, "success", 3800);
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
        showToast(`Đã bật tự động lưu & nạp Log vào "${handle.name}"!`, "success", 4000);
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
      ? "Đang bật tự động ghi & nạp"
      : info.permission === "prompt"
        ? "Chờ bấm cấp quyền cho phiên mở trình duyệt này"
        : "Mất quyền hoặc không tìm thấy file";

    openModal({
      title: "Quản lý File Log tự động",
      icon: "pin",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
          File đang liên kết: <strong>${escapeHtml(info.name)}</strong><br>
          Trạng thái: <strong>${permText}</strong><br><br>
          Mỗi khi bạn học xong hoặc sửa bộ từ, LexFlow sẽ tự động ghi đè vào file này (nút <code>Lưu Log</code> ngoài vẫn dùng độc lập bình thường).
        </p>`,
      actions: [
        {
          label: info.permission === "prompt" ? "Cấp quyền & Đồng bộ ngay" : "Ghi Log vào file ngay",
          icon: info.permission === "prompt" ? "unlock" : "refresh",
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
          label: "Nạp lại Log từ file này",
          icon: "download",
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
          label: "Chọn file Log khác",
          icon: "folder",
          cls: "btn-amber",
          onClick: () => pickAutoLogFile()
        },
        {
          label: "Gỡ liên kết tự động",
          icon: "trash",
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

  let dictDirection = "en-vi"; // "en-vi" | "vi-en"
  let _dictSearchSeq = 0;

  function renderVerbFormsHtml(verbInfo) {
    if (!verbInfo) return "";
    const badgeCls = verbInfo.irregular ? "irregular" : "regular";
    const badgeText = verbInfo.irregular ? `${ico("star")}<span>Bất quy tắc</span>` : "Có quy tắc";
    const cells = [
      { key: "v1", label: "V1 Nguyên thể", val: verbInfo.v1 },
      { key: "v2", label: "V2 Quá khứ", val: verbInfo.v2 },
      { key: "v3", label: "V3 Phân từ 2", val: verbInfo.v3 },
      { key: "ving", label: "V-ing Phân từ 1", val: verbInfo.ving }
    ];
    return `
      <div class="dict-verb-box">
        <div class="dict-verb-head">
          <span class="dict-verb-title">${ico("list")}<span>Bảng chia động từ (V1 · V2 · V3 · V-ing)</span></span>
          <span class="dict-verb-badge ${badgeCls}">${badgeText}</span>
        </div>
        <div class="dict-verb-grid">
          ${cells
            .map((c) => {
              const speakVal = c.val.split("/")[0].trim();
              const isMatch = verbInfo.matchedForm === c.key;
              return `
                <button type="button" class="dict-verb-cell${isMatch ? " is-match" : ""}" data-speak="${escapeHtml(speakVal)}" title="Nghe phát âm '${escapeHtml(speakVal)}'">
                  <span class="dict-verb-lbl">${c.label}</span>
                  <span class="dict-verb-val"><span>${escapeHtml(c.val)}</span><span style="display:inline-flex;opacity:0.75;">${ico("volume")}</span></span>
                </button>`;
            })
            .join("")}
        </div>
        ${verbInfo.vi ? `<div class="dict-verb-vi">Nghĩa động từ gốc (<strong>${escapeHtml(verbInfo.v1)}</strong>): ${escapeHtml(verbInfo.vi)}</div>` : ""}
      </div>`;
  }

  function renderTranslateBoxHtml(trRes, direction) {
    if (!trRes || trRes.empty) return "";
    if (!trRes.found) {
      return `
        <div class="dict-translate-box">
          <div class="dict-translate-head">
            <span class="dict-provider-tag">${ico("globe")}<span>Google Dịch</span></span>
          </div>
          <div style="font-size:0.86rem;color:var(--red-text);">${escapeHtml(trRes.error || "Không dịch được lúc này.")}</div>
        </div>`;
    }
    const posHtml = Array.isArray(trRes.dictEntries) && trRes.dictEntries.length
      ? `<div class="dict-translate-pos-list">${trRes.dictEntries
          .map((e) => `<div><strong>${escapeHtml(e.pos)}:</strong> ${escapeHtml(e.terms.join(", "))}</div>`)
          .join("")}</div>`
      : "";
    const speakText = direction === "vi-en" ? trRes.translated : trRes.text;
    const reverseLookupBtn = direction === "vi-en" && trRes.translated.split(/\s+/).length <= 3
      ? `<button type="button" class="btn btn-primary btn-sm" id="dict-btn-reverse-lookup" data-word="${escapeHtml(trRes.translated)}" style="margin-top:8px;">${ico("book")}<span>Tra từ điển tiếng Anh "${escapeHtml(trRes.translated)}"</span></button>`
      : "";
    return `
      <div class="dict-translate-box">
        <div class="dict-translate-head">
          <span class="dict-provider-tag">${ico("globe")}<span>${escapeHtml(trRes.provider || "Google Dịch")} (${direction === "vi-en" ? "Việt → Anh" : "Anh → Việt"})</span></span>
          <button type="button" class="grammar-mini-speak" id="dict-btn-speak-tr" data-speak="${escapeHtml(speakText)}">${ico("volume")}<span>Nghe</span></button>
        </div>
        <div class="dict-translate-main">${escapeHtml(trRes.translated)}</div>
        ${posHtml}
        ${reverseLookupBtn}
      </div>`;
  }

  function renderDictionaryResult(payload) {
    const body = $("dict-result-body");
    const camLink = $("dict-link-cambridge");
    const oxfLink = $("dict-link-oxford");
    const gtLink = $("dict-link-gtrans");
    if (!body) return;

    const direction = (payload && payload.direction) || dictDirection;
    const links = (payload && payload.links) || global.LexDict.buildExternalLinks("", direction === "vi-en" ? "vi" : "en", direction === "vi-en" ? "en" : "vi");
    if (camLink) camLink.href = links.cambridgeUrl;
    if (oxfLink) oxfLink.href = links.oxfordUrl;
    if (gtLink) gtLink.href = links.googleTranslateUrl;

    if (!payload || payload.empty) {
      body.innerHTML = `<p style="color:var(--text-muted);font-size:0.9rem;">${
        direction === "vi-en"
          ? "Nhập từ hoặc câu tiếng Việt ở ô phía trên rồi nhấn <strong>Enter</strong> hoặc <strong>Tra</strong> để dịch sang tiếng Anh."
          : "Nhập một từ, cụm từ hoặc câu tiếng Anh ở ô phía trên để xem <strong>Google Dịch</strong>, bảng chia động từ <strong>V1/V2/V3/V-ing</strong>, IPA và định nghĩa."
      }</p>`;
      return;
    }

    const { trRes, dictRes, verbInfo, isSentence } = payload;
    const trHtml = renderTranslateBoxHtml(trRes, direction);
    const verbHtml = direction === "en-vi" ? renderVerbFormsHtml(verbInfo) : "";

    let dictHtml = "";
    if (direction === "en-vi" && !isSentence) {
      if (dictRes && dictRes.found) {
        const ipaBadges = [];
        const audioButtons = [];
        const seenIpaText = new Set();
        dictRes.phonetics.forEach((p) => {
          if (p.text && !seenIpaText.has(p.text)) {
            seenIpaText.add(p.text);
            ipaBadges.push(`<span class="dict-ipa">${escapeHtml(p.text)}</span>`);
          }
          if (p.audio) {
            const label = p.accent ? `${ico("volume")}<span>${escapeHtml(p.accent)}</span>` : `${ico("volume")}<span>Nghe</span>`;
            audioButtons.push(`<button type="button" class="dict-audio-btn" data-audio="${escapeHtml(p.audio)}">${label}</button>`);
          }
        });

        const meaningsHtml = dictRes.meanings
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

        const synHtml = dictRes.synonyms.length
          ? `<div class="dict-chip-wrap"><span style="font-size:0.8rem;color:var(--text-muted);font-weight:700;">Đồng nghĩa:</span>${dictRes.synonyms
              .map((w) => `<button type="button" class="dict-word-chip" data-lookup="${escapeHtml(w)}">${escapeHtml(w)}</button>`)
              .join("")}</div>`
          : "";
        const antHtml = dictRes.antonyms.length
          ? `<div class="dict-chip-wrap"><span style="font-size:0.8rem;color:var(--text-muted);font-weight:700;">Trái nghĩa:</span>${dictRes.antonyms
              .map((w) => `<button type="button" class="dict-word-chip" data-lookup="${escapeHtml(w)}">${escapeHtml(w)}</button>`)
              .join("")}</div>`
          : "";

        dictHtml = `
          <div class="dict-head">
            <span class="dict-headword">${escapeHtml(dictRes.word)}</span>
            ${ipaBadges.join("")}
            ${audioButtons.join("")}
          </div>
          ${meaningsHtml}
          ${synHtml}
          ${antHtml}`;
      } else if (!trRes || !trRes.found) {
        const msg = dictRes && dictRes.offline
          ? dictRes.error
          : `Không tìm thấy mục từ <strong>"${escapeHtml((dictRes && dictRes.word) || payload.query)}"</strong> trong Free Dictionary API.`;
        dictHtml = `
          <div class="dict-meaning-block">
            <p style="color:var(--red-text);font-size:0.9rem;margin-bottom:6px;">${msg}</p>
            <p style="color:var(--text-muted);font-size:0.84rem;">Bạn có thể bấm 3 nút <strong>Google Dịch / Cambridge / Oxford</strong> phía trên để tra trực tiếp.</p>
          </div>`;
      }
    }

    body.innerHTML = `${trHtml}${verbHtml}${dictHtml}`;

    const speakTrBtn = $("dict-btn-speak-tr");
    if (speakTrBtn) speakTrBtn.onclick = () => speakEnglish(speakTrBtn.dataset.speak);

    const revBtn = $("dict-btn-reverse-lookup");
    if (revBtn) {
      revBtn.onclick = () => {
        dictDirection = "en-vi";
        updateDictDirectionUI();
        const w = revBtn.dataset.word;
        if ($("dict-search-input")) $("dict-search-input").value = w;
        runDictionarySearch(w);
      };
    }

    body.querySelectorAll(".dict-verb-cell").forEach((cell) => {
      cell.onclick = () => speakEnglish(cell.dataset.speak);
    });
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

  function updateDictDirectionUI() {
    const dirBtn = $("dict-dir-toggle");
    const inp = $("dict-search-input");
    if (dirBtn) {
      dirBtn.textContent = dictDirection === "vi-en" ? "VI → EN" : "EN → VI";
      dirBtn.title = "Bấm để đổi chiều dịch Anh ⇄ Việt";
    }
    if (inp) {
      inp.placeholder = dictDirection === "vi-en"
        ? "Nhập từ hoặc câu tiếng Việt cần dịch..."
        : "Nhập từ, cụm từ hoặc câu tiếng Anh...";
    }
  }

  async function runDictionarySearch(rawWord) {
    const seq = ++_dictSearchSeq;
    const body = $("dict-result-body");
    const sl = dictDirection === "vi-en" ? "vi" : "en";
    const tl = dictDirection === "vi-en" ? "en" : "vi";
    const rawTr = global.LexDict.cleanTranslateQuery(rawWord);
    const cleanWord = global.LexDict.cleanLookupQuery(rawWord);
    const links = global.LexDict.buildExternalLinks(dictDirection === "vi-en" ? rawTr : (cleanWord || rawTr), sl, tl);

    if ($("dict-link-cambridge")) $("dict-link-cambridge").href = links.cambridgeUrl;
    if ($("dict-link-oxford")) $("dict-link-oxford").href = links.oxfordUrl;
    if ($("dict-link-gtrans")) $("dict-link-gtrans").href = links.googleTranslateUrl;

    if (!rawTr) {
      renderDictionaryResult({ empty: true, direction: dictDirection, links });
      return;
    }

    if (body) {
      body.innerHTML = `<p style="color:var(--text-muted);font-size:0.9rem;">Đang tra &amp; dịch <strong>"${escapeHtml(rawTr)}"</strong>...</p>`;
    }

    if (dictDirection === "vi-en") {
      const trRes = await global.LexDict.translateWithGoogle(rawTr, "vi", "en");
      if (seq !== _dictSearchSeq || !isModalOpen() || !$("dict-result-body")) return;
      renderDictionaryResult({ direction: "vi-en", query: rawTr, links, trRes, dictRes: null, verbInfo: null, isSentence: false });
      return;
    }

    const wordsCount = rawTr.split(/\s+/).filter(Boolean).length;
    const isSentence = wordsCount > 3;

    // Immediate irregular verb lookup (even before API completes)
    let verbInfo = !isSentence && global.LexVerbs ? global.LexVerbs.lookupVerbForms(cleanWord, false) : null;

    const [trRes, dictResRaw] = await Promise.all([
      global.LexDict.translateWithGoogle(rawTr, "en", "vi"),
      !isSentence ? global.LexDict.lookup(cleanWord) : Promise.resolve(null)
    ]);
    if (seq !== _dictSearchSeq || !isModalOpen() || !$("dict-result-body")) return;

    let dictRes = dictResRaw;
    // If user searched an irregular inflected form (e.g. "went", "gone") and dict had no entry, fetch base verb V1
    if (!isSentence && verbInfo && verbInfo.irregular && verbInfo.v1.toLowerCase() !== cleanWord.toLowerCase()) {
      if (!dictRes || !dictRes.found) {
        const baseRes = await global.LexDict.lookup(verbInfo.v1);
        if (seq !== _dictSearchSeq || !isModalOpen() || !$("dict-result-body")) return;
        if (baseRes && baseRes.found) dictRes = baseRes;
      }
    }

    // If not irregular, check if Free Dictionary marks it as a verb -> conjugate regular V1/V2/V3/V-ing
    if (!verbInfo && !isSentence && global.LexVerbs && dictRes && dictRes.found) {
      const isVerb = (dictRes.meanings || []).some((m) => /\bverb\b/i.test(m.partOfSpeech || ""));
      if (isVerb) {
        verbInfo = global.LexVerbs.lookupVerbForms(dictRes.word || cleanWord, true);
      }
    }

    renderDictionaryResult({
      direction: "en-vi",
      query: rawTr,
      links,
      trRes,
      dictRes,
      verbInfo,
      isSentence
    });
  }

  function openDictionaryModal(initialWord = "", e = null) {
    if (e) e.stopPropagation();
    if (!global.LexDict) return;
    dictDirection = "en-vi";
    const clean = global.LexDict.cleanLookupQuery(initialWord);
    const links = global.LexDict.buildExternalLinks(clean, "en", "vi");

    openModal({
      title: "Tra từ điển & Google Dịch",
      icon: "book",
      wide: true,
      bodyHtml: `
        <div class="dict-search-row">
          <button id="dict-dir-toggle" type="button" class="btn btn-outline btn-sm dict-dir-btn" title="Bấm để đổi chiều dịch Anh ⇄ Việt">EN → VI</button>
          <input id="dict-search-input" type="text" class="text-input" value="${escapeHtml(clean)}" placeholder="Nhập từ, cụm từ hoặc câu tiếng Anh..." autocomplete="off" spellcheck="false" />
          <button id="dict-search-btn" type="button" class="btn btn-primary btn-sm">${ico("search")}<span>Tra</span></button>
        </div>
        <div class="dict-ext-links">
          <a id="dict-link-gtrans" class="dict-ext-link" href="${escapeHtml(links.googleTranslateUrl)}" target="_blank" rel="noopener noreferrer">${ico("globe")}<span>Mở Google Dịch</span></a>
          <a id="dict-link-cambridge" class="dict-ext-link" href="${escapeHtml(links.cambridgeUrl)}" target="_blank" rel="noopener noreferrer">${ico("book")}<span>Cambridge</span></a>
          <a id="dict-link-oxford" class="dict-ext-link" href="${escapeHtml(links.oxfordUrl)}" target="_blank" rel="noopener noreferrer">${ico("book")}<span>Oxford</span></a>
        </div>
        <div id="dict-result-body" class="dict-result-body"></div>
      `,
      actions: [{ label: "Đóng (Esc)", cls: "btn-outline" }]
    });

    setTimeout(() => {
      const input = $("dict-search-input");
      const btn = $("dict-search-btn");
      const dirBtn = $("dict-dir-toggle");
      if (dirBtn) {
        dirBtn.onclick = () => {
          dictDirection = dictDirection === "en-vi" ? "vi-en" : "en-vi";
          updateDictDirectionUI();
          if (input && input.value.trim()) runDictionarySearch(input.value);
          else if (input) {
            renderDictionaryResult({ empty: true, direction: dictDirection });
            input.focus();
          }
        };
      }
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
  function openModal({ title, icon = "", bodyHtml, actions = [], wide = false, inlineActions = false }) {
    $("modal-title").innerHTML = icon ? `${ico(icon)}<span>${escapeHtml(title)}</span>` : escapeHtml(title);
    $("modal-body").innerHTML = bodyHtml;
    const box = document.querySelector("#modal-backdrop .modal-box");
    if (box) box.classList.toggle("modal-wide", !!wide);
    const footer = $("modal-actions");
    footer.classList.toggle("inline-actions", !!inlineActions);
    footer.innerHTML = "";
    for (const act of actions) {
      const b = document.createElement("button");
      b.className = `btn ${act.cls || ""}`;
      if (act.icon) b.innerHTML = `${ico(act.icon)}<span>${escapeHtml(act.label)}</span>`;
      else b.textContent = act.label;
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
    const box = document.querySelector("#modal-backdrop .modal-box");
    if (box) box.classList.remove("modal-wide");
    const footer = $("modal-actions");
    if (footer) footer.classList.remove("inline-actions");
  }

  function isModalOpen() {
    return !$("modal-backdrop").classList.contains("hidden");
  }

  const MODE_META = {
    learn: { label: "Từ vựng", icon: "book" },
    quiz: { label: "Trắc nghiệm", icon: "check-circle" },
    relations: { label: "Đồng / Trái", icon: "repeat" },
    grammar: { label: "12 Thì", icon: "grid" },
    stats: { label: "Thống kê", icon: "bar-chart" }
  };

  function updateModeSwitcherBadges() {
    let vocabDue = 0;
    try {
      vocabDue = getReviewSummary().all.due_count;
    } catch (_) {}
    let relDue = 0;
    try {
      relDue = global.LexSRS.getAllRelDueCount() || 0;
    } catch (_) {}

    const lBadge = $("nav-due-learn");
    if (lBadge) {
      lBadge.textContent = String(vocabDue);
      lBadge.classList.toggle("hidden", vocabDue === 0);
    }
    const rBadge = $("nav-due-relations");
    if (rBadge) {
      rBadge.textContent = String(relDue);
      rBadge.classList.toggle("hidden", relDue === 0);
    }
    const dot = $("mode-switcher-due");
    if (dot) dot.classList.toggle("hidden", vocabDue + relDue === 0);
  }

  // ── Tab Navigation ────────────────────────────────────────
  function switchTab(tab) {
    activeTab = tab;
    closeAllPopovers();
    document.querySelectorAll(".nav-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tab);
    });
    const meta = MODE_META[tab] || MODE_META.learn;
    if ($("mode-switcher-label")) $("mode-switcher-label").textContent = meta.label;
    if ($("mode-switcher-ico")) $("mode-switcher-ico").innerHTML = ico(meta.icon);
    document.querySelectorAll(".tab-pane").forEach((p) => {
      p.classList.toggle("hidden", p.id !== `tab-${tab}`);
    });
    const greetingBar = $("user-greeting-bar");
    if (greetingBar) greetingBar.classList.toggle("wide", tab === "grammar" || tab === "stats");
    if (tab === "stats") renderStatsTab();
    if (tab === "quiz") updateQuizMistakeBadge();
    if (tab === "relations") renderRelationsSetup();
    if (tab === "grammar") renderGrammarTab();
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
          label: "Tạo file",
          icon: "file",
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
    const totalDue = summary.all.due_count;
    for (const stage of ["all", ...REVIEW_STAGES]) {
      const card = $(`srs-card-${stage}`);
      const sub = $(`srs-sub-${stage}`);
      const info = summary[stage];
      if (!card || !sub) continue;
      card.classList.remove("due", "waiting");

      if (info.count === 0) {
        sub.textContent = "0";
        card.title = `${STAGE_LABELS[stage] || stage}: chưa có từ nào`;
      } else if (info.is_due) {
        card.classList.add("due");
        sub.innerHTML = `${ico("bell")}<span>${info.due_count}/${info.count}</span>`;
        card.title = `${info.due_count}/${info.count} từ cần ôn ngay`;
      } else if (info.due_time) {
        card.classList.add("waiting");
        sub.textContent = `${info.count} · ${formatCountdown(info.due_time)}`;
        card.title = `${info.count} từ · còn ${formatCountdown(info.due_time)}`;
      } else {
        sub.textContent = `${info.count}`;
        card.title = `${info.count} từ`;
      }
    }

    const mistakes = getMistakes();
    const mCard = $("srs-card-mistake");
    const mSub = $("srs-sub-mistake");
    if (mCard && mSub) {
      mCard.classList.toggle("mistake-has", mistakes.length > 0);
      mSub.textContent = mistakes.length > 0 ? `${mistakes.length} sai` : "0";
      mCard.title = `${mistakes.length} từ hay sai`;
    }

    const trig = $("btn-vocab-srs");
    const badge = $("vocab-srs-badge");
    if (trig && badge) {
      trig.classList.toggle("has-due", totalDue > 0);
      trig.classList.toggle("has-mistake", totalDue === 0 && mistakes.length > 0);
      if (totalDue > 0) {
        badge.textContent = String(totalDue);
        badge.classList.remove("hidden");
      } else if (mistakes.length > 0) {
        badge.textContent = String(mistakes.length);
        badge.classList.remove("hidden");
      } else {
        badge.classList.add("hidden");
      }
    }
    updateModeSwitcherBadges();
  }

  // ── Deck Selector & Deck Bar ──────────────────────────────
  function renderStreakBadge() {
    if (typeof getStudyStreakStats !== "function") return null;
    const info = getStudyStreakStats(52);
    const pill = $("header-streak-pill");
    const val = $("header-streak-val");
    if (val) val.textContent = `${info.currentStreak}`;
    if (pill) {
      pill.classList.remove("active", "at-risk", "idle");
      if (info.studiedToday && info.currentStreak > 0) {
        pill.classList.add("active");
        pill.title = `Chuỗi ${info.currentStreak} ngày (Kỷ lục: ${info.longestStreak}) — Đã học ${info.todayCount} lượt hôm nay`;
      } else if (info.atRisk) {
        pill.classList.add("at-risk");
        pill.title = `Chuỗi ${info.currentStreak} ngày đang chờ bạn! Học hôm nay để giữ chuỗi (Kỷ lục: ${info.longestStreak})`;
      } else {
        pill.classList.add("idle");
        pill.title = `Chưa có chuỗi ngày học (Kỷ lục: ${info.longestStreak} ngày) — Bấm để xem chi tiết`;
      }
    }
    return info;
  }

  function renderDeckBar() {
    renderStreakBadge();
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
      opt.textContent = `${d.name} (${(d.words || []).length} từ)`;
      if (id === state.active_deck_id) opt.selected = true;
      sel.appendChild(opt);
    }

    const stats = getDeckStats(state.active_deck_id);
    const progPill = $("deck-prog-pill");
    progPill.textContent = `${stats.learned}/${stats.total} (${stats.percent}%)`;
    progPill.title = `Tiến độ đã học: ${stats.learned}/${stats.total} từ (${stats.percent}%)`;
    const todayPill = $("deck-today-pill");
    todayPill.innerHTML = `${ico("target")}<span>${stats.today_learned}/${stats.daily_limit}</span>`;
    todayPill.title = `Hôm nay đã học: ${stats.today_learned}/${stats.daily_limit} từ`;
    $("btn-deck-limit").innerHTML = `${ico("settings")}<span>${stats.daily_limit} từ/ngày</span>`;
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
      await global.LexParsers.storeWordMedia(id, words);
      global.LexSRS.refreshCardContent(words);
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
    if (global.LexPet && typeof global.LexPet.syncFromState === "function") {
      global.LexPet.syncFromState();
    }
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
      await global.LexStorage.removeDeckMedia(id);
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
        $("session-source-badge").textContent = "";
        $("learn-remain-label").textContent = "";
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
      title: "Không mở được file đang học",
      icon: "alert",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
          File / bộ đang học dở: <strong>${escapeHtml(displayName)}</strong><br><br>
          <span style="color:#fca5a5;">${escapeHtml(reason)}</span><br><br>
          Bạn có thể <strong>chọn lại đường dẫn tới file</strong> để tiếp tục học (tiến độ cũ vẫn được giữ nguyên), hoặc <strong>xóa bỏ</strong> mục này khỏi danh sách.
        </p>`,
      actions: [
        {
          label: "Chọn lại đường dẫn / file",
          icon: "folder",
          cls: "btn-primary",
          onClick: () => relinkDeckFromPicker(kind, id, onRecovered)
        },
        {
          label: "Xóa đi",
          icon: "trash",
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
    document.querySelectorAll("#tab-learn .step-badges > *").forEach((el) => {
      el.classList.toggle("hidden", (el.id === "step-badge-dictation") !== Boolean(trainer && trainer.isDictation));
    });
    [1, 2, 3, 4].forEach((n) => {
      const el = $(`step-badge-${n}`);
      el.classList.remove("active", "done");
      if (n < step) el.classList.add("done");
      else if (n === step) el.classList.add("active");
    });
  }

  function updateSessionStatsLine() {
    if (!trainer) return;
    const tot = trainer.correctCount + trainer.wrongCount;
    if (tot === 0) {
      $("session-stats-line").innerHTML = "";
      return;
    }
    const acc = Math.round((trainer.correctCount * 100) / tot);
    const streakHtml = trainer.streak >= 2
      ? `<span class="stat-sep">·</span>${ico("flame", "ico-amber")}<span>${trainer.streak}</span>`
      : "";
    $("session-stats-line").innerHTML = `${ico("check", "ico-green")}<span>${trainer.correctCount}</span> ${ico("x", "ico-red")}<span>${trainer.wrongCount}</span><span class="stat-sep">·</span><span>${acc}%</span>${streakHtml}`;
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
        $("session-source-badge").textContent = "";
        $("learn-remain-label").textContent = "";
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

    const isSpecialSource = trainer.sourceType !== "deck" || trainer.studyMode !== "daily";
    $("session-source-badge").textContent = isSpecialSource
      ? `${trainer.title} · ${trainer.batchWords.length} từ`
      : "";
    $("learn-empty-view").classList.add("hidden");
    $("completion-view").classList.add("hidden");
    nextQuestion();
  }

  let fcImageUrl = null;
  async function renderFlashcardImage(word) {
    const img = $("fc-image");
    img.classList.add("hidden");
    img.removeAttribute("src");
    if (fcImageUrl) URL.revokeObjectURL(fcImageUrl);
    fcImageUrl = null;
    const blob = word.image ? await global.LexStorage.getMedia(word.image) : null;
    if (!blob || !trainer || trainer.current !== word) return;
    fcImageUrl = URL.createObjectURL(blob);
    img.src = fcImageUrl;
    img.alt = word.en;
    img.classList.remove("hidden");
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
      showToast(`Chuyển sang Bước ${word.newStep}/4!`, "info", 1800);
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
    $("learn-remain-label").textContent = `${info.doneInStep}/${info.totalInStep}`;
    updateSessionStatsLine();

    $("feedback-line").textContent = "";
    $("feedback-line").className = "feedback-line";
    $("example-note").textContent = "";

    $("flashcard-view").classList.add("hidden");
    $("mc-view").classList.add("hidden");
    $("typing-view").classList.add("hidden");
    $("completion-view").classList.add("hidden");

    if (trainer.currentStyle === "flashcard") {
      $("direction-banner").textContent = "";
      $("fc-word").textContent = word.en;
      $("fc-pos").textContent = word.pos ? `(${word.pos})` : "";
      $("fc-meaning").textContent = word.vi;
      $("fc-example").textContent = word.example ? word.example : "";
      $("fc-example-vi").textContent = word.translate_example ? word.translate_example : "";
      renderFlashcardImage(word);
      $("flashcard-el").classList.remove("flipped");
      $("btn-fc-action").innerHTML = `<span>Lật thẻ</span><kbd class="kbd-hint">Space</kbd>`;
      $("btn-fc-action").className = "btn btn-primary btn-lg";
      $("flashcard-view").classList.remove("hidden");
      autoSpeakCurrent();
    } else if (trainer.currentStyle === "multiple_choice") {
      $("direction-banner").textContent = "Chọn nghĩa đúng";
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
      autoSpeakCurrent();
    } else {
      const isListening = trainer.step === STEP_DICTATION;
      $("direction-banner").textContent = isListening ? "Nghe và gõ lại từ tiếng Anh" : "Gõ từ tiếng Anh";
      typingHintLevel = 0;
      typingNearUsed = false;
      const hintEl = $("typing-hint-display");
      if (hintEl) {
        hintEl.textContent = "";
        hintEl.classList.add("hidden");
      }
      const q = trainer.getQuestion();
      if (isListening) {
        $("typing-prompt-word").innerHTML =
          `<button type="button" class="dictation-play" title="Nghe lại (Ctrl + Space)" aria-label="Nghe lại">${ico("headphones")}</button>`;
        $("typing-prompt-word").firstElementChild.onclick = () => {
          speakCurrentWord();
          $("typing-input").focus();
        };
        autoSpeakCurrent().then((played) => {
          if (!played && trainer && trainer.current === word) {
            $("typing-prompt-word").append(document.createElement("br"), word.vi); // không nghe được thì hiện nghĩa để vẫn làm tiếp
            showToast("Không phát được âm thanh. Hãy kiểm tra kết nối mạng.", "warn", 5000);
          }
        });
      } else {
        $("typing-prompt-word").textContent = q.question;
      }
      $("typing-prompt-pos").textContent = q.type ? `(${q.type})` : "";
      const input = $("typing-input");
      input.disabled = false;
      input.value = "";
      $("typing-view").classList.remove("hidden");
      setTimeout(() => input.focus(), 20);
    }
  }

  function revealTypingHint() {
    if (!trainer || trainer.currentStyle !== "typing" || !trainer.current || waitingForNext) return;
    const answer = String(trainer.current.en || "").trim();
    if (!answer) return;
    const letterPositions = [];
    for (let i = 0; i < answer.length; i++) {
      if (/[a-zA-Z0-9]/.test(answer[i])) letterPositions.push(i);
    }
    if (typingHintLevel < letterPositions.length) typingHintLevel++;
    trainer.markAssisted();
    if (typingHintLevel > letterPositions.length / 2) trainer.markForgotten();
    const shownSet = new Set(letterPositions.slice(0, typingHintLevel));
    const masked = answer.split("").map((ch, idx) => {
      if (!/[a-zA-Z0-9]/.test(ch)) return ch === " " ? "  " : ch;
      return shownSet.has(idx) ? ch : "_";
    }).join(" ");
    const hintEl = $("typing-hint-display");
    if (hintEl) {
      hintEl.textContent = masked;
      hintEl.classList.remove("hidden");
    }
    const input = $("typing-input");
    if (input) input.focus();
  }

  function toggleFocusMode(force) {
    const next = typeof force === "boolean"
      ? force
      : !document.body.classList.contains("focus-mode");
    document.body.classList.toggle("focus-mode", next);
    const btn = $("btn-focus-mode");
    if (btn) {
      btn.setAttribute("aria-pressed", next ? "true" : "false");
      btn.classList.toggle("active", next);
    }
    if (next) closeAllPopovers();
  }

  function onFlashcardAction() {
    if (!trainer || trainer.currentStyle !== "flashcard" || sessionCompleted) return;
    if (!fcFlipped) {
      fcFlipped = true;
      $("flashcard-el").classList.add("flipped");
      $("btn-fc-action").innerHTML = `<span>Tiếp theo →</span><kbd class="kbd-hint">Space</kbd>`;
      $("btn-fc-action").className = "btn btn-success btn-lg";
      autoSpeakCurrent();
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
    autoSpeakCurrent();
    if (isCorrect) {
      $("feedback-line").textContent = "✔ Chính xác! (Enter / Space để qua nhanh)";
      $("feedback-line").className = "feedback-line ok";
    } else {
      $("feedback-line").textContent = `✘ Sai rồi → Đáp án: ${word.vi}  (Enter / Space để tiếp tục)`;
      $("feedback-line").className = "feedback-line err";
    }
    if (word.example) {
      $("example-note").textContent = `${word.example}${word.translate_example ? " — " + word.translate_example : ""}`;
    }

    updateSessionStatsLine();
    renderSrsBadges();
    renderDeckBar();
    const delay = getAutoNextDelay(isCorrect);
    scheduleAutoNext(delay);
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
    if (!typingNearUsed && global.LexSRS.isNearEnglishMatch(val, q.answer)) {
      typingNearUsed = true;
      trainer.markAssisted();
      $("feedback-line").textContent = "≈ Gần đúng rồi, chỉ lệch một ký tự. Sửa lại rồi nhấn Enter!";
      $("feedback-line").className = "feedback-line near";
      input.select();
      return;
    }
    const { isCorrect, word } = trainer.checkAnswer(val);
    waitingForNext = true;
    input.disabled = true;

    playSfx(isCorrect ? "correct" : "wrong");
    autoSpeakCurrent();
    if (isCorrect) {
      $("feedback-line").textContent = `✔ Chính xác! "${q.answer}"  (Enter / Space để tiếp tục)`;
      $("feedback-line").className = "feedback-line ok";
    } else {
      $("feedback-line").textContent = `✘ Chưa đúng → Đáp án: ${q.answer}  (Enter / Space để tiếp tục)`;
      $("feedback-line").className = "feedback-line err";
    }

    if (trainer.step === STEP_DICTATION) {
      $("example-note").textContent = `${word.en}: ${word.vi}`;
    } else if (word.example) {
      $("example-note").textContent = `${word.example}${word.translate_example ? " — " + word.translate_example : ""}`;
    }

    updateSessionStatsLine();
    renderSrsBadges();
    renderDeckBar();
    const delay = getAutoNextDelay(isCorrect);
    scheduleAutoNext(delay);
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
    $("direction-banner").textContent = "Hoàn thành phiên học!";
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
      msg = `Hoàn thành phiên ôn!\n` +
        `✔ ${trainer.passedWords.length} từ nhớ được, đã hẹn lịch ôn tiếp` +
        (trainer.failedWords.length ? ` · ${trainer.failedWords.length} từ quên, ôn lại sau 10 phút` : "") +
        (trainer.getHeldCount() ? ` · ${trainer.getHeldCount()} từ sai bước 4, giữ nguyên mốc` : "") + ".";
    } else if (trainer && trainer.sourceType === "dictation") {
      msg = `Hoàn thành phiên nghe & gõ!\n✔ ${trainer.passedWords.length} từ đúng ngay lần đầu` +
        (trainer.failedWords.length ? ` · ${trainer.failedWords.length} từ cần nghe lại.` : ".");
    } else if (trainer && trainer.sourceType === "mistake") {
      msg = "Hoàn thành phiên chữa lỗi! Các từ trả lời đúng đã được gỡ khỏi danh sách Mistakes.";
    } else if (stats) {
      msg = `Hôm nay: ${stats.today_learned}/${stats.daily_limit} từ mới · Tổng tiến độ: ${stats.learned}/${stats.total} từ (${stats.percent}%).\n` +
        `Các từ vừa học sẽ đến hạn ôn lần đầu sau 30 phút.`;
    }
    $("comp-summary-text").textContent = msg;

    const actions = $("completion-actions");
    actions.innerHTML = "";

    const dueLeft = getReviewSummary().all.due_count;
    if (dueLeft > 0) {
      const btnDue = document.createElement("button");
      btnDue.className = "btn btn-amber btn-lg";
      btnDue.innerHTML = `${ico("bell")}<span>Ôn hôm nay: còn ${dueLeft} từ đến hạn</span>`;
      btnDue.onclick = () => onClickReviewStage("all");
      actions.appendChild(btnDue);
    }

    if (activeId && state.decks[activeId] && stats) {
      const btnExtra = document.createElement("button");
      btnExtra.className = "btn btn-primary btn-lg";
      btnExtra.innerHTML = `${ico("plus")}<span>Học tiếp ${stats.daily_limit} từ mới tiếp theo (${escapeHtml(activeId)})</span>`;
      btnExtra.onclick = () => startTrainer({ sourceType: "deck", deckId: activeId, studyMode: "daily", extraBatch: true });
      actions.appendChild(btnExtra);

      if (stats.today_learned > 0) {
        const btnToday = document.createElement("button");
        btnToday.className = "btn btn-outline";
        btnToday.innerHTML = `${ico("repeat")}<span>Ôn lại ${stats.today_learned} từ đã học hôm nay</span>`;
        btnToday.onclick = () => startTrainer({ sourceType: "deck", deckId: activeId, studyMode: "today" });
        actions.appendChild(btnToday);
      }
    }

    const btnSave = document.createElement("button");
    btnSave.className = "btn btn-success";
    btnSave.innerHTML = `${ico("save")}<span>Lưu file Log ngay (.json)</span>`;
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
      title: "Đã đạt mục tiêu hôm nay!",
      icon: "award",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.92rem;">
          Bộ từ: <strong>${escapeHtml(deckId)}</strong><br>
          Hôm nay bạn đã hoàn thành <strong>${stats.today_learned}/${stats.daily_limit}</strong> từ mới.<br>
          Tổng tiến độ: <strong>${stats.learned}/${stats.total} từ (${stats.percent}%)</strong>.
        </p>`,
      actions: [
        {
          label: `Học tiếp ${stats.daily_limit} từ mới tiếp theo`,
          icon: "plus",
          cls: "btn-primary",
          onClick: () => startTrainer({ sourceType: "deck", deckId, studyMode: "daily", extraBatch: true })
        },
        ...(stats.today_learned > 0
          ? [{
              label: `Ôn lại ${stats.today_learned} từ hôm nay`,
          icon: "repeat",
              cls: "btn-outline",
              onClick: () => startTrainer({ sourceType: "deck", deckId, studyMode: "today" })
            }]
          : []),
        {
          label: `Ôn toàn bộ ${stats.learned} từ đã học`,
          icon: "library",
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
      title: "Chọn chế độ ôn tập",
      icon: "repeat",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.9rem;">Ôn lại từ vựng trong bộ <strong>${escapeHtml(deckId)}</strong> theo lộ trình 4 bước:</p>`,
      actions: [
        ...(todayInfo.words.length > 0
          ? [{
              label: `Ôn ${todayInfo.words.length} từ học ${todayLabel}`,
          icon: "calendar",
              cls: "btn-primary",
              onClick: () => startTrainer({ sourceType: "deck", deckId, studyMode: "today" })
            }]
          : []),
        {
          label: `Ôn toàn bộ ${stats.learned} từ đã học`,
          icon: "library",
          cls: "btn-success",
          onClick: () => startTrainer({ sourceType: "deck", deckId, studyMode: "learned" })
        },
        {
          label: "Học tất cả từ trong bộ (Cram)",
          icon: "zap",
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
      title: "Đặt mục tiêu số từ mới mỗi ngày",
      icon: "settings",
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
      showToast(stage === "all" ? "Chưa có từ nào trong lịch ôn. Hãy học từ mới trước nhé!" : `Nhóm "${STAGE_LABELS[stage]}" chưa có từ nào!`, "info");
      return;
    }
    if (summary.due_count > 0) {
      startTrainer({ sourceType: "review", stage, reviewAll: false });
      return;
    }

    const remain = summary.due_time ? `còn ${formatCountdown(summary.due_time)}` : "chưa đến hạn";
    openModal({
      title: "Ôn tập sớm",
        icon: "clock",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.92rem;">
        ${stage === "all" ? "Hôm nay không còn từ nào đến hạn" : `Nhóm <strong>${STAGE_LABELS[stage]}</strong> chưa có từ đến hạn`} (${remain}).<br><br>
        Bạn có muốn ôn sớm <strong>${Math.min(summary.count, REVIEW_BATCH_SIZE)} từ dễ quên nhất</strong> không?
      </p>`,
      actions: [
        {
          label: `Ôn sớm ${Math.min(summary.count, REVIEW_BATCH_SIZE)} từ`,
          cls: "btn-primary",
          onClick: () => startTrainer({ sourceType: "review", stage, reviewAll: true })
        },
        { label: "Để sau", cls: "btn-outline" }
      ]
    });
  }

  function checkDueOnStartup() {
    const due = getReviewSummary().all.due_count;
    if (!due || isModalOpen()) return;
    openModal({
      title: "Ôn hôm nay",
      icon: "bell",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.92rem;">
        Bạn có <strong>${due} từ</strong> đến hạn ôn.${due > REVIEW_BATCH_SIZE ? ` Mỗi lượt ôn ${REVIEW_BATCH_SIZE} từ, bắt đầu từ những từ dễ quên nhất.` : ""}
      </p>`,
      actions: [
        { label: "Ôn ngay", icon: "bell", cls: "btn-amber", onClick: () => onClickReviewStage("all") },
        { label: "Để sau", cls: "btn-outline" }
      ]
    });
  }

  function openDictationModal() {
    const deckId = global.LexStorage.getState().active_deck_id;
    const learned = deckId ? global.LexSRS.getSessionWords(deckId, "learned").words : [];
    const today = learned.length ? global.LexSRS.getSessionWords(deckId, "today").words : [];
    const mistakes = getMistakes();
    if (!learned.length && !mistakes.length) {
      showToast("Hãy học vài từ trước rồi quay lại luyện nghe nhé!", "info");
      return;
    }
    const option = (label, icon, cls, words) => ({
      label: `${label} (${Math.min(words.length, REVIEW_BATCH_SIZE)} từ)`,
      icon,
      cls,
      onClick: () => startTrainer({ sourceType: "dictation", words })
    });
    openModal({
      title: "Nghe & gõ lại",
      icon: "headphones",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.9rem;">Nghe phát âm rồi gõ lại từ. Nghe lại bằng <code>Ctrl + Space</code>, gợi ý chữ cái bằng <code>Tab</code>. Bài này không làm thay đổi lịch ôn.</p>`,
      actions: [
        ...(today.length ? [option("Từ học gần nhất", "calendar", "btn-primary", today)] : []),
        ...(learned.length ? [option("Ngẫu nhiên từ đã học", "library", "btn-success", learned)] : []),
        ...(mistakes.length ? [option("Từ hay sai", "alert", "btn-amber", mistakes)] : []),
        { label: "Đóng", cls: "btn-outline" }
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
      title: "Ủng hộ tác giả — LexFlow",
      icon: "coffee",
      bodyHtml: `
        <p style="color:var(--text-muted);font-size:0.9rem;line-height:1.55;">
          Cảm ơn bạn đã sử dụng <strong>LexFlow</strong>! Nếu ứng dụng giúp ích cho việc học của bạn,
          bạn có thể mời tác giả <strong>Nguyễn Lê Anh Tuấn</strong> một ly cà phê nhé.
        </p>
        <div class="donate-box">
          <div class="donate-info">
            <span class="donate-label">${ico("wallet")}<span>Ví điện tử MOMO</span></span>
            <span class="donate-val">0835787489</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-copy-momo">${ico("copy")}<span>Copy</span></button>
        </div>
        <div class="donate-box">
          <div class="donate-info">
            <span class="donate-label">${ico("landmark")}<span>Ngân hàng MBbank</span></span>
            <span class="donate-val">240120076868</span>
          </div>
          <button type="button" class="btn btn-success btn-sm" id="btn-copy-mb">${ico("copy")}<span>Copy</span></button>
        </div>
        <p style="color:var(--text-muted);font-size:0.8rem;text-align:center;">
          Chúc bạn học tập thật tốt và bứt phá mục tiêu từ vựng!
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

  function openPersonalizeModal(initialTab = "appearance") {
    const startTab = typeof initialTab === "string" && ["appearance", "profile", "study"].includes(initialTab)
      ? initialTab
      : "appearance";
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
      { id: "custom", name: "Tự chọn", dot: "conic-gradient(#3b82f6, #ec4899, #22c55e, #f59e0b, #3b82f6)" }
    ];
    const accents = ["#3b82f6", "#22c55e", "#f59e0b", "#ec4899", "#a855f7", "#06b6d4"];

    openModal({
      title: "Cài đặt & Cá nhân hóa",
      icon: "settings",
      wide: true,
      inlineActions: true,
      bodyHtml: `
        <div class="modal-tabs" id="ps-modal-tabs" role="tablist">
          <button type="button" class="modal-tab-btn ${startTab === "appearance" ? "active" : ""}" data-pstab="appearance">${ico("palette")}<span>Giao diện</span></button>
          <button type="button" class="modal-tab-btn ${startTab === "profile" ? "active" : ""}" data-pstab="profile">${ico("image")}<span>Hình nền &amp; Hồ sơ</span></button>
          <button type="button" class="modal-tab-btn ${startTab === "study" ? "active" : ""}" data-pstab="study">${ico("headphones")}<span>Học &amp; Âm thanh</span></button>
        </div>
        <div style="display:flex;flex-direction:column;gap:12px;max-height:58vh;overflow-y:auto;padding-right:4px;margin-top:4px;">
          <!-- Tab 1: Giao diện -->
          <div id="ps-pane-appearance" class="ps-tab-pane ${startTab === "appearance" ? "" : "hidden"}" style="display:flex;flex-direction:column;gap:12px;">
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
                  <option value="glass" ${(s.surfaceStyle || "glass") === "glass" ? "selected" : ""}>Kính mờ (Frosted Glass)</option>
                  <option value="solid" ${s.surfaceStyle === "solid" ? "selected" : ""}>Nền đặc (Solid)</option>
                </select>
              </div>
              <div class="field-group">
                <label>Độ mờ kính khung (<span id="ps-ui-blur-val">${Number(s.uiBlur ?? 16)}px</span>)</label>
                <input id="ps-ui-blur" type="range" min="0" max="32" value="${Number(s.uiBlur ?? 16)}" ${s.surfaceStyle === "solid" ? "disabled" : ""} />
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
          </div>

          <!-- Tab 2: Hình nền & Hồ sơ -->
          <div id="ps-pane-profile" class="ps-tab-pane ${startTab === "profile" ? "" : "hidden"}" style="display:flex;flex-direction:column;gap:12px;">
            <div class="field-group">
              <label>Ảnh nền cá nhân (Wallpaper)</label>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <button type="button" id="ps-bg-pick" class="btn btn-outline btn-sm">${ico("image")}<span>Chọn ảnh từ máy</span></button>
                <button type="button" id="ps-bg-clear" class="btn btn-outline btn-sm">${ico("trash")}<span>Xóa ảnh nền</span></button>
                <input id="ps-bg-file" type="file" accept="image/*" class="hidden" />
              </div>
              <div class="form-grid" style="grid-template-columns:1fr 1fr;margin-top:8px;">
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
                <label>Tên của bạn</label>
                <input id="ps-name" type="text" class="text-input" value="${escapeHtml(s.userName || "")}" placeholder="vd: Tuấn" />
              </div>
              <div class="field-group">
                <label>Châm ngôn động lực</label>
                <input id="ps-motto" type="text" class="text-input" value="${escapeHtml(s.motto || "")}" placeholder="vd: 1% better every day" />
              </div>
            </div>
          </div>

          <!-- Tab 3: Học & Âm thanh -->
          <div id="ps-pane-study" class="ps-tab-pane ${startTab === "study" ? "" : "hidden"}" style="display:flex;flex-direction:column;gap:12px;">
            <div class="form-grid" style="grid-template-columns:1fr 1fr;">
              <div class="field-group">
                <label>Giọng đọc phát âm</label>
                <select id="ps-tts-lang" class="select-input">
                  <option value="en-US" ${s.ttsLang === "en-US" ? "selected" : ""}>Tiếng Anh (US)</option>
                  <option value="en-GB" ${s.ttsLang === "en-GB" ? "selected" : ""}>Tiếng Anh (UK)</option>
                </select>
              </div>
              <div class="field-group">
                <label>Tốc độ đọc: <span id="ps-tts-rate-val">${s.ttsRate ?? 0.95}x</span></label>
                <input id="ps-tts-rate" type="range" min="65" max="125" value="${Math.round((s.ttsRate ?? 0.95) * 100)}" />
              </div>
            </div>

            <div class="field-group">
              <label>Tốc độ chuyển câu sau khi trả lời</label>
              <select id="ps-autonext" class="select-input">
                <option value="fast" ${s.autoNextSpeed === "fast" ? "selected" : ""}>Nhanh (0.45s)</option>
                <option value="normal" ${s.autoNextSpeed === "normal" ? "selected" : ""}>Vừa (0.95s)</option>
                <option value="slow" ${s.autoNextSpeed === "slow" ? "selected" : ""}>Chậm (1.8s)</option>
                <option value="manual" ${s.autoNextSpeed === "manual" ? "selected" : ""}>Thủ công (Tự bấm Enter/Space)</option>
              </select>
            </div>

            <div class="field-group">
              <label>Mức nhớ mục tiêu (FSRS): <span id="ps-retention-val">${Math.round((s.fsrsRetention || 0.9) * 100)}%</span></label>
              <input id="ps-retention" type="range" min="80" max="95" value="${Math.round((s.fsrsRetention || 0.9) * 100)}" />
              <small style="color:var(--text-muted);">Cao hơn: nhớ chắc hơn nhưng phải ôn nhiều hơn. Chỉ áp dụng cho từ đã qua mốc 7 ngày.</small>
            </div>

            <div class="setup-config-box" style="display:flex;flex-direction:column;gap:10px;">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.88rem;font-weight:600;">
                <input id="ps-autospeak" type="checkbox" ${s.autoSpeak ? "checked" : ""} /> Tự đọc từ một lần ở mỗi bước học
              </label>
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.88rem;font-weight:600;">
                <input id="ps-sfx" type="checkbox" ${s.soundFx ? "checked" : ""} /> Âm thanh phản hồi (Đúng / Sai)
              </label>
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.88rem;font-weight:600;">
                <input id="ps-skip-fc" type="checkbox" ${s.skipFlashcard ? "checked" : ""} /> Tự động bỏ qua Flashcard (vào thẳng Trắc nghiệm)
              </label>
            </div>
          </div>
        </div>`,
      actions: [
        {
          label: "Lưu cài đặt cá nhân",
          icon: "save",
          cls: "btn-primary",
          onClick: () => {
            global.LexStorage.saveState(true);
            showToast("Đã lưu thiết lập cá nhân hóa!", "success");
          }
        },
        {
          label: "Khôi phục mặc định",
          icon: "refresh",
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
      document.querySelectorAll("#ps-modal-tabs .modal-tab-btn").forEach((tb) => {
        tb.onclick = () => {
          const target = tb.dataset.pstab;
          document.querySelectorAll("#ps-modal-tabs .modal-tab-btn").forEach((x) => {
            x.classList.toggle("active", x.dataset.pstab === target);
          });
          document.querySelectorAll(".ps-tab-pane").forEach((p) => {
            p.classList.toggle("hidden", p.id !== `ps-pane-${target}`);
          });
        };
      });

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
      if (startTab === "profile") $("ps-name").focus();
      $("ps-name").oninput = (e) => updateLive({ userName: e.target.value });
      $("ps-motto").oninput = (e) => updateLive({ motto: e.target.value });
      $("ps-font").onchange = (e) => updateLive({ fontFamily: e.target.value });
      $("ps-scale").onchange = (e) => updateLive({ cardScale: e.target.value });
      $("ps-tts-lang").onchange = (e) => updateLive({ ttsLang: e.target.value });
      $("ps-autonext").onchange = (e) => updateLive({ autoNextSpeed: e.target.value });
      $("ps-autospeak").onchange = (e) => updateLive({ autoSpeak: e.target.checked });
      $("ps-sfx").onchange = (e) => updateLive({ soundFx: e.target.checked });
      if ($("ps-skip-fc")) $("ps-skip-fc").onchange = (e) => updateLive({ skipFlashcard: e.target.checked });

      $("ps-retention").oninput = (e) => {
        $("ps-retention-val").textContent = `${e.target.value}%`;
        updateLive({ fsrsRetention: Number(e.target.value) / 100 });
      };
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
      const mediaCount = await global.LexParsers.storeWordMedia(deckId, words);
      global.LexSRS.refreshCardContent(words);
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
      const mediaNote = mediaCount ? ` (kèm ${mediaCount} file âm thanh/ảnh)` : "";
      showToast(`Đã nạp ${words.length} từ${mediaNote} vào bộ "${deckId}"!`, "success");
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
    if (btn) {
      btn.innerHTML = cnt > 0 ? `${ico("alert")}<span>Câu sai (${cnt})</span>` : `${ico("alert")}<span>Câu sai (0)</span>`;
      btn.disabled = cnt === 0;
      btn.classList.toggle("has-mistake", cnt > 0);
    }
    const rst = $("btn-quiz-reset-mistakes");
    if (rst) rst.disabled = cnt === 0;
  }

  function renderQuizDeckList() {
    const state = global.LexStorage.getState();
    const qDecks = state.quiz_decks || {};
    const names = Object.keys(qDecks);
    const selectedNames = names.filter((n) => qDecks[n].selected);
    const listEl = $("quiz-deck-list");
    if (!listEl) return;

    const searchWrap = $("quiz-deck-search-wrap");
    const searchInput = $("quiz-deck-search");
    if (searchWrap) {
      const showSearch = names.length >= 4;
      searchWrap.classList.toggle("hidden", !showSearch);
      if (!showSearch && quizDeckSearchQuery) {
        quizDeckSearchQuery = "";
        if (searchInput) searchInput.value = "";
      }
    }

    const hintEl = $("quiz-deck-hint");
    if (hintEl) hintEl.classList.toggle("hidden", names.length < 2);

    const countEl = $("quiz-deck-count");
    if (countEl) countEl.textContent = `${selectedNames.length}/${names.length} đã chọn`;

    const q = quizDeckSearchQuery;
    const filteredNames = q
      ? names.filter((n) => (qDecks[n].sourceName || n).toLowerCase().includes(q))
      : names;

    const selAllBtn = $("btn-quiz-select-all");
    const clrAllBtn = $("btn-quiz-clear-all");
    if (selAllBtn) selAllBtn.disabled = !filteredNames.length || filteredNames.every((n) => qDecks[n].selected);
    if (clrAllBtn) clrAllBtn.disabled = !filteredNames.length || filteredNames.every((n) => !qDecks[n].selected);

    listEl.innerHTML = "";
    if (!names.length) {
      listEl.innerHTML = `<div class="deck-mgr-empty">Chưa có bộ đề nào. Bấm "Mở file đề" bên dưới để nạp.</div>`;
      return;
    }
    if (!filteredNames.length) {
      listEl.innerHTML = `<div class="deck-mgr-empty">Không tìm thấy bộ đề phù hợp.</div>`;
      return;
    }

    filteredNames.forEach((name) => {
      const d = qDecks[name];
      const displayName = d.sourceName || name;
      const count = (d.items || []).length;
      const row = document.createElement("div");
      row.className = `deck-mgr-row${d.selected ? " selected" : ""}`;
      row.innerHTML = `
        <input type="checkbox" class="deck-mgr-cb" ${d.selected ? "checked" : ""} title="Tích để trộn bộ đề này" />
        <button type="button" class="deck-mgr-main" title="Bấm để chọn học riêng bộ đề này">
          <span class="deck-mgr-name">${escapeHtml(displayName)}</span>
          <span class="deck-mgr-sub">${count} câu</span>
        </button>
        <div class="deck-mgr-actions">
          <button type="button" class="deck-mgr-act act-edit" title="Sửa / Thêm câu hỏi">${ico("edit")}</button>
          <button type="button" class="deck-mgr-act act-relink" title="Chọn lại file gốc">${ico("link")}</button>
          <button type="button" class="deck-mgr-act danger act-del" title="Xóa bộ đề">${ico("trash")}</button>
        </div>
      `;
      const cb = row.querySelector(".deck-mgr-cb");
      cb.onchange = () => {
        d.selected = cb.checked;
        global.LexStorage.saveState(true);
        renderQuizDeckList();
        rebuildCombinedQuizPool();
      };
      row.querySelector(".deck-mgr-main").onclick = () => {
        names.forEach((k) => { qDecks[k].selected = k === name; });
        global.LexStorage.saveState(true);
        renderQuizDeckList();
        rebuildCombinedQuizPool();
        closeAllPopovers();
      };
      row.querySelector(".act-edit").onclick = (e) => {
        e.stopPropagation();
        quizEditorDeckName = name;
        closeAllPopovers();
        toggleQuizEditor(true);
      };
      row.querySelector(".act-relink").onclick = (e) => {
        e.stopPropagation();
        closeAllPopovers();
        relinkDeckFromPicker("quiz", name);
      };
      row.querySelector(".act-del").onclick = (e) => {
        e.stopPropagation();
        deleteDeckByKind("quiz", name);
      };
      listEl.appendChild(row);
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

    const allNames = Object.keys(qDecks);
    if ($("quiz-empty-hint")) $("quiz-empty-hint").classList.toggle("hidden", allNames.length > 0);
    if ($("btn-quiz-relink")) $("btn-quiz-relink").disabled = selectedNames.length === 0;
    if ($("btn-quiz-delete")) $("btn-quiz-delete").disabled = selectedNames.length === 0;

    const pickerLabel = $("quiz-picker-label");
    const pickerBtn = $("btn-quiz-deck-picker");
    const summaryEl = $("quiz-setup-summary");
    let pickerText = "Chưa có bộ đề";
    if (allNames.length && !selectedNames.length) {
      pickerText = `Chọn bộ đề (0/${allNames.length})`;
    } else if (selectedNames.length === 1) {
      pickerText = qDecks[selectedNames[0]].sourceName || selectedNames[0];
    } else if (selectedNames.length > 1) {
      pickerText = `Đang trộn ${selectedNames.length}/${allNames.length} bộ đề`;
    }
    if (pickerLabel) pickerLabel.textContent = pickerText;
    if (pickerBtn) pickerBtn.title = pickerText;

    if (!combined.length) {
      $("quiz-file-label").textContent = "0 câu";
      if (summaryEl) summaryEl.textContent = "";
      $("btn-quiz-start").disabled = true;
      return;
    }

    $("quiz-file-label").textContent = `${combined.length} câu`;
    if (summaryEl) {
      summaryEl.textContent = selectedNames.length === 1
        ? `${qDecks[selectedNames[0]].sourceName || selectedNames[0]} · ${combined.length} câu`
        : `Đang trộn ${selectedNames.length} file · ${combined.length} câu`;
    }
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
      $("quiz-timer-label").innerHTML = `${ico("clock")}<span>${left}s</span>`;
      bar.style.width = "100%";
      quizTimerId = setInterval(() => {
        left--;
        $("quiz-timer-label").innerHTML = `${ico("clock")}<span>${left}s</span>`;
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
        : `Hết giờ! Đáp án: ${ansLbl}. ${ansTxt}`;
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
    if (tot > 0) {
      global.LexSRS.appendSessionLog({
        type: "quiz",
        title: quizInMistakeMode ? "Luyện câu sai Trắc nghiệm" : "Làm bài Trắc nghiệm",
        isSrsOrMistake: Boolean(quizInMistakeMode),
        learned_new: 0,
        correct: quizCorrect,
        wrong: quizWrong,
        accuracy: acc,
        words: []
      });
    }
    renderStreakBadge();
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
    relDeckSearchQuery = "";
    if ($("rel-deck-search")) $("rel-deck-search").value = "";
    $("rel-play-area").classList.add("hidden");
    $("rel-completion-area").classList.add("hidden");
    $("rel-editor-drawer").classList.add("hidden");
    $("rel-setup-area").classList.remove("hidden");
    renderRelationsSetup();
  }

  function renderRelSrsBadges() {
    const summary = global.LexSRS.getRelReviewSummary(relMode);
    const totalDue = summary.all.due_count;
    ["all", ...REVIEW_STAGES].forEach((stage) => {
      const card = $(`rel-srs-card-${stage}`);
      const sub = $(`rel-srs-sub-${stage}`);
      const info = summary[stage];
      if (!card || !sub) return;
      card.classList.remove("due", "waiting");
      if (info.count === 0) {
        sub.textContent = "0";
        card.title = `${STAGE_LABELS[stage] || stage}: chưa có câu nào`;
      } else if (info.is_due) {
        card.classList.add("due");
        sub.innerHTML = `${ico("bell")}<span>${info.due_count}/${info.count}</span>`;
        card.title = `${info.due_count}/${info.count} câu cần ôn ngay`;
      } else if (info.due_time) {
        card.classList.add("waiting");
        sub.textContent = `${info.count} · ${formatCountdown(info.due_time)}`;
        card.title = `${info.count} câu · còn ${formatCountdown(info.due_time)}`;
      } else {
        sub.textContent = `${info.count}`;
        card.title = `${info.count} câu`;
      }
    });

    const mistakes = global.LexSRS.getRelMistakes(relMode);
    const mCard = $("rel-srs-card-mistake");
    const mSub = $("rel-srs-sub-mistake");
    if (mCard && mSub) {
      mCard.classList.toggle("mistake-has", mistakes.length > 0);
      mSub.textContent = mistakes.length > 0 ? `${mistakes.length} sai` : "0";
      mCard.title = `${mistakes.length} câu hay sai`;
    }

    const trig = $("btn-rel-srs");
    const badge = $("rel-srs-badge");
    if (trig && badge) {
      trig.classList.toggle("has-due", totalDue > 0);
      trig.classList.toggle("has-mistake", totalDue === 0 && mistakes.length > 0);
      if (totalDue > 0) {
        badge.textContent = String(totalDue);
        badge.classList.remove("hidden");
      } else if (mistakes.length > 0) {
        badge.textContent = String(mistakes.length);
        badge.classList.remove("hidden");
      } else {
        badge.classList.add("hidden");
      }
    }
    updateModeSwitcherBadges();
  }

  function renderRelationsSetup() {
    const isSyn = relMode === "synonym";
    $("btn-rel-mode-syn").className = `rel-mode-btn ${isSyn ? "active-syn" : ""}`;
    $("btn-rel-mode-ant").className = `rel-mode-btn ${!isSyn ? "active-ant" : ""}`;
    $("btn-rel-load").innerHTML = isSyn
      ? `${ico("folder")}<span>Chọn file Đồng nghĩa</span>`
      : `${ico("folder")}<span>Chọn file Trái nghĩa</span>`;
    if ($("rel-picker-open-text")) {
      $("rel-picker-open-text").textContent = isSyn
        ? "Mở file Đồng nghĩa (.csv/.xlsx)"
        : "Mở file Trái nghĩa (.csv/.xlsx)";
    }
    if ($("btn-rel-ai")) {
      $("btn-rel-ai").innerHTML = isSyn
        ? `${ico("sparkles")}<span>Tạo / Chuyển đề Đồng nghĩa bằng AI</span>`
        : `${ico("sparkles")}<span>Tạo / Chuyển đề Trái nghĩa bằng AI</span>`;
    }
    $("rel-bar-title").textContent = isSyn ? "Đồng nghĩa (Synonyms)" : "Trái nghĩa (Antonyms)";
    if ($("rel-mode-subtitle")) {
      $("rel-mode-subtitle").textContent = isSyn
        ? "Mỗi từ trên cùng 1 dòng đều được hỏi 1 lần; nhiễu lấy từ các dòng khác."
        : "Mỗi từ ngoài cột 1 đều được hỏi; đáp án nhiễu lấy từ cột 1.";
    }

    if ($("rel-guide-box")) {
      $("rel-guide-box").innerHTML = isSyn
        ? `<strong><span class="rel-dot" style="color:var(--green-text);"></span>Quy tắc Đồng nghĩa (.csv / .xlsx):</strong> Mỗi dòng gồm các từ đồng nghĩa với nhau (vd: <code>happy, joyful, cheerful, glad</code>). Hệ thống tách <strong>mỗi từ trên dòng thành 1 câu hỏi riêng</strong> để không bỏ sót từ nào; 3 đáp án nhiễu lấy ngẫu nhiên từ <strong>3 dòng khác nhau</strong>.`
        : `<strong><span class="rel-dot" style="color:var(--red-text);"></span>Quy tắc Trái nghĩa (.csv / .xlsx):</strong> Cột 1 là từ gốc, các cột sau là các từ trái nghĩa (vd: <code>hot, cold, freezing, chilly</code>). Hệ thống hỏi <strong>từng từ ở các cột sau (khác cột 1)</strong> để tìm từ trái nghĩa ở cột 1; 3 đáp án nhiễu lấy ngẫu nhiên từ <strong>cột 1 của các dòng khác</strong>.`;
    }

    renderRelPromptBox();

    const state = global.LexStorage.getState();
    const store = state[getRelDeckStoreKey()] || {};
    const names = Object.keys(store);
    const selectedNames = names.filter((n) => store[n].selected);

    const relPickerLabel = $("rel-picker-label");
    const relPickerBtn = $("btn-rel-deck-picker");
    let relPickerText = isSyn ? "Chưa có file Đồng nghĩa" : "Chưa có file Trái nghĩa";
    if (names.length && !selectedNames.length) {
      relPickerText = `Chọn file (0/${names.length})`;
    } else if (selectedNames.length === 1) {
      relPickerText = store[selectedNames[0]].sourceName || selectedNames[0];
    } else if (selectedNames.length > 1) {
      relPickerText = `Đang gộp ${selectedNames.length}/${names.length} file`;
    }
    if (relPickerLabel) relPickerLabel.textContent = relPickerText;
    if (relPickerBtn) relPickerBtn.title = relPickerText;

    const relSearchWrap = $("rel-deck-search-wrap");
    const relSearchInput = $("rel-deck-search");
    if (relSearchWrap) {
      const showSearch = names.length >= 4;
      relSearchWrap.classList.toggle("hidden", !showSearch);
      if (!showSearch && relDeckSearchQuery) {
        relDeckSearchQuery = "";
        if (relSearchInput) relSearchInput.value = "";
      }
    }
    const relHintEl = $("rel-deck-hint");
    if (relHintEl) relHintEl.classList.toggle("hidden", names.length < 2);
    const relCountEl = $("rel-deck-count");
    if (relCountEl) relCountEl.textContent = `${selectedNames.length}/${names.length} đã chọn`;

    const rq = relDeckSearchQuery;
    const filteredNames = rq
      ? names.filter((n) => (store[n].sourceName || n).toLowerCase().includes(rq))
      : names;

    const relSelAllBtn = $("btn-rel-select-all");
    const relClrAllBtn = $("btn-rel-clear-all");
    if (relSelAllBtn) relSelAllBtn.disabled = !filteredNames.length || filteredNames.every((n) => store[n].selected);
    if (relClrAllBtn) relClrAllBtn.disabled = !filteredNames.length || filteredNames.every((n) => !store[n].selected);

    const listEl = $("rel-deck-list");
    if (listEl) {
      listEl.innerHTML = "";
      if (!names.length) {
        listEl.innerHTML = `<div class="deck-mgr-empty">Chưa có file ${isSyn ? "Đồng nghĩa" : "Trái nghĩa"} nào. Bấm "Mở file" bên dưới để nạp.</div>`;
      } else if (!filteredNames.length) {
        listEl.innerHTML = `<div class="deck-mgr-empty">Không tìm thấy file phù hợp.</div>`;
      } else {
        filteredNames.forEach((name) => {
          const d = store[name];
          const displayName = d.sourceName || name;
          const rows = d.items || [];
          const exp = global.LexSRS.expandRelationRows(rows, relMode);
          const fStats = global.LexSRS.getRelStats(relMode, exp);
          const row = document.createElement("div");
          row.className = `deck-mgr-row${d.selected ? " selected" : ""}`;
          row.innerHTML = `
            <input type="checkbox" class="deck-mgr-cb" ${d.selected ? "checked" : ""} title="Tích để gộp file này" />
            <button type="button" class="deck-mgr-main" title="Bấm để chọn học riêng file này">
              <span class="deck-mgr-name">${escapeHtml(displayName)}</span>
              <span class="deck-mgr-sub">${rows.length} dòng · ${fStats.learned}/${fStats.total} câu (${fStats.percent}%)</span>
            </button>
            <div class="deck-mgr-actions">
              <button type="button" class="deck-mgr-act act-edit" title="Sửa / Thêm từ">${ico("edit")}</button>
              <button type="button" class="deck-mgr-act act-relink" title="Chọn lại file gốc">${ico("link")}</button>
              <button type="button" class="deck-mgr-act danger act-del" title="Xóa file">${ico("trash")}</button>
            </div>
          `;
          const cb = row.querySelector(".deck-mgr-cb");
          cb.onchange = () => {
            d.selected = cb.checked;
            global.LexStorage.saveState(true);
            renderRelationsSetup();
          };
          row.querySelector(".deck-mgr-main").onclick = () => {
            names.forEach((k) => { store[k].selected = k === name; });
            global.LexStorage.saveState(true);
            renderRelationsSetup();
            closeAllPopovers();
          };
          row.querySelector(".act-edit").onclick = (e) => {
            e.stopPropagation();
            relEditorDeckName = name;
            closeAllPopovers();
            toggleRelEditor(true);
          };
          row.querySelector(".act-relink").onclick = (e) => {
            e.stopPropagation();
            closeAllPopovers();
            relinkDeckFromPicker(relMode, name);
          };
          row.querySelector(".act-del").onclick = (e) => {
            e.stopPropagation();
            deleteDeckByKind(relMode, name);
          };
          listEl.appendChild(row);
        });
      }
    }

    // Build selected rows & expanded question items
    const combined = [];
    selectedNames.forEach((n) => {
      (store[n].items || []).forEach((item) => combined.push(item));
    });
    relRowsPool = combined;
    relItemsPool = global.LexSRS.expandRelationRows(combined, relMode);

    const stats = global.LexSRS.getRelStats(relMode, relItemsPool);
    const rProgPill = $("rel-prog-pill");
    rProgPill.textContent = `${stats.learned}/${stats.total} (${stats.percent}%)`;
    rProgPill.title = `Tiến độ đã học: ${stats.learned}/${stats.total} câu (${stats.percent}%)`;
    const rTodayPill = $("rel-today-pill");
    rTodayPill.innerHTML = `${ico("target")}<span>${stats.today_learned}/${stats.daily_limit}</span>`;
    rTodayPill.title = `Hôm nay đã học: ${stats.today_learned}/${stats.daily_limit} câu`;
    $("btn-rel-limit").innerHTML = `${ico("settings")}<span>${stats.daily_limit} câu/ngày</span>`;
    $("btn-rel-review").disabled = stats.learned === 0;
    $("btn-rel-extra").disabled = relItemsPool.length === 0;

    // Resume banner if an in-progress session exists
    const savedSess = global.LexSRS.getRelActiveSession(relMode);
    const resumeBanner = $("rel-resume-banner");
    if (savedSess && Array.isArray(savedSess.queue) && savedSess.queue.length > 0) {
      resumeBanner.classList.remove("hidden");
      $("rel-resume-text").textContent =
        `Có phiên đang học dở (${savedSess.title || ""}) — Còn ${savedSess.queue.length}/${savedSess.totalSession} câu (✔ ${savedSess.correct || 0} · ✘ ${savedSess.wrong || 0})`;
    } else {
      resumeBanner.classList.add("hidden");
    }

    renderRelSrsBadges();

    if ($("btn-rel-relink")) $("btn-rel-relink").disabled = selectedNames.length === 0;
    if ($("btn-rel-delete")) $("btn-rel-delete").disabled = selectedNames.length === 0;

    if (!relItemsPool.length) {
      $("rel-file-label").textContent = isSyn ? "Chưa chọn file đồng nghĩa" : "Chưa chọn file trái nghĩa";
      $("rel-daily-info").textContent = "Nạp file .csv hoặc .xlsx để bắt đầu học theo mục tiêu ngày.";
      $("btn-rel-start").disabled = true;
      $("btn-rel-cram").disabled = true;
    } else {
      const prefix = selectedNames.length === 1 ? selectedNames[0] : `Đang gộp ${selectedNames.length} file`;
      $("rel-file-label").textContent = `${prefix} (${combined.length} dòng → ${relItemsPool.length} câu hỏi)`;
      const dailyInfo = global.LexSRS.getRelSessionItems(relMode, relItemsPool, "daily", false);
      if (dailyInfo.status === "QUOTA_REACHED") {
        $("rel-daily-info").textContent = `Đã đạt chỉ tiêu hôm nay (${stats.today_learned}/${stats.daily_limit} câu). Nhấn "Học tiếp" để học thêm!`;
        $("btn-rel-start").innerHTML = `${ico("plus")}<span>Học tiếp ${stats.daily_limit} câu mới</span>`;
      } else if (dailyInfo.status === "ALL_COMPLETED") {
        $("rel-daily-info").textContent = `Đã học hết toàn bộ ${stats.total} câu! Bạn có thể ôn SRS hoặc Luyện tất cả.`;
        $("btn-rel-start").innerHTML = `${ico("repeat")}<span>Ôn lại câu đã học</span>`;
      } else {
        $("rel-daily-info").textContent = `Chỉ tiêu còn lại hôm nay: ${dailyInfo.items.length} câu mới (còn tổng ${stats.remaining} câu chưa học).`;
        $("btn-rel-start").innerHTML = `${ico("play")}<span>Học ${dailyInfo.items.length} câu hôm nay</span>`;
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
        title: "Không tìm thấy file nguồn của phiên học dở",
      icon: "alert",
        bodyHtml: `
          <p style="color:var(--text-muted);font-size:0.92rem;line-height:1.55;">
            Phiên đang học dở: <strong>${escapeHtml(saved.title || "Đồng / Trái nghĩa")}</strong><br><br>
            <span style="color:#fca5a5;">Không còn file nguồn nào trong danh sách (file có thể đã bị xóa hoặc mất đường dẫn).</span><br><br>
            Bạn có thể <strong>chọn lại file nguồn</strong> để tiếp tục phiên học dở, hoặc <strong>xóa bỏ</strong> phiên học dở này.
          </p>`,
        actions: [
          {
            label: "Chọn lại đường dẫn / file",
          icon: "folder",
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
            label: "Xóa phiên học dở",
          icon: "trash",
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
      // Phiên lưu từ bản cũ còn mang tên mốc 30min/1day/...
      relStage = resumeSession.stage ? (STAGE_LABELS[resumeSession.stage] ? resumeSession.stage : "all") : null;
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
        const items = global.LexSRS.getRelStageItems(relMode, stage, !reviewAll).slice(0, REVIEW_BATCH_SIZE);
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
          showToast("Bạn đã học hết tất cả câu trong file!", "success");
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
    $("rel-score-label").innerHTML = `${ico("check", "ico-green")}<span>${relCorrect}</span><span class="stat-sep">·</span>${ico("x", "ico-red")}<span>${relWrong}</span>`;

    const tag = $("rel-mode-tag");
    if (relMode === "synonym") {
      tag.className = "rel-tag syn";
      tag.innerHTML = `<span class="rel-dot"></span><span>Tìm từ ĐỒNG NGHĨA với:</span>`;
    } else {
      tag.className = "rel-tag ant";
      tag.innerHTML = `<span class="rel-dot"></span><span>Tìm từ TRÁI NGHĨA với:</span>`;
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
    renderStreakBadge();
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
          global.LexSRS.gradeRelReviewItem(relMode, item, RATING.GOOD);
        }
      } else if (relSourceType === "daily" && (relStudyMode === "daily" || relStudyMode === "all")) {
        global.LexSRS.markRelLearned(relMode, item);
        global.LexSRS.addRelItemsToReview(relMode, [item], relFailedKeys.has(item.key) ? RATING.AGAIN : RATING.GOOD);
      }
    } else {
      relWrong++;
      const firstMiss = !relFailedKeys.has(item.key);
      relFailedKeys.add(item.key);
      $("rel-result-line").textContent = `✘ Sai rồi → Đáp án: ${relCurrent.ansWord}  (Enter / Space để tiếp tục)`;
      $("rel-result-line").className = "feedback-line err";
      speakEnglish(relCurrent.ansWord, null, false);

      global.LexSRS.addRelMistake(relMode, item);
      if (relSourceType === "review" && firstMiss) {
        global.LexSRS.gradeRelReviewItem(relMode, item, RATING.AGAIN);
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
    $("rel-score-label").innerHTML = `${ico("check", "ico-green")}<span>${relCorrect}</span><span class="stat-sep">·</span>${ico("x", "ico-red")}<span>${relWrong}</span>`;
    if (relMode === "synonym") {
      $("rel-group-note").textContent = `Nhóm đồng nghĩa: ${relCurrent.groupWords.join(", ")}`;
    } else {
      $("rel-group-note").textContent = `Trái nghĩa của "${relCurrent.raw.base}": ${relCurrent.raw.groupWords.slice(1).join(", ")}`;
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
        isSrsOrMistake: relSourceType === "review" || relSourceType === "mistake",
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
      `Hôm nay: ${stats.today_learned}/${stats.daily_limit} câu mới · Tiến độ: ${stats.learned}/${stats.total} câu (${stats.percent}%).\n` +
      `Các câu học đúng đã được đưa vào chu trình SRS riêng của ${modeTitle}.`;

    const actBox = $("rel-comp-actions");
    actBox.innerHTML = "";

    const relDueLeft = global.LexSRS.getRelReviewSummary(relMode).all.due_count;
    if (relDueLeft > 0) {
      const btnDue = document.createElement("button");
      btnDue.className = "btn btn-amber btn-lg";
      btnDue.innerHTML = `${ico("bell")}<span>Ôn hôm nay: còn ${relDueLeft} câu đến hạn</span>`;
      btnDue.onclick = () => onClickRelReviewStage("all");
      actBox.appendChild(btnDue);
    }

    if (relItemsPool.length) {
      const btnExtra = document.createElement("button");
      btnExtra.className = "btn btn-primary btn-lg";
      btnExtra.innerHTML = `${ico("plus")}<span>Học tiếp ${stats.daily_limit} câu mới tiếp theo</span>`;
      btnExtra.onclick = () => startRelationSession({ sourceType: "daily", studyMode: "daily", extraBatch: true });
      actBox.appendChild(btnExtra);

      if (stats.today_learned > 0) {
        const btnToday = document.createElement("button");
        btnToday.className = "btn btn-outline";
        btnToday.innerHTML = `${ico("repeat")}<span>Ôn lại ${stats.today_learned} câu đã học hôm nay</span>`;
        btnToday.onclick = () => startRelationSession({ sourceType: "daily", studyMode: "today" });
        actBox.appendChild(btnToday);
      }
    }

    const btnSave = document.createElement("button");
    btnSave.className = "btn btn-success";
    btnSave.innerHTML = `${ico("save")}<span>Lưu file Log ngay (.json)</span>`;
    btnSave.onclick = handleSaveLogClick;
    actBox.appendChild(btnSave);

    const btnBack = document.createElement("button");
    btnBack.className = "btn btn-outline";
    btnBack.innerHTML = `${ico("undo")}<span>Quay lại bảng điều khiển</span>`;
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
      title: "Đã đạt mục tiêu hôm nay!",
      icon: "award",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.92rem;">
        Chế độ: <strong>${relMode === "synonym" ? "Đồng nghĩa" : "Trái nghĩa"}</strong><br>
        Hôm nay bạn đã hoàn thành <strong>${stats.today_learned}/${stats.daily_limit}</strong> câu mới.<br>
        Tổng tiến độ: <strong>${stats.learned}/${stats.total} câu (${stats.percent}%)</strong>.
      </p>`,
      actions: [
        {
          label: `Học tiếp ${stats.daily_limit} câu mới tiếp theo`,
          icon: "plus",
          cls: "btn-primary",
          onClick: () => startRelationSession({ sourceType: "daily", studyMode: "daily", extraBatch: true })
        },
        ...(stats.today_learned > 0
          ? [{
              label: `Ôn lại ${stats.today_learned} câu hôm nay`,
          icon: "repeat",
              cls: "btn-outline",
              onClick: () => startRelationSession({ sourceType: "daily", studyMode: "today" })
            }]
          : []),
        {
          label: `Ôn toàn bộ ${stats.learned} câu đã học`,
          icon: "library",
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
      title: "Ôn tập Đồng / Trái nghĩa đã học",
      icon: "repeat",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.9rem;">Chọn phạm vi câu muốn ôn lại:</p>`,
      actions: [
        ...(todayInfo.items.length > 0
          ? [{
              label: `Ôn ${todayInfo.items.length} câu học gần nhất`,
          icon: "calendar",
              cls: "btn-primary",
              onClick: () => startRelationSession({ sourceType: "daily", studyMode: "today" })
            }]
          : []),
        {
          label: `Ôn toàn bộ ${stats.learned} câu đã học`,
          icon: "library",
          cls: "btn-success",
          onClick: () => startRelationSession({ sourceType: "daily", studyMode: "learned" })
        },
        {
          label: "Luyện tất cả câu trong file",
          icon: "zap",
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
      title: "Đặt số câu mới mỗi ngày (Đồng / Trái nghĩa)",
      icon: "settings",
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
      showToast(stage === "all" ? "Chưa có câu nào trong lịch ôn. Hãy luyện câu mới trước nhé!" : `Nhóm "${STAGE_LABELS[stage]}" chưa có câu nào!`, "info");
      return;
    }
    if (summary.due_count > 0) {
      startRelationSession({ sourceType: "review", stage, reviewAll: false });
      return;
    }
    const remain = summary.due_time ? `còn ${formatCountdown(summary.due_time)}` : "chưa đến hạn";
    openModal({
      title: "Ôn tập sớm",
        icon: "clock",
      bodyHtml: `<p style="color:var(--text-muted);font-size:0.92rem;">
        ${stage === "all" ? "Hôm nay không còn câu nào đến hạn" : `Nhóm <strong>${STAGE_LABELS[stage]}</strong> chưa có câu đến hạn`} (${remain}).<br><br>
        Bạn có muốn ôn sớm <strong>${Math.min(summary.count, REVIEW_BATCH_SIZE)} câu dễ quên nhất</strong> không?
      </p>`,
      actions: [
        {
          label: `Ôn sớm ${Math.min(summary.count, REVIEW_BATCH_SIZE)} câu`,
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
    $("re-editor-title").innerHTML = isSyn
      ? `${ico("edit")}<span>Tạo file &amp; Thêm nhóm Đồng nghĩa</span>`
      : `${ico("edit")}<span>Tạo file &amp; Thêm từ Trái nghĩa</span>`;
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

  // ── 12 English Tenses Grammar Module ──────────────────────
  let grammarSubView = "overview"; // overview | detail | practice | irregular
  let grammarGroupFilter = "all";
  let grammarSelectedTenseId = "present_simple";
  let grammarBuilderGroup = "past";
  let grammarBuilderAspect = "perfect_continuous";
  let grammarIrrMode = "all"; // all | common
  let grammarSession = null;

  let vocabPromptMode = "convert";
  let relPromptMode = "convert";

  const AI_PROMPTS = {
    vocab_convert: `Hãy chuyển toàn bộ từ vựng trong file Word / PDF / văn bản tôi gửi sang đúng định dạng CSV để nhập vào LexFlow Web.

QUY TẮC BẮT BUỘC:
1. Dòng đầu tiên (header) ghi chính xác:
Word,Type,Meaning,Example,Translate Example
2. Type ghi ngắn gọn từ loại (n, v, adj, adv, phr...).
3. Nếu ô nào có dấu phẩy (,), PHẢI bọc toàn bộ ô đó trong dấu ngoặc kép "...". Nếu bên trong có dấu ", nhân đôi thành "".
4. Không bỏ sót từ nào; nếu thiếu câu ví dụ thì tự bổ sung 1 câu ví dụ tự nhiên ngắn gọn kèm bản dịch tiếng Việt.
5. CHỈ trả về kết quả trong đúng 1 khung code \`\`\`csv ... \`\`\`, không giải thích thêm.

Ví dụ mẫu:
\`\`\`csv
Word,Type,Meaning,Example,Translate Example
resilient,adj,"kiên cường, mau hồi phục","She is very resilient after setbacks.","Cô ấy rất kiên cường sau những thất bại."
\`\`\``,

    vocab_generate: `Hãy tạo [SỐ TỪ: ví dụ 25] từ vựng tiếng Anh về chủ đề: [CHỦ ĐỀ / TRÌNH ĐỘ: ví dụ IELTS Environment Band 6.5–7.5 / Giao tiếp công sở / B1-B2].

QUY TẮC BẮT BUỘC:
1. Dòng đầu tiên (header) ghi chính xác:
Word,Type,Meaning,Example,Translate Example
2. Type ghi ngắn gọn từ loại (n, v, adj, adv, phr...).
3. Nghĩa tiếng Việt sát ngữ cảnh, tự nhiên; Example là câu thực tế kèm dịch tiếng Việt.
4. Ô nào có dấu phẩy (,), PHẢI bọc toàn bộ trong dấu ngoặc kép "...".
5. CHỈ trả về đúng 1 khung code \`\`\`csv ... \`\`\`, không thêm bình luận ngoài khung.

Ví dụ mẫu:
\`\`\`csv
Word,Type,Meaning,Example,Translate Example
mitigate,v,"giảm nhẹ, làm dịu bớt","Trees help mitigate urban heat.","Cây xanh giúp giảm nhẹ tình trạng nóng lên ở đô thị."
\`\`\``,

    rel_syn_convert: `Hãy chuyển toàn bộ danh sách TỪ ĐỒNG NGHĨA trong file Word / PDF / văn bản tôi gửi sang định dạng CSV để nhập vào tab "Đồng/Trái" của LexFlow Web.

QUY TẮC BẮT BUỘC:
1. Mỗi dòng là 1 nhóm từ ĐỒNG NGHĨA với nhau (3–5 từ cùng nghĩa, cùng từ loại), ngăn cách bằng dấu phẩy (,).
2. Không cần gõ nghĩa tiếng Việt hay giải thích. Chỉ ghi từ tiếng Anh.
3. Không lặp cùng 1 từ trên 2 dòng khác nhau (tránh gây nhầm đáp án khi trắc nghiệm).
4. CHỈ trả về kết quả trong đúng 1 khung code \`\`\`csv ... \`\`\`.

Ví dụ mẫu:
\`\`\`csv
happy,joyful,cheerful,glad
important,crucial,essential,vital
big,large,huge,enormous
\`\`\``,

    rel_syn_generate: `Hãy tạo [SỐ NHÓM: ví dụ 20] nhóm TỪ ĐỒNG NGHĨA tiếng Anh trình độ [TRÌNH ĐỘ: ví dụ B1 / B2 / IELTS 6.5–7.5] chủ đề [CHỦ ĐỀ: ví dụ học thuật / đời sống / đa dạng].

QUY TẮC BẮT BUỘC:
1. Mỗi dòng gồm 3–5 từ tiếng Anh đồng nghĩa trực tiếp với nhau (cùng từ loại), ngăn cách bằng dấu phẩy (,).
2. Không ghi nghĩa tiếng Việt hay số thứ tự dòng.
3. Đảm bảo các dòng khác nhau có nghĩa tách biệt rõ ràng để làm đáp án nhiễu chuẩn.
4. CHỈ trả về đúng 1 khung code \`\`\`csv ... \`\`\`.

Ví dụ mẫu:
\`\`\`csv
increase,rise,grow,surge
decrease,decline,drop,fall
\`\`\``,

    rel_ant_convert: `Hãy chuyển toàn bộ danh sách TỪ TRÁI NGHĨA trong file Word / PDF / văn bản tôi gửi sang định dạng CSV để nhập vào tab "Đồng/Trái" (chế độ Trái nghĩa) của LexFlow Web.

QUY TẮC BẮT BUỘC:
1. Cột 1 là TỪ GỐC, các cột sau (Cột 2, 3, 4...) là các từ TRÁI NGHĨA với cột 1, ngăn cách bằng dấu phẩy (,).
2. Chỉ ghi từ tiếng Anh, không ghi số thứ tự hay nghĩa tiếng Việt.
3. Mỗi dòng ít nhất 2 từ (nên có 2–4 từ trái nghĩa để luyện sâu).
4. CHỈ trả về kết quả trong đúng 1 khung code \`\`\`csv ... \`\`\`.

Ví dụ mẫu:
\`\`\`csv
hot,cold,freezing,chilly
fast,slow,sluggish
expand,shrink,contract,reduce
\`\`\``,

    rel_ant_generate: `Hãy tạo [SỐ NHÓM: ví dụ 20] nhóm TỪ TRÁI NGHĨA tiếng Anh trình độ [TRÌNH ĐỘ: ví dụ B1 / B2 / IELTS 6.5–7.5] chủ đề [CHỦ ĐỀ: ví dụ tính từ thông dụng / động từ học thuật].

QUY TẮC BẮT BUỘC:
1. Cột 1 là TỪ GỐC, các cột tiếp theo là 2–4 từ TRÁI NGHĨA trực tiếp (cùng từ loại), ngăn cách bằng dấu phẩy (,).
2. Không ghi số thứ tự hay nghĩa tiếng Việt.
3. Các từ ở Cột 1 nên khác nghĩa rõ ràng để làm đáp án nhiễu hợp lý.
4. CHỈ trả về đúng 1 khung code \`\`\`csv ... \`\`\`.

Ví dụ mẫu:
\`\`\`csv
optimistic,pessimistic,cynical,hopeless
temporary,permanent,lasting,eternal
\`\`\``,

    quiz_convert: `Hãy chuyển toàn bộ câu hỏi trắc nghiệm từ file Word / PDF / văn bản tôi gửi sang đúng định dạng CSV để nhập vào LexFlow Web.

QUY TẮC BẮT BUỘC:
1. Dòng đầu tiên (header) ghi chính xác:
Question,Answer,A,B,C,D
2. Cột thứ 2 (Answer) CHỈ ghi 1 chữ cái in hoa duy nhất: A, B, C hoặc D.
3. Nếu nội dung câu hỏi hoặc đáp án có dấu phẩy (,), PHẢI bọc toàn bộ ô đó trong dấu ngoặc kép "...". Nếu bên trong có dấu ", nhân đôi thành "".
4. Không bỏ sót câu nào, giữ nguyên nội dung gốc (chỉ sửa lỗi ngắt dòng do PDF).
5. CHỈ trả về kết quả trong đúng 1 khung code \`\`\`csv ... \`\`\`, không giải thích dài dòng bên ngoài.

Ví dụ mẫu:
\`\`\`csv
Question,Answer,A,B,C,D
"She ___ to school every day.",B,go,goes,going,went
"Yesterday, I ___ a good movie.",A,watched,watch,watches,watching
\`\`\``,

    quiz_generate: `Hãy tạo [SỐ CÂU: ví dụ 20] câu hỏi trắc nghiệm tiếng Anh về chủ đề: [CHỦ ĐỀ / TRÌNH ĐỘ: ví dụ 12 thì tiếng Anh cơ bản / TOEIC Part 5 / IELTS].

QUY TẮC BẮT BUỘC:
1. Dòng đầu tiên (header) ghi chính xác:
Question,Answer,A,B,C,D
2. Cột thứ 2 (Answer) CHỈ ghi 1 chữ cái in hoa: A, B, C hoặc D (phân bổ đều các đáp án).
3. Nếu ô nào có dấu phẩy (,), bọc ô đó trong dấu ngoặc kép "...".
4. Các đáp án nhiễu hợp lý, chỉ có 1 đáp án đúng duy nhất.
5. CHỈ trả về đúng 1 khung code \`\`\`csv ... \`\`\`, không thêm bình luận ngoài khung.

Ví dụ mẫu:
\`\`\`csv
Question,Answer,A,B,C,D
"By the time I arrived, she ___ already left.",C,has,have,had,was
\`\`\``,

    grammar_convert: `Hãy chuyển toàn bộ bài tập 12 thì tiếng Anh từ file Word / PDF / văn bản tôi gửi sang JSON array để nhập trực tiếp vào tab "12 Thì" của LexFlow Web.

QUY TẮC BẮT BUỘC:
1. CHỈ trả về đúng 1 mảng JSON hợp lệ trong khung \`\`\`json ... \`\`\`.
2. Mỗi câu bắt buộc có:
   - "tenseId": chỉ dùng 1 trong 12 mã sau:
     present_simple, present_continuous, present_perfect, present_perfect_continuous,
     past_simple, past_continuous, past_perfect, past_perfect_continuous,
     future_simple, future_continuous, future_perfect, future_perfect_continuous
   - "type": "identify" | "mcq" | "fill" | "error"
   - "explain": giải thích ngắn gọn bằng tiếng Việt (nêu dấu hiệu → thì → công thức)
   - "fullSentence": câu tiếng Anh hoàn chỉnh đúng ngữ pháp (nên có)
3. Mẫu cho đủ 4 dạng bài:
   - identify / mcq: { "tenseId": "past_perfect", "type": "mcq", "prompt": "Before she went to bed, she ___ (do) her homework.", "choices": ["did", "has done", "had done", "was doing"], "answerIndex": 2, "fullSentence": "Before she went to bed, she had done her homework.", "explain": "Hành động xảy ra trước một hành động quá khứ khác → had + V3." }
   - fill: { "tenseId": "past_simple", "type": "fill", "prompt": "I ___ (not / go) to school yesterday.", "answers": ["didn't go", "did not go"], "fullSentence": "I didn't go to school yesterday.", "explain": "Dấu hiệu 'yesterday' → didn't + V_inf." }
   - error: { "tenseId": "past_simple", "type": "error", "segments": [{"text":"Susie "},{"text":"goes","opt":"A"},{"text":" out "},{"text":"4 hours ago","opt":"B"},{"text":" and "},{"text":"hasn't returned","opt":"C"},{"text":" "},{"text":"yet","opt":"D"},{"text":"."}], "wrongOpt": "A", "correction": "goes → went", "fullSentence": "Susie went out 4 hours ago and hasn't returned yet.", "explain": "Có '4 hours ago' → phải chia Quá khứ đơn (went)." }`,

    grammar_generate: `Hãy tạo [SỐ CÂU: ví dụ 16] câu bài tập ôn luyện ngữ pháp tiếng Anh cho phạm vi: [NHÓM THÌ: ví dụ Tất cả 12 thì / Phân biệt Quá khứ đơn và Hiện tại hoàn thành], mức độ: [Cơ bản / Trung bình / Nâng cao].

Chia đều cả 4 dạng: identify (nhận diện thì), mcq (trắc nghiệm chia động từ), fill (gõ chia động từ), error (tìm lỗi sai).

QUY TẮC BẮT BUỘC:
1. CHỈ trả về đúng 1 mảng JSON hợp lệ trong khung \`\`\`json ... \`\`\`.
2. "tenseId" chỉ dùng 1 trong 12 mã:
   present_simple, present_continuous, present_perfect, present_perfect_continuous,
   past_simple, past_continuous, past_perfect, past_perfect_continuous,
   future_simple, future_continuous, future_perfect, future_perfect_continuous
3. Giải thích "explain" ngắn gọn bằng tiếng Việt (nêu rõ dấu hiệu nhận biết & công thức).
4. Dùng đúng cấu trúc mẫu:
   - identify / mcq: { "tenseId": "...", "type": "mcq", "prompt": "...", "choices": ["...","...","...","..."], "answerIndex": 0, "fullSentence": "...", "explain": "..." }
   - fill: { "tenseId": "...", "type": "fill", "prompt": "...", "answers": ["...", "..."], "fullSentence": "...", "explain": "..." }
   - error: { "tenseId": "...", "type": "error", "segments": [{"text":"..."},{"text":"...","opt":"A"},{"text":"...","opt":"B"},{"text":"...","opt":"C"},{"text":"...","opt":"D"}], "wrongOpt": "A", "correction": "... → ...", "fullSentence": "...", "explain": "..." }`
  };

  function stripCodeFences(raw) {
    let s = String(raw || "").trim();
    const fenced = s.match(/```(?:json|csv|txt|tsv)?\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) return fenced[1].trim();
    return s;
  }

  function renderVocabPromptBox(mode = vocabPromptMode) {
    vocabPromptMode = mode === "generate" ? "generate" : "convert";
    const pre = $("vocab-prompt-text");
    if (!pre) return;
    document.querySelectorAll("#vocab-prompt-tabs .grammar-chip-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.vprompt === vocabPromptMode);
    });
    pre.textContent = vocabPromptMode === "generate" ? AI_PROMPTS.vocab_generate : AI_PROMPTS.vocab_convert;
  }

  function renderRelPromptBox(mode = relPromptMode) {
    relPromptMode = mode === "generate" ? "generate" : "convert";
    const isSyn = relMode === "synonym";
    const summaryEl = $("rel-ai-summary");
    if (summaryEl) {
      summaryEl.innerHTML = isSyn
        ? `${ico("sparkles")}<span>Tạo / Chuyển đề Đồng nghĩa từ Word, PDF bằng AI (ChatGPT, Gemini)</span>`
        : `${ico("sparkles")}<span>Tạo / Chuyển đề Trái nghĩa từ Word, PDF bằng AI (ChatGPT, Gemini)</span>`;
    }
    const pre = $("rel-prompt-text");
    if (!pre) return;
    document.querySelectorAll("#rel-prompt-tabs .grammar-chip-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.rprompt === relPromptMode);
    });
    const key = isSyn
      ? (relPromptMode === "generate" ? "rel_syn_generate" : "rel_syn_convert")
      : (relPromptMode === "generate" ? "rel_ant_generate" : "rel_ant_convert");
    pre.textContent = AI_PROMPTS[key];
  }

  function openVocabPasteAiModal() {
    const today = new Date().toISOString().slice(0, 10);
    const state = global.LexStorage.getState();
    const activeId = state.active_deck_id;
    const activeDeck = activeId && state.decks ? state.decks[activeId] : null;
    openModal({
      title: "Tạo / Chuyển bộ từ vựng bằng AI",
      icon: "sparkles",
      wide: true,
      bodyHtml: `
        <details class="ai-prompt-box" style="margin-bottom:10px;">
          <summary>Xem &amp; sao chép Prompt mẫu cho ChatGPT / Gemini</summary>
          <div class="ai-prompt-body">
            <div id="ai-vocab-modal-tabs" class="grammar-chip-group" style="margin-bottom:8px;">
              <button type="button" class="grammar-chip-btn active" data-mvprompt="convert">${ico("file")}<span>Chuyển Word / PDF → CSV</span></button>
              <button type="button" class="grammar-chip-btn" data-mvprompt="generate">${ico("sparkles")}<span>Tạo bộ từ mới</span></button>
            </div>
            <pre id="ai-vocab-modal-pre" class="ai-prompt-pre" style="max-height:150px;"></pre>
            <button id="ai-vocab-modal-copy" type="button" class="btn btn-primary btn-sm">${ico("copy")}<span>Sao chép Prompt</span></button>
          </div>
        </details>
        <div class="form-grid" style="grid-template-columns:1fr 1fr;margin-bottom:10px;">
          <div class="field-group">
            <label for="ai-vocab-target">Lưu vào đâu?</label>
            <select id="ai-vocab-target" class="select-input">
              <option value="new">Tạo bộ từ mới</option>
              ${activeDeck ? `<option value="append">Thêm vào "${escapeHtml(activeDeck.name)}"</option>` : ""}
            </select>
          </div>
          <div class="field-group" id="ai-vocab-name-wrap">
            <label for="ai-vocab-deck-name">Tên bộ từ mới</label>
            <input id="ai-vocab-deck-name" type="text" class="text-input" value="tu_vung_ai_${today}.csv" />
          </div>
        </div>
        <textarea id="ai-vocab-csv-input" class="ai-paste-textarea" placeholder="Word,Type,Meaning,Example,Translate Example&#10;resilient,adj,&quot;kiên cường, mau hồi phục&quot;,&quot;She is very resilient.&quot;,&quot;Cô ấy rất kiên cường.&quot;"></textarea>
        <div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <label class="btn btn-outline btn-sm" style="cursor:pointer;">
            ${ico("folder")}<span>Hoặc chọn file .csv / .txt</span>
            <input id="ai-vocab-file-opt" type="file" accept=".csv,.txt,.tsv" class="hidden" />
          </label>
          <span style="font-size:0.78rem;color:var(--text-muted);">Hỗ trợ dán cả dấu \`\`\`csv ... \`\`\`</span>
        </div>`,
      actions: [
        {
          label: "Nhập bộ từ vựng",
          icon: "download",
          cls: "btn-primary",
          close: false,
          onClick: () => {
            const raw = $("ai-vocab-csv-input") ? $("ai-vocab-csv-input").value : "";
            const cleaned = stripCodeFences(raw);
            const rows = global.LexParsers.parseDelimitedText(cleaned);
            const words = global.LexParsers.rowsToVocabObjects(rows);
            if (!words.length) {
              showToast("Không đọc được từ vựng hợp lệ! Kiểm tra header Word,Type,Meaning,Example,Translate Example.", "warning");
              return;
            }
            const target = $("ai-vocab-target") ? $("ai-vocab-target").value : "new";
            const st = global.LexStorage.getState();
            if (!st.decks) st.decks = {};

            if (target === "append" && activeDeck) {
              const existing = new Set((activeDeck.words || []).map((w) => String(w.en || "").trim().toLowerCase()));
              let added = 0;
              words.forEach((w) => {
                const k = String(w.en || "").trim().toLowerCase();
                if (k && !existing.has(k)) {
                  activeDeck.words.push(w);
                  existing.add(k);
                  added++;
                }
              });
              global.LexStorage.saveState(true);
              renderDeckBar();
              renderVocabEditorTab();
              closeModal();
              showToast(`Đã thêm ${added} từ mới vào "${activeDeck.name}"!`, "success");
              return;
            }

            let deckName = ($("ai-vocab-deck-name") && $("ai-vocab-deck-name").value.trim()) || `tu_vung_ai_${today}.csv`;
            if (!/\.(csv|txt|tsv)$/i.test(deckName)) deckName += ".csv";
            st.decks[deckName] = {
              id: deckName,
              name: deckName,
              sourceName: deckName,
              sourceLastModified: Date.now(),
              words
            };
            st.active_deck_id = deckName;
            global.LexStorage.saveState(true);
            renderDeckBar();
            renderVocabEditorTab();
            startTrainer({ sourceType: "deck", deckId: deckName, studyMode: "daily" });
            closeModal();
            showToast(`Đã tạo bộ "${deckName}" với ${words.length} từ vựng!`, "success");
          }
        },
        { label: "Hủy", cls: "btn-outline" }
      ]
    });
    setTimeout(() => {
      const mPre = $("ai-vocab-modal-pre");
      const setMPrompt = (m) => {
        document.querySelectorAll("#ai-vocab-modal-tabs .grammar-chip-btn").forEach((b) => {
          b.classList.toggle("active", b.dataset.mvprompt === m);
        });
        if (mPre) mPre.textContent = m === "generate" ? AI_PROMPTS.vocab_generate : AI_PROMPTS.vocab_convert;
      };
      setMPrompt(vocabPromptMode);
      document.querySelectorAll("#ai-vocab-modal-tabs .grammar-chip-btn").forEach((b) => {
        b.onclick = () => setMPrompt(b.dataset.mvprompt);
      });
      if ($("ai-vocab-modal-copy")) {
        $("ai-vocab-modal-copy").onclick = () => copyTextToClipboard(mPre?.textContent || "", "Prompt Từ vựng");
      }
      const sel = $("ai-vocab-target");
      if (sel && $("ai-vocab-name-wrap")) {
        sel.onchange = () => {
          $("ai-vocab-name-wrap").style.opacity = sel.value === "append" ? "0.45" : "1";
          if ($("ai-vocab-deck-name")) $("ai-vocab-deck-name").disabled = sel.value === "append";
        };
      }
      const f = $("ai-vocab-file-opt");
      if (f) {
        f.onchange = async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          if ($("ai-vocab-csv-input")) $("ai-vocab-csv-input").value = await file.text();
          if ($("ai-vocab-deck-name")) $("ai-vocab-deck-name").value = file.name;
        };
      }
      $("ai-vocab-csv-input")?.focus();
    }, 10);
  }

  function openRelGuideModal() {
    const isSyn = relMode === "synonym";
    const ruleHtml = isSyn
      ? `<strong><span class="rel-dot" style="color:var(--green-text);"></span>Quy tắc Đồng nghĩa (.csv / .xlsx):</strong> Mỗi dòng gồm các từ đồng nghĩa với nhau (vd: <code>happy, joyful, cheerful, glad</code>). Hệ thống tách <strong>mỗi từ trên dòng thành 1 câu hỏi riêng</strong> để không bỏ sót từ nào; 3 đáp án nhiễu lấy ngẫu nhiên từ <strong>3 dòng khác nhau</strong>.`
      : `<strong><span class="rel-dot" style="color:var(--red-text);"></span>Quy tắc Trái nghĩa (.csv / .xlsx):</strong> Cột 1 là từ gốc, các cột sau là các từ trái nghĩa (vd: <code>hot, cold, freezing, chilly</code>). Hệ thống hỏi <strong>từng từ ở các cột sau (khác cột 1)</strong> để tìm từ trái nghĩa ở cột 1; 3 đáp án nhiễu lấy ngẫu nhiên từ <strong>cột 1 của các dòng khác</strong>.`;
    openModal({
      title: isSyn ? "Quy tắc định dạng file Đồng nghĩa" : "Quy tắc định dạng file Trái nghĩa",
      icon: "info",
      bodyHtml: `<div class="rel-guide-box" style="margin:0;">${ruleHtml}</div>`,
      actions: [{ label: "Đã hiểu", cls: "btn-primary" }]
    });
  }

  function openRelPasteAiModal() {
    const today = new Date().toISOString().slice(0, 10);
    const isSyn = relMode === "synonym";
    const defaultName = isSyn ? `dong_nghia_ai_${today}.csv` : `trai_nghia_ai_${today}.csv`;
    const placeholder = isSyn
      ? "happy,joyful,cheerful,glad\nimportant,crucial,essential,vital"
      : "hot,cold,freezing,chilly\nfast,slow,sluggish";
    openModal({
      title: isSyn ? "Tạo / Dán đề Đồng nghĩa CSV từ AI" : "Tạo / Dán đề Trái nghĩa CSV từ AI",
      icon: "sparkles",
      wide: true,
      bodyHtml: `
        <details class="ai-prompt-box" style="margin-bottom:10px;">
          <summary>Xem &amp; sao chép Prompt mẫu cho ChatGPT / Gemini</summary>
          <div class="ai-prompt-body">
            <div id="ai-rel-modal-tabs" class="grammar-chip-group" style="margin-bottom:8px;">
              <button type="button" class="grammar-chip-btn active" data-mrprompt="convert">${ico("file")}<span>Chuyển Word / PDF → CSV</span></button>
              <button type="button" class="grammar-chip-btn" data-mrprompt="generate">${ico("sparkles")}<span>Tạo bộ đề mới</span></button>
            </div>
            <pre id="ai-rel-modal-pre" class="ai-prompt-pre" style="max-height:150px;"></pre>
            <button id="ai-rel-modal-copy" type="button" class="btn btn-primary btn-sm">${ico("copy")}<span>Sao chép Prompt</span></button>
          </div>
        </details>
        <p style="font-size:0.86rem;color:var(--text-muted);margin-bottom:10px;">
          ${isSyn
            ? "Mỗi dòng gồm 3–5 từ <strong>đồng nghĩa</strong> ngăn cách bằng dấu phẩy (<code>,</code>):"
            : "Cột 1 là <strong>từ gốc</strong>, các cột sau là các từ <strong>trái nghĩa</strong> ngăn cách bằng dấu phẩy (<code>,</code>):"}
        </p>
        <div class="field-group" style="margin-bottom:10px;">
          <label for="ai-rel-deck-name">Tên file</label>
          <input id="ai-rel-deck-name" type="text" class="text-input" value="${defaultName}" />
        </div>
        <textarea id="ai-rel-csv-input" class="ai-paste-textarea" placeholder="${placeholder}"></textarea>
        <div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <label class="btn btn-outline btn-sm" style="cursor:pointer;">
            ${ico("folder")}<span>Hoặc chọn file .csv / .txt</span>
            <input id="ai-rel-file-opt" type="file" accept=".csv,.txt,.tsv" class="hidden" />
          </label>
          <span style="font-size:0.78rem;color:var(--text-muted);">Hỗ trợ dán cả dấu \`\`\`csv ... \`\`\`</span>
        </div>`,
      actions: [
        {
          label: isSyn ? "Nhập file Đồng nghĩa" : "Nhập file Trái nghĩa",
          icon: "download",
          cls: "btn-primary",
          close: false,
          onClick: () => {
            const raw = $("ai-rel-csv-input") ? $("ai-rel-csv-input").value : "";
            const cleaned = stripCodeFences(raw);
            const rows = global.LexParsers.parseDelimitedText(cleaned);
            const items = global.LexParsers.rowsToRelationObjects(rows, relMode);
            if (!items.length) {
              showToast("Không đọc được dòng hợp lệ! Mỗi dòng cần ít nhất 2 từ cách nhau bằng dấu phẩy.", "warning");
              return;
            }
            let deckName = ($("ai-rel-deck-name") && $("ai-rel-deck-name").value.trim()) || defaultName;
            if (!/\.(csv|txt|tsv)$/i.test(deckName)) deckName += ".csv";
            const state = global.LexStorage.getState();
            const key = getRelDeckStoreKey();
            if (!state[key]) state[key] = {};
            state[key][deckName] = {
              name: deckName,
              items,
              selected: true,
              sourceName: deckName,
              sourceLastModified: Date.now()
            };
            global.LexStorage.saveState(true);
            renderRelationsSetup();
            closeModal();
            showToast(`Đã nạp ${items.length} nhóm ${isSyn ? "đồng nghĩa" : "trái nghĩa"} vào "${deckName}"!`, "success");
          }
        },
        { label: "Hủy", cls: "btn-outline" }
      ]
    });
    setTimeout(() => {
      const mPre = $("ai-rel-modal-pre");
      const setMPrompt = (m) => {
        document.querySelectorAll("#ai-rel-modal-tabs .grammar-chip-btn").forEach((b) => {
          b.classList.toggle("active", b.dataset.mrprompt === m);
        });
        const key = isSyn
          ? (m === "generate" ? "rel_syn_generate" : "rel_syn_convert")
          : (m === "generate" ? "rel_ant_generate" : "rel_ant_convert");
        if (mPre) mPre.textContent = AI_PROMPTS[key];
      };
      setMPrompt(relPromptMode);
      document.querySelectorAll("#ai-rel-modal-tabs .grammar-chip-btn").forEach((b) => {
        b.onclick = () => setMPrompt(b.dataset.mrprompt);
      });
      if ($("ai-rel-modal-copy")) {
        $("ai-rel-modal-copy").onclick = () => copyTextToClipboard(mPre?.textContent || "", isSyn ? "Prompt Đồng nghĩa" : "Prompt Trái nghĩa");
      }
      const f = $("ai-rel-file-opt");
      if (f) {
        f.onchange = async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          if ($("ai-rel-csv-input")) $("ai-rel-csv-input").value = await file.text();
          if ($("ai-rel-deck-name")) $("ai-rel-deck-name").value = file.name;
        };
      }
      $("ai-rel-csv-input")?.focus();
    }, 10);
  }

  function renderQuizPromptBox(mode = "convert") {
    const pre = $("quiz-prompt-text");
    if (!pre) return;
    document.querySelectorAll("#quiz-prompt-tabs .grammar-chip-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.qprompt === mode);
    });
    pre.textContent = mode === "generate" ? AI_PROMPTS.quiz_generate : AI_PROMPTS.quiz_convert;
  }

  function renderGrammarPromptBox(mode = "convert") {
    const pre = $("grammar-prompt-text");
    if (!pre) return;
    document.querySelectorAll("#grammar-prompt-tabs .grammar-chip-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.gprompt === mode);
    });
    pre.textContent = mode === "generate" ? AI_PROMPTS.grammar_generate : AI_PROMPTS.grammar_convert;
  }

  function openQuizPasteAiModal() {
    const today = new Date().toISOString().slice(0, 10);
    openModal({
      title: "Tạo / Dán đề trắc nghiệm CSV từ AI",
      icon: "sparkles",
      wide: true,
      bodyHtml: `
        <details class="ai-prompt-box" style="margin-bottom:10px;">
          <summary>Xem &amp; sao chép Prompt mẫu cho ChatGPT / Gemini</summary>
          <div class="ai-prompt-body">
            <div id="ai-quiz-modal-tabs" class="grammar-chip-group" style="margin-bottom:8px;">
              <button type="button" class="grammar-chip-btn active" data-mqprompt="convert">${ico("file")}<span>Chuyển Word / PDF → CSV</span></button>
              <button type="button" class="grammar-chip-btn" data-mqprompt="generate">${ico("sparkles")}<span>Nhờ AI nghĩ đề mới</span></button>
            </div>
            <pre id="ai-quiz-modal-pre" class="ai-prompt-pre" style="max-height:150px;"></pre>
            <button id="ai-quiz-modal-copy" type="button" class="btn btn-primary btn-sm">${ico("copy")}<span>Sao chép Prompt</span></button>
          </div>
        </details>
        <p style="font-size:0.86rem;color:var(--text-muted);margin-bottom:10px;">
          Sao chép nguyên khung kết quả CSV từ ChatGPT / Gemini (dạng <code>Question,Answer,A,B,C,D</code>) rồi dán vào bên dưới:
        </p>
        <div class="field-group" style="margin-bottom:10px;">
          <label for="ai-quiz-deck-name">Tên bộ đề</label>
          <input id="ai-quiz-deck-name" type="text" class="text-input" value="de_ai_${today}.csv" />
        </div>
        <textarea id="ai-quiz-csv-input" class="ai-paste-textarea" placeholder="Question,Answer,A,B,C,D&#10;&quot;She ___ to school every day.&quot;,B,go,goes,going,went"></textarea>
        <div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <label class="btn btn-outline btn-sm" style="cursor:pointer;">
            ${ico("folder")}<span>Hoặc chọn file .csv / .txt</span>
            <input id="ai-quiz-file-opt" type="file" accept=".csv,.txt,.tsv" class="hidden" />
          </label>
          <span style="font-size:0.78rem;color:var(--text-muted);">Hỗ trợ dán cả dấu \`\`\`csv ... \`\`\`</span>
        </div>`,
      actions: [
        {
          label: "Nhập đề trắc nghiệm",
          icon: "download",
          cls: "btn-primary",
          close: false,
          onClick: () => {
            const raw = $("ai-quiz-csv-input") ? $("ai-quiz-csv-input").value : "";
            const cleaned = stripCodeFences(raw);
            const rows = global.LexParsers.parseDelimitedText(cleaned);
            const items = global.LexParsers.rowsToQuizObjects(rows);
            if (!items.length) {
              showToast("Không đọc được câu hỏi hợp lệ! Kiểm tra header Question,Answer,A,B,C,D.", "warning");
              return;
            }
            let deckName = ($("ai-quiz-deck-name") && $("ai-quiz-deck-name").value.trim()) || `de_ai_${today}.csv`;
            if (!/\.(csv|txt|tsv)$/i.test(deckName)) deckName += ".csv";
            const state = global.LexStorage.getState();
            if (!state.quiz_decks) state.quiz_decks = {};
            state.quiz_decks[deckName] = {
              name: deckName,
              items,
              selected: true,
              sourceName: deckName,
              sourceLastModified: Date.now()
            };
            global.LexStorage.saveState(true);
            renderQuizDeckList();
            rebuildCombinedQuizPool();
            closeModal();
            showToast(`Đã nạp ${items.length} câu trắc nghiệm vào "${deckName}"!`, "success");
          }
        },
        { label: "Hủy", cls: "btn-outline" }
      ]
    });
    setTimeout(() => {
      const mPre = $("ai-quiz-modal-pre");
      const setMPrompt = (m) => {
        document.querySelectorAll("#ai-quiz-modal-tabs .grammar-chip-btn").forEach((b) => {
          b.classList.toggle("active", b.dataset.mqprompt === m);
        });
        if (mPre) mPre.textContent = m === "generate" ? AI_PROMPTS.quiz_generate : AI_PROMPTS.quiz_convert;
      };
      setMPrompt("convert");
      document.querySelectorAll("#ai-quiz-modal-tabs .grammar-chip-btn").forEach((b) => {
        b.onclick = () => setMPrompt(b.dataset.mqprompt);
      });
      if ($("ai-quiz-modal-copy")) {
        $("ai-quiz-modal-copy").onclick = () => copyTextToClipboard(mPre?.textContent || "", "Prompt Trắc nghiệm");
      }
      const f = $("ai-quiz-file-opt");
      if (f) {
        f.onchange = async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          if ($("ai-quiz-csv-input")) $("ai-quiz-csv-input").value = await file.text();
          if ($("ai-quiz-deck-name")) $("ai-quiz-deck-name").value = file.name;
        };
      }
      $("ai-quiz-csv-input")?.focus();
    }, 10);
  }

  function parseAiGrammarPayload(rawText) {
    const validTenseIds = new Set((global.LexGrammarData ? global.LexGrammarData.TENSES : []).map((t) => t.id));
    const cleaned = stripCodeFences(rawText);
    if (!cleaned) return [];

    const stamp = Date.now();
    // 1) Try JSON array (extract [...] even if surrounded by brief prose)
    const firstBracket = cleaned.indexOf("[");
    const lastBracket = cleaned.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        const parsed = JSON.parse(cleaned.slice(firstBracket, lastBracket + 1));
        if (Array.isArray(parsed)) {
          const out = [];
          parsed.forEach((item, idx) => {
            if (!item || typeof item !== "object") return;
            const tenseId = validTenseIds.has(item.tenseId) ? item.tenseId : "present_simple";
            const type = ["identify", "mcq", "fill", "error"].includes(item.type) ? item.type : "mcq";
            const explain = String(item.explain || "Kiểm tra dấu hiệu nhận biết và công thức của thì tương ứng.");
            const fullSentence = String(item.fullSentence || "");
            const id = `ai_${stamp}_${idx}`;

            if (type === "identify" || type === "mcq") {
              const choices = Array.isArray(item.choices) ? item.choices.map((c) => String(c)) : [];
              let answerIndex = typeof item.answerIndex === "number" ? item.answerIndex : -1;
              if (answerIndex < 0 && typeof item.answer === "string") {
                answerIndex = "ABCD".indexOf(item.answer.trim().toUpperCase());
              }
              if (item.prompt && choices.length >= 2 && answerIndex >= 0 && answerIndex < choices.length) {
                out.push({ id, tenseId, type, prompt: String(item.prompt), choices, answerIndex, fullSentence, explain, source: "ai" });
              }
            } else if (type === "fill") {
              const answers = Array.isArray(item.answers)
                ? item.answers.map((a) => String(a).trim()).filter(Boolean)
                : (item.answer ? [String(item.answer).trim()] : []);
              if (item.prompt && answers.length) {
                out.push({ id, tenseId, type: "fill", prompt: String(item.prompt), answers, fullSentence, explain, source: "ai" });
              }
            } else if (type === "error") {
              const segments = Array.isArray(item.segments) ? item.segments : [];
              const wrongOpt = String(item.wrongOpt || "").trim().toUpperCase();
              if (segments.length && ["A", "B", "C", "D"].includes(wrongOpt)) {
                out.push({
                  id,
                  tenseId,
                  type: "error",
                  segments: segments.map((seg) => (seg && seg.opt ? { text: String(seg.text || ""), opt: String(seg.opt).toUpperCase() } : { text: String((seg && seg.text) || "") })),
                  wrongOpt,
                  correction: String(item.correction || ""),
                  fullSentence,
                  explain,
                  source: "ai"
                });
              }
            }
          });
          if (out.length) return out;
        }
      } catch (_) {}
    }

    // 2) Fallback: CSV (Question,Answer,A,B,C,D -> mcq exercises)
    const rows = global.LexParsers.parseDelimitedText(cleaned);
    const quizItems = global.LexParsers.rowsToQuizObjects(rows);
    return quizItems.map((q, idx) => {
      const answerIndex = Math.max(0, "ABCD".indexOf((q.answer || "A").trim().toUpperCase()));
      return {
        id: `ai_csv_${stamp}_${idx}`,
        tenseId: "present_simple",
        type: "mcq",
        prompt: q.question,
        choices: [q.A, q.B, q.C, q.D].filter((x) => x !== undefined && x !== ""),
        answerIndex,
        fullSentence: "",
        explain: "Câu hỏi nhập từ CSV do AI tạo (bạn có thể kiểm tra lại quy tắc thì tương ứng).",
        source: "ai"
      };
    }).filter((e) => e.prompt && e.choices.length >= 2 && e.answerIndex < e.choices.length);
  }

  function openGrammarImportAiModal() {
    openModal({
      title: "Tạo / Nạp bài tập 12 thì từ AI (JSON hoặc CSV)",
      icon: "sparkles",
      wide: true,
      bodyHtml: `
        <details class="ai-prompt-box" style="margin-bottom:10px;">
          <summary>Xem &amp; sao chép Prompt mẫu cho ChatGPT / Gemini</summary>
          <div class="ai-prompt-body">
            <div id="ai-grammar-modal-tabs" class="grammar-chip-group" style="margin-bottom:8px;">
              <button type="button" class="grammar-chip-btn active" data-mgprompt="convert">${ico("file")}<span>Chuyển Word / PDF → 12 thì</span></button>
              <button type="button" class="grammar-chip-btn" data-mgprompt="generate">${ico("sparkles")}<span>Nhờ AI nghĩ thêm đề</span></button>
            </div>
            <pre id="ai-grammar-modal-pre" class="ai-prompt-pre" style="max-height:150px;"></pre>
            <button id="ai-grammar-modal-copy" type="button" class="btn btn-primary btn-sm">${ico("copy")}<span>Sao chép Prompt</span></button>
          </div>
        </details>
        <p style="font-size:0.86rem;color:var(--text-muted);margin-bottom:10px;">
          Dán kết quả mảng <strong>JSON</strong> (đủ 4 dạng <code>identify / mcq / fill / error</code>) hoặc <strong>CSV</strong> (<code>Question,Answer,A,B,C,D</code>) từ ChatGPT / Gemini:
        </p>
        <textarea id="ai-grammar-input" class="ai-paste-textarea" placeholder='[{"tenseId":"past_simple","type":"fill","prompt":"She ___ (go) home yesterday.","answers":["went"],"fullSentence":"She went home yesterday.","explain":"Dấu hiệu yesterday → V2."}]'></textarea>
        <div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <label class="btn btn-outline btn-sm" style="cursor:pointer;">
            ${ico("folder")}<span>Hoặc chọn file .json / .csv</span>
            <input id="ai-grammar-file-opt" type="file" accept=".json,.csv,.txt,.tsv" class="hidden" />
          </label>
          <span style="font-size:0.78rem;color:var(--text-muted);">Lưu cùng file Log Sao lưu (.json)</span>
        </div>`,
      actions: [
        {
          label: "Thêm vào ngân hàng bài tập",
          icon: "download",
          cls: "btn-primary",
          close: false,
          onClick: () => {
            const raw = $("ai-grammar-input") ? $("ai-grammar-input").value : "";
            const added = parseAiGrammarPayload(raw);
            if (!added.length) {
              showToast("Không đọc được bài tập hợp lệ! Hãy kiểm tra định dạng JSON hoặc CSV theo Prompt mẫu.", "warning");
              return;
            }
            const gp = getGrammarProgress();
            gp.custom_exercises.push(...added);
            global.LexStorage.saveState(true);
            renderGrammarSetup();
            closeModal();
            showToast(`Đã thêm ${added.length} câu bài tập 12 thì từ AI!`, "success");
          }
        },
        { label: "Hủy", cls: "btn-outline" }
      ]
    });
    setTimeout(() => {
      const mPre = $("ai-grammar-modal-pre");
      const setMPrompt = (m) => {
        document.querySelectorAll("#ai-grammar-modal-tabs .grammar-chip-btn").forEach((b) => {
          b.classList.toggle("active", b.dataset.mgprompt === m);
        });
        if (mPre) mPre.textContent = m === "generate" ? AI_PROMPTS.grammar_generate : AI_PROMPTS.grammar_convert;
      };
      setMPrompt("convert");
      document.querySelectorAll("#ai-grammar-modal-tabs .grammar-chip-btn").forEach((b) => {
        b.onclick = () => setMPrompt(b.dataset.mgprompt);
      });
      if ($("ai-grammar-modal-copy")) {
        $("ai-grammar-modal-copy").onclick = () => copyTextToClipboard(mPre?.textContent || "", "Prompt 12 Thì");
      }
      const f = $("ai-grammar-file-opt");
      if (f) {
        f.onchange = async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          if ($("ai-grammar-input")) $("ai-grammar-input").value = await file.text();
        };
      }
      $("ai-grammar-input")?.focus();
    }, 10);
  }

  function getGrammarProgress() {
    const state = global.LexStorage.getState();
    if (!state.grammar_progress) {
      state.grammar_progress = { mastered: {}, tense_stats: {}, mistakes: [], custom_exercises: [] };
    }
    if (!state.grammar_progress.mastered) state.grammar_progress.mastered = {};
    if (!state.grammar_progress.tense_stats) state.grammar_progress.tense_stats = {};
    if (!Array.isArray(state.grammar_progress.mistakes)) state.grammar_progress.mistakes = [];
    if (!Array.isArray(state.grammar_progress.custom_exercises)) state.grammar_progress.custom_exercises = [];
    return state.grammar_progress;
  }

  function getAllGrammarExercises() {
    const builtIn = (global.LexGrammarData && global.LexGrammarData.EXERCISES) || [];
    const custom = getGrammarProgress().custom_exercises || [];
    return [...builtIn, ...custom];
  }

  function updateGrammarMasteryPill() {
    const gp = getGrammarProgress();
    const total = (global.LexGrammarData && global.LexGrammarData.TENSES.length) || 12;
    const count = Object.values(gp.mastered).filter(Boolean).length;
    if ($("grammar-mastery-pill")) {
      $("grammar-mastery-pill").textContent = `Đã nắm: ${count}/${total} thì`;
    }
  }

  function switchGrammarSubView(view) {
    grammarSubView = view;
    const activeNavKey = view === "detail" ? "overview" : view;
    document.querySelectorAll("#grammar-subnav .grammar-sub-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.gview === activeNavKey);
    });
    ["overview", "detail", "practice", "irregular"].forEach((v) => {
      const el = $(`grammar-view-${v}`);
      if (el) el.classList.toggle("hidden", v !== view);
    });
    if (view === "overview") {
      renderGrammarMatrix();
      renderFormulaBuilder();
    } else if (view === "detail") {
      renderGrammarDetailControls();
      renderTenseDetail(grammarSelectedTenseId);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (view === "practice") {
      if (!grammarSession) {
        $("grammar-setup-area")?.classList.remove("hidden");
        $("grammar-play-area")?.classList.add("hidden");
        $("grammar-completion-area")?.classList.add("hidden");
      }
      renderGrammarSetup();
    } else if (view === "irregular") {
      renderIrregularTable($("grammar-irr-search") ? $("grammar-irr-search").value : "");
    }
  }

  function renderGrammarTab() {
    if (!global.LexGrammarData) return;
    updateGrammarMasteryPill();
    switchGrammarSubView(grammarSubView);
  }

  function renderGrammarMatrix() {
    const wrap = $("grammar-matrix-wrap");
    if (!wrap || !global.LexGrammarData) return;
    const { GROUPS, ASPECTS, getTenseByGroupAspect } = global.LexGrammarData;
    const gp = getGrammarProgress();

    let html = `<div class="grammar-matrix">`;
    html += `<div class="grammar-matrix-corner">Thời \\ Thể</div>`;
    for (const asp of ASPECTS) {
      html += `<div class="grammar-matrix-colhead">${escapeHtml(asp.label)}<small>${escapeHtml(asp.en)}</small></div>`;
    }

    for (const grp of GROUPS) {
      html += `<div class="grammar-matrix-rowhead">${escapeHtml(grp.label)}<small>${escapeHtml(grp.en)}</small></div>`;
      for (const asp of ASPECTS) {
        const t = getTenseByGroupAspect(grp.id, asp.id);
        const isMastered = Boolean(gp.mastered[t.id]);
        const st = gp.tense_stats[t.id] || { correct: 0, wrong: 0 };
        const totalAns = st.correct + st.wrong;
        const acc = totalAns ? Math.round((st.correct * 100) / totalAns) : null;
        const metaRight = isMastered
          ? `<span class="grammar-badge-mastered">${ico("check")}<span>Đã nắm</span></span>`
          : acc !== null
            ? `<span>${acc}% đúng</span>`
            : `<span>Chưa ôn</span>`;
        html += `
          <button type="button" class="grammar-matrix-cell${isMastered ? " is-mastered" : ""}" data-tense-id="${escapeHtml(t.id)}">
            <div>
              <div class="grammar-cell-title">${t.order}. ${escapeHtml(t.nameVi)}</div>
              <div class="grammar-cell-en">${escapeHtml(t.nameEn)}</div>
            </div>
            <div class="grammar-cell-formula">${escapeHtml(t.shortFormula)}</div>
            <div class="grammar-cell-meta">
              <span>${totalAns ? `${totalAns} lượt` : "Xem →"}</span>
              ${metaRight}
            </div>
          </button>`;
      }
    }
    html += `</div>`;
    wrap.innerHTML = html;

    wrap.querySelectorAll(".grammar-matrix-cell").forEach((btn) => {
      btn.onclick = () => {
        grammarSelectedTenseId = btn.dataset.tenseId;
        switchGrammarSubView("detail");
      };
    });
  }

  function renderFormulaBuilder() {
    if (!global.LexGrammarData) return;
    const { GROUPS, ASPECTS, getTenseByGroupAspect } = global.LexGrammarData;
    const gWrap = $("builder-group-btns");
    const aWrap = $("builder-aspect-btns");
    const out = $("grammar-builder-result");
    if (!gWrap || !aWrap || !out) return;

    gWrap.innerHTML = GROUPS.map((g) =>
      `<button type="button" class="grammar-chip-btn${grammarBuilderGroup === g.id ? " active" : ""}" data-bgroup="${g.id}">${escapeHtml(g.label)} (${escapeHtml(g.en)})</button>`
    ).join("");
    aWrap.innerHTML = ASPECTS.map((a) =>
      `<button type="button" class="grammar-chip-btn${grammarBuilderAspect === a.id ? " active" : ""}" data-baspect="${a.id}">${escapeHtml(a.label)}</button>`
    ).join("");

    gWrap.querySelectorAll(".grammar-chip-btn").forEach((b) => {
      b.onclick = () => {
        grammarBuilderGroup = b.dataset.bgroup;
        renderFormulaBuilder();
      };
    });
    aWrap.querySelectorAll(".grammar-chip-btn").forEach((b) => {
      b.onclick = () => {
        grammarBuilderAspect = b.dataset.baspect;
        renderFormulaBuilder();
      };
    });

    const t = getTenseByGroupAspect(grammarBuilderGroup, grammarBuilderAspect);
    const stepsHtml = t.buildSteps
      .map((st) => `
        <div class="grammar-step-card">
          <div class="grammar-step-tag">${escapeHtml(st.tag)}</div>
          <div class="grammar-step-piece">${escapeHtml(st.piece)}</div>
          <div class="grammar-step-explain">${escapeHtml(st.explain)}</div>
        </div>`)
      .join("");

    out.innerHTML = `
      <div class="grammar-builder-steps">${stepsHtml}</div>
      <div class="grammar-final-formula">
        <span><strong>${escapeHtml(t.nameVi)}</strong> (${escapeHtml(t.nameEn)})</span>
        <code>${escapeHtml(t.shortFormula)}</code>
      </div>`;

    const openBtn = $("btn-builder-open-detail");
    if (openBtn) {
      openBtn.onclick = () => {
        grammarSelectedTenseId = t.id;
        switchGrammarSubView("detail");
      };
    }
  }

  function buildTimelineSvg(tenseId) {
    const lineColor = "rgba(148,163,184,0.65)";
    const accent = "var(--primary, #3b82f6)";
    const green = "var(--green, #22c55e)";
    const amber = "var(--amber, #f59e0b)";

    let shape = "";
    switch (tenseId) {
      case "present_simple":
        shape = [90, 130, 180, 230, 270].map((x) => `<circle cx="${x}" cy="34" r="5" fill="${accent}" />`).join("")
          + `<text x="180" y="18" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.8">Lặp lại / sự thật hiển nhiên</text>`;
        break;
      case "present_continuous":
        shape = `<line x1="138" y1="34" x2="222" y2="34" stroke="${accent}" stroke-width="5" stroke-linecap="round" />`
          + `<circle cx="180" cy="34" r="6" fill="${green}" />`
          + `<text x="180" y="18" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.8">Đang diễn ra quanh mốc NOW</text>`;
        break;
      case "present_perfect":
        shape = `<circle cx="95" cy="34" r="5" fill="${accent}" />`
          + `<line x1="100" y1="34" x2="174" y2="34" stroke="${accent}" stroke-width="3.5" stroke-dasharray="5,3" />`
          + `<circle cx="180" cy="34" r="6" fill="${green}" />`
          + `<text x="137" y="18" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.8">Quá khứ → kết quả ở hiện tại</text>`;
        break;
      case "present_perfect_continuous":
        shape = `<path d="M 88 34 Q 100 26 112 34 T 136 34 T 160 34 T 180 34" fill="none" stroke="${accent}" stroke-width="3.5" />`
          + `<polygon points="186,34 176,28 176,40" fill="${green}" />`
          + `<text x="137" y="18" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.8">Liên tục từ quá khứ tới NOW</text>`;
        break;
      case "past_simple":
        shape = `<circle cx="96" cy="34" r="7" fill="${accent}" />`
          + `<text x="96" y="18" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.8">Đã kết thúc (×)</text>`;
        break;
      case "past_continuous":
        shape = `<line x1="56" y1="34" x2="136" y2="34" stroke="${accent}" stroke-width="5" stroke-linecap="round" />`
          + `<line x1="96" y1="20" x2="96" y2="48" stroke="${amber}" stroke-width="2.5" />`
          + `<text x="96" y="15" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.8">Đang xảy ra (bị xen vào)</text>`;
        break;
      case "past_perfect":
        shape = `<circle cx="62" cy="34" r="6.5" fill="${green}" />`
          + `<circle cx="122" cy="34" r="5" fill="${accent}" />`
          + `<text x="62" y="18" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="0.9">1. Trước (had V3)</text>`
          + `<text x="122" y="18" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="0.8">2. Sau (V2)</text>`;
        break;
      case "past_perfect_continuous":
        shape = `<path d="M 42 34 Q 54 26 66 34 T 90 34 T 114 34" fill="none" stroke="${accent}" stroke-width="3.5" />`
          + `<circle cx="122" cy="34" r="5.5" fill="${amber}" />`
          + `<text x="86" y="18" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.8">Liên tục trước mốc quá khứ</text>`;
        break;
      case "future_simple":
        shape = `<circle cx="268" cy="34" r="7" fill="${accent}" />`
          + `<text x="268" y="18" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.8">Sẽ xảy ra (will V)</text>`;
        break;
      case "future_continuous":
        shape = `<line x1="228" y1="34" x2="308" y2="34" stroke="${accent}" stroke-width="5" stroke-linecap="round" />`
          + `<line x1="268" y1="20" x2="268" y2="48" stroke="${amber}" stroke-width="2.5" />`
          + `<text x="268" y="15" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.8">Sẽ đang diễn ra tại mốc</text>`;
        break;
      case "future_perfect":
        shape = `<line x1="186" y1="34" x2="260" y2="34" stroke="${accent}" stroke-width="3" stroke-dasharray="5,3" />`
          + `<circle cx="242" cy="34" r="6" fill="${green}" />`
          + `<line x1="274" y1="20" x2="274" y2="48" stroke="${amber}" stroke-width="2.5" />`
          + `<text x="255" y="15" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="0.8">Xong trước mốc tương lai</text>`;
        break;
      case "future_perfect_continuous":
        shape = `<path d="M 188 34 Q 202 26 216 34 T 244 34 T 272 34" fill="none" stroke="${accent}" stroke-width="3.5" />`
          + `<line x1="278" y1="20" x2="278" y2="48" stroke="${amber}" stroke-width="2.5" />`
          + `<text x="242" y="15" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="0.8">Liên tục tính tới mốc tương lai</text>`;
        break;
    }

    return `
      <svg class="grammar-timeline-svg" viewBox="0 0 360 72" role="img" aria-label="Trục thời gian minh họa thì">
        <line x1="20" y1="34" x2="340" y2="34" stroke="${lineColor}" stroke-width="2" />
        <polygon points="344,34 334,29 334,39" fill="${lineColor}" />
        <line x1="180" y1="24" x2="180" y2="44" stroke="currentColor" stroke-width="2" opacity="0.65" />
        ${shape}
        <text x="58" y="61" text-anchor="middle" font-size="11" fill="currentColor" opacity="0.65">Quá khứ</text>
        <text x="180" y="61" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">Hiện tại (NOW)</text>
        <text x="302" y="61" text-anchor="middle" font-size="11" fill="currentColor" opacity="0.65">Tương lai</text>
      </svg>`;
  }

  function renderGrammarDetailControls() {
    if (!global.LexGrammarData) return;
    const { GROUPS, TENSES } = global.LexGrammarData;
    const idx = Math.max(0, TENSES.findIndex((item) => item.id === grammarSelectedTenseId));
    const t = TENSES[idx];
    if (!t) return;
    const grp = GROUPS.find((g) => g.id === t.group);

    const crumb = $("grammar-detail-crumb");
    if (crumb) {
      crumb.textContent = `${grp ? grp.label + " › " : ""}${t.order}. ${t.nameVi}`;
    }

    const backBtn = $("btn-grammar-back-matrix");
    if (backBtn) {
      backBtn.onclick = () => switchGrammarSubView("overview");
    }

    const prevBtn = $("btn-grammar-prev-tense");
    if (prevBtn) {
      const prev = idx > 0 ? TENSES[idx - 1] : null;
      prevBtn.disabled = !prev;
      prevBtn.title = prev ? `Chuyển về ${prev.order}. ${prev.nameVi}` : "";
      prevBtn.onclick = () => {
        if (!prev) return;
        grammarSelectedTenseId = prev.id;
        renderGrammarDetailControls();
        renderTenseDetail(prev.id);
      };
    }

    const nextBtn = $("btn-grammar-next-tense");
    if (nextBtn) {
      const next = idx < TENSES.length - 1 ? TENSES[idx + 1] : null;
      nextBtn.disabled = !next;
      nextBtn.title = next ? `Chuyển sang ${next.order}. ${next.nameVi}` : "";
      nextBtn.onclick = () => {
        if (!next) return;
        grammarSelectedTenseId = next.id;
        renderGrammarDetailControls();
        renderTenseDetail(next.id);
      };
    }
  }

  function renderFormulaBlockHtml(f, label) {
    const row = (typeLabel, formula, ex, vi) => `
      <tr>
        <td style="font-weight:700;white-space:nowrap;">${typeLabel}</td>
        <td>
          <span class="grammar-formula-code">${escapeHtml(formula)}</span>
          <div class="grammar-ex-line">
            <span>${escapeHtml(ex)}</span>
            <button type="button" class="grammar-mini-speak" data-speak="${escapeHtml(ex)}" aria-label="Nghe ví dụ">${ico("volume")}</button>
          </div>
          <div class="grammar-ex-vi">${escapeHtml(vi)}</div>
        </td>
      </tr>`;
    return `
      ${label ? `<div style="font-size:0.84rem;font-weight:700;color:var(--accent-text);margin:10px 0 6px;">${escapeHtml(label)}</div>` : ""}
      <table class="grammar-formula-table">
        <thead><tr><th style="width:128px;">Loại câu</th><th>Công thức &amp; Ví dụ</th></tr></thead>
        <tbody>
          ${row("(+) Khẳng định", f.pos, f.exPos, f.exPosVi)}
          ${row("(-) Phủ định", f.neg, f.exNeg, f.exNegVi)}
          ${row("(?) Nghi vấn", f.ques, f.exQues, f.exQuesVi)}
        </tbody>
      </table>`;
  }

  function renderTenseDetail(tenseId) {
    const card = $("grammar-detail-card");
    if (!card || !global.LexGrammarData) return;
    const t = global.LexGrammarData.getTenseById(tenseId);
    const gp = getGrammarProgress();
    const isMastered = Boolean(gp.mastered[t.id]);

    const formulasHtml = t.hasToBeSplit
      ? renderFormulaBlockHtml(t.formulas.verb, "Đối với động từ thường")
        + renderFormulaBlockHtml(t.formulas.tobe, 'Đối với động từ "to be"')
      : renderFormulaBlockHtml(t.formulas, "");

    const usagesHtml = t.usages.map((u) => `
      <div class="grammar-usage-item">
        <div style="font-size:0.88rem;font-weight:600;margin-bottom:3px;">• ${escapeHtml(u.desc)}</div>
        <div class="grammar-ex-line">
          <span>${escapeHtml(u.ex)}</span>
          <button type="button" class="grammar-mini-speak" data-speak="${escapeHtml(u.ex)}" aria-label="Nghe ví dụ">${ico("volume")}</button>
        </div>
        <div class="grammar-ex-vi">${escapeHtml(u.vi)}</div>
      </div>`).join("");

    const signalsHtml = t.signals.map((sig) => `<span class="grammar-signal-chip">${escapeHtml(sig)}</span>`).join("");

    card.innerHTML = `
      <div class="grammar-detail-head">
        <div>
          <h2 style="font-size:1.3rem;margin-bottom:3px;">${t.order}. ${escapeHtml(t.nameVi)}</h2>
          <div style="font-size:0.9rem;color:var(--text-muted);font-weight:600;">${escapeHtml(t.nameEn)}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="btn-tense-master" class="btn ${isMastered ? "btn-success" : "btn-outline"} btn-sm">
            ${isMastered ? `${ico("check")}<span>Đã nắm vững</span>` : "☐ Đánh dấu đã nắm"}
          </button>
          <button type="button" id="btn-tense-practice" class="btn btn-primary btn-sm">${ico("zap")}<span>Luyện nhanh thì này</span></button>
        </div>
      </div>
      <div class="grammar-timeline-wrap">${buildTimelineSvg(t.id)}</div>
      <p style="font-size:0.94rem;line-height:1.55;margin-bottom:6px;">${escapeHtml(t.summary)}</p>
      <div class="grammar-section-title">${ico("layers")}<span>Công thức (+ / - / ?)</span></div>
      ${formulasHtml}
      <div class="grammar-section-title">${ico("lightbulb")}<span>Cách dùng chính</span></div>
      <div class="grammar-usage-list">${usagesHtml}</div>
      <div class="grammar-section-title">${ico("search")}<span>Dấu hiệu nhận biết</span></div>
      <div class="grammar-signal-wrap">${signalsHtml}</div>
      <div class="grammar-note-box"><strong>${ico("alert", "ico-amber")}<span>Lưu ý dễ nhầm:</span></strong> ${escapeHtml(t.note)}</div>`;

    card.querySelectorAll(".grammar-mini-speak").forEach((b) => {
      b.onclick = () => speakEnglish(b.dataset.speak);
    });
    if ($("btn-tense-master")) {
      $("btn-tense-master").onclick = () => {
        const prog = getGrammarProgress();
        if (prog.mastered[t.id]) delete prog.mastered[t.id];
        else prog.mastered[t.id] = true;
        global.LexStorage.saveState(true);
        updateGrammarMasteryPill();
        renderGrammarDetailControls();
        renderTenseDetail(t.id);
        showToast(prog.mastered[t.id] ? `Đã đánh dấu nắm vững "${t.nameVi}"!` : `Đã bỏ đánh dấu "${t.nameVi}".`, "success");
      };
    }
    if ($("btn-tense-practice")) {
      $("btn-tense-practice").onclick = () => {
        switchGrammarSubView("practice");
        if ($("grammar-scope-select")) $("grammar-scope-select").value = t.id;
        startGrammarPractice({ scope: t.id, type: "mixed", count: 10 });
      };
    }
  }

  function getFilteredGrammarExercises(scope, type) {
    const all = getAllGrammarExercises();
    const gp = getGrammarProgress();
    const mistakeSet = new Set(gp.mistakes);

    return all.filter((ex) => {
      if (type !== "mixed" && ex.type !== type) return false;
      if (scope === "all") return true;
      if (scope === "custom") return ex.source === "ai";
      if (scope === "mistakes") return mistakeSet.has(ex.id);
      if (scope.startsWith("group:")) {
        const g = scope.slice(6);
        const t = global.LexGrammarData.getTenseById(ex.tenseId);
        return t && t.group === g;
      }
      return ex.tenseId === scope;
    });
  }

  function renderGrammarSetup() {
    if (!global.LexGrammarData) return;
    const gp = getGrammarProgress();
    const customCount = gp.custom_exercises.length;
    const scopeSel = $("grammar-scope-select");
    if (scopeSel && !scopeSel.options.length) {
      const opts = [
        `<option value="all">Tất cả 12 thì</option>`,
        `<option value="custom">Chỉ đề tự thêm từ AI (${customCount} câu)</option>`,
        `<option value="group:present">Nhóm Hiện tại (4 thì)</option>`,
        `<option value="group:past">Nhóm Quá khứ (4 thì)</option>`,
        `<option value="group:future">Nhóm Tương lai (4 thì)</option>`,
        `<option value="mistakes">Chỉ câu làm sai</option>`,
        ...global.LexGrammarData.TENSES.map((t) => `<option value="${t.id}">${t.order}. ${escapeHtml(t.nameVi)} (${escapeHtml(t.nameEn)})</option>`)
      ];
      scopeSel.innerHTML = opts.join("");
    } else if (scopeSel) {
      const customOpt = scopeSel.querySelector('option[value="custom"]');
      if (customOpt) customOpt.textContent = `Chỉ đề tự thêm từ AI (${customCount} câu)`;
    }
    const clearAiBtn = $("btn-grammar-clear-ai");
    if (clearAiBtn) {
      clearAiBtn.classList.toggle("hidden", customCount === 0);
      clearAiBtn.innerHTML = `${ico("trash")}<span>Xóa đề AI (${customCount})</span>`;
    }
    const mistakeBtn = $("btn-grammar-mistakes");
    if (mistakeBtn) {
      mistakeBtn.innerHTML = `${ico("alert")}<span>Ôn câu sai (${gp.mistakes.length})</span>`;
      mistakeBtn.disabled = gp.mistakes.length === 0;
    }
    const scope = (scopeSel && scopeSel.value) || "all";
    const type = ($("grammar-type-select") && $("grammar-type-select").value) || "mixed";
    const pool = getFilteredGrammarExercises(scope, type);
    if ($("grammar-pool-info")) {
      $("grammar-pool-info").textContent = `Có sẵn ${pool.length} câu phù hợp bộ lọc${customCount ? ` (gồm ${customCount} câu từ AI)` : ""}.`;
    }
    if ($("btn-grammar-start")) {
      $("btn-grammar-start").disabled = pool.length === 0;
    }
  }

  function expandGrammarContractions(s) {
    let out = String(s || "").toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim();
    out = out.replace(/[.,!?]+$/g, "").trim();
    out = out
      .replace(/\bwon't\b/g, "will not")
      .replace(/\bcan't\b/g, "cannot")
      .replace(/\bshan't\b/g, "shall not")
      .replace(/\bdoesn't\b/g, "does not")
      .replace(/\bdon't\b/g, "do not")
      .replace(/\bdidn't\b/g, "did not")
      .replace(/\bisn't\b/g, "is not")
      .replace(/\baren't\b/g, "are not")
      .replace(/\bwasn't\b/g, "was not")
      .replace(/\bweren't\b/g, "were not")
      .replace(/\bhaven't\b/g, "have not")
      .replace(/\bhasn't\b/g, "has not")
      .replace(/\bhadn't\b/g, "had not")
      .replace(/\b'm\b/g, "am")
      .replace(/^'m\b/g, "am")
      .replace(/\b're\b/g, "are")
      .replace(/^'re\b/g, "are")
      .replace(/\b've\b/g, "have")
      .replace(/^'ve\b/g, "have")
      .replace(/\b'll\b/g, "will")
      .replace(/^'ll\b/g, "will")
      .replace(/\b's\b/g, "has")
      .replace(/^'s\b/g, "has");
    return out.replace(/\s+/g, " ").trim();
  }

  function checkFillAnswer(userInput, acceptedAnswers) {
    const rawUser = String(userInput || "").toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, " ").replace(/[.,!?]+$/g, "").trim();
    if (!rawUser) return false;
    const expUser = expandGrammarContractions(rawUser);
    return (acceptedAnswers || []).some((ans) => {
      const rawAns = String(ans || "").toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim();
      return rawUser === rawAns || expUser === expandGrammarContractions(rawAns);
    });
  }

  function startGrammarPractice({ scope = "all", type = "mixed", count = 10 } = {}) {
    const pool = getFilteredGrammarExercises(scope, type);
    if (!pool.length) {
      showToast("Chưa có câu hỏi phù hợp với bộ lọc này.", "warning");
      return;
    }
    const queue = shuffleArray(pool).slice(0, Math.min(count, pool.length));
    grammarSession = {
      scope,
      type,
      queue,
      idx: 0,
      correct: 0,
      wrong: 0,
      answered: false,
      waitingNext: false,
      tenseResults: {}
    };
    $("grammar-setup-area")?.classList.add("hidden");
    $("grammar-completion-area")?.classList.add("hidden");
    $("grammar-play-area")?.classList.remove("hidden");
    renderGrammarQuestion();
  }

  function recordGrammarAnswer(ex, isCorrect) {
    const gp = getGrammarProgress();
    if (!gp.tense_stats[ex.tenseId]) gp.tense_stats[ex.tenseId] = { correct: 0, wrong: 0 };
    if (isCorrect) {
      gp.tense_stats[ex.tenseId].correct++;
      grammarSession.correct++;
      gp.mistakes = gp.mistakes.filter((id) => id !== ex.id);
    } else {
      gp.tense_stats[ex.tenseId].wrong++;
      grammarSession.wrong++;
      if (!gp.mistakes.includes(ex.id)) gp.mistakes.push(ex.id);
    }
    if (!grammarSession.tenseResults[ex.tenseId]) grammarSession.tenseResults[ex.tenseId] = { correct: 0, wrong: 0 };
    grammarSession.tenseResults[ex.tenseId][isCorrect ? "correct" : "wrong"]++;
    playSfx(isCorrect ? "correct" : "wrong");
    global.LexStorage.saveState(true);
    updateGrammarMasteryPill();
  }

  function showGrammarExplanation(ex, isCorrect, extraCorrectText = "") {
    const fb = $("grammar-feedback-line");
    const box = $("grammar-explain-box");
    const nextBtn = $("btn-grammar-next");
    const t = global.LexGrammarData.getTenseById(ex.tenseId);

    if (fb) {
      fb.textContent = isCorrect
        ? "✔ Chính xác!"
        : `✘ Chưa đúng${extraCorrectText ? ` — Đáp án: ${extraCorrectText}` : ""}`;
      fb.style.color = isCorrect ? "var(--green-text)" : "var(--red-text)";
    }
    if (box) {
      const speakSentence = ex.fullSentence || (ex.type === "identify" ? ex.prompt : "");
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
          <strong class="inline-ico-label">${ico("book")}<span>${escapeHtml(t.nameVi)} (${escapeHtml(t.nameEn)})</span></strong>
          ${speakSentence ? `<button type="button" class="grammar-mini-speak" id="btn-gr-speak-full">${ico("volume")}<span>Nghe câu chuẩn [R]</span></button>` : ""}
        </div>
        ${ex.correction ? `<div style="margin-bottom:4px;font-weight:700;color:var(--green-text);">Sửa: ${escapeHtml(ex.correction)}</div>` : ""}
        ${ex.fullSentence ? `<div style="margin-bottom:4px;font-style:italic;color:var(--text);">"${escapeHtml(ex.fullSentence)}"</div>` : ""}
        <div style="color:var(--text-muted);">${escapeHtml(ex.explain)}</div>`;
      box.classList.remove("hidden");
      if ($("btn-gr-speak-full")) {
        $("btn-gr-speak-full").onclick = () => speakEnglish(speakSentence);
      }
    }
    if (nextBtn) {
      nextBtn.textContent = grammarSession.idx + 1 >= grammarSession.queue.length
        ? "Xem kết quả (Enter) →"
        : "Câu tiếp theo (Enter) →";
      nextBtn.classList.remove("hidden");
    }
    if ($("grammar-score-label")) {
      $("grammar-score-label").innerHTML = `${ico("check", "ico-green")}<span>${grammarSession.correct}</span><span class="stat-sep">·</span>${ico("x", "ico-red")}<span>${grammarSession.wrong}</span>`;
    }
  }

  function renderGrammarQuestion() {
    if (!grammarSession || grammarSession.idx >= grammarSession.queue.length) {
      finishGrammarPractice();
      return;
    }
    const ex = grammarSession.queue[grammarSession.idx];
    grammarSession.answered = false;
    grammarSession.waitingNext = false;

    const total = grammarSession.queue.length;
    if ($("grammar-remain-label")) $("grammar-remain-label").textContent = `${grammarSession.idx + 1} / ${total}`;
    if ($("grammar-score-label")) $("grammar-score-label").innerHTML = `${ico("check", "ico-green")}<span>${grammarSession.correct}</span><span class="stat-sep">·</span>${ico("x", "ico-red")}<span>${grammarSession.wrong}</span>`;
    if ($("grammar-progress-fill")) $("grammar-progress-fill").style.width = `${Math.round((grammarSession.idx / total) * 100)}%`;
    if ($("grammar-feedback-line")) $("grammar-feedback-line").textContent = "";
    if ($("grammar-explain-box")) $("grammar-explain-box").classList.add("hidden");
    if ($("btn-grammar-next")) $("btn-grammar-next").classList.add("hidden");

    const typeLabels = {
      identify: { text: "1. Nhận diện thì của câu", cls: "rel-tag syn" },
      mcq: { text: "2. Trắc nghiệm chia động từ", cls: "rel-tag syn" },
      fill: { text: "3. Gõ chia động từ (Điền chỗ trống)", cls: "rel-tag ant" },
      error: { text: "4. Tìm cụm từ bị sai ngữ pháp", cls: "rel-tag ant" }
    };
    const meta = typeLabels[ex.type] || typeLabels.identify;
    const tag = $("grammar-type-tag");
    if (tag) {
      tag.textContent = meta.text;
      tag.className = meta.cls;
    }

    const promptBox = $("grammar-prompt-box");
    const ansArea = $("grammar-answer-area");
    if (!promptBox || !ansArea) return;
    ansArea.innerHTML = "";

    if (ex.type === "identify" || ex.type === "mcq") {
      promptBox.textContent = ex.prompt;
      const grid = document.createElement("div");
      grid.className = "mc-grid";
      ex.choices.forEach((choice, idx) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "mc-btn";
        b.innerHTML = `<span class="mc-key">${idx + 1}</span><span>${escapeHtml(choice)}</span>`;
        b.onclick = () => {
          if (grammarSession.answered) return;
          grammarSession.answered = true;
          grammarSession.waitingNext = true;
          const ok = idx === ex.answerIndex;
          grid.querySelectorAll(".mc-btn").forEach((btn, bi) => {
            btn.disabled = true;
            if (bi === ex.answerIndex) btn.classList.add("correct");
            else if (bi === idx && !ok) btn.classList.add("wrong");
          });
          recordGrammarAnswer(ex, ok);
          showGrammarExplanation(ex, ok, ex.choices[ex.answerIndex]);
        };
        grid.appendChild(b);
      });
      ansArea.appendChild(grid);
    } else if (ex.type === "fill") {
      promptBox.textContent = ex.prompt;
      const form = document.createElement("form");
      form.className = "typing-box";
      form.innerHTML = `
        <input id="grammar-fill-input" type="text" class="typing-input" placeholder="Gõ động từ đã chia (vd: am doing, didn't go)..." autocomplete="off" spellcheck="false" />
        <button type="submit" class="btn btn-primary">Kiểm tra (Enter)</button>`;
      form.onsubmit = (ev) => {
        ev.preventDefault();
        if (grammarSession.answered) {
          grammarSession.idx++;
          renderGrammarQuestion();
          return;
        }
        const inp = $("grammar-fill-input");
        const val = inp ? inp.value.trim() : "";
        if (!val) return;
        grammarSession.answered = true;
        grammarSession.waitingNext = true;
        const ok = checkFillAnswer(val, ex.answers);
        if (inp) {
          inp.disabled = true;
          inp.style.borderColor = ok ? "var(--green)" : "var(--red)";
        }
        recordGrammarAnswer(ex, ok);
        showGrammarExplanation(ex, ok, ex.answers[0]);
      };
      ansArea.appendChild(form);
      setTimeout(() => $("grammar-fill-input")?.focus(), 20);
    } else if (ex.type === "error") {
      promptBox.textContent = "Bấm vào cụm từ (A/B/C/D) bị sai thì hoặc sai ngữ pháp:";
      const sentDiv = document.createElement("div");
      sentDiv.className = "grammar-error-sentence";
      ex.segments.forEach((seg) => {
        if (!seg.opt) {
          sentDiv.appendChild(document.createTextNode(seg.text));
        } else {
          const tok = document.createElement("button");
          tok.type = "button";
          tok.className = "grammar-err-token";
          tok.dataset.opt = seg.opt;
          tok.innerHTML = `<span>${escapeHtml(seg.text)}</span><sup>(${seg.opt})</sup>`;
          tok.onclick = () => {
            if (grammarSession.answered) return;
            grammarSession.answered = true;
            grammarSession.waitingNext = true;
            const ok = seg.opt === ex.wrongOpt;
            sentDiv.querySelectorAll(".grammar-err-token").forEach((b) => {
              b.disabled = true;
              if (b.dataset.opt === ex.wrongOpt) b.classList.add("correct");
              else if (b.dataset.opt === seg.opt && !ok) b.classList.add("wrong");
            });
            recordGrammarAnswer(ex, ok);
            showGrammarExplanation(ex, ok, `(${ex.wrongOpt}) ${ex.correction}`);
          };
          sentDiv.appendChild(tok);
        }
      });
      ansArea.appendChild(sentDiv);
    }
  }

  function finishGrammarPractice() {
    if (!grammarSession) return;
    const { correct, wrong, tenseResults } = grammarSession;
    const total = correct + wrong;
    const acc = total ? Math.round((correct * 100) / total) : 0;
    const weakTenses = Object.entries(tenseResults)
      .filter(([, st]) => st.wrong > 0)
      .map(([tid, st]) => ({ tid, name: global.LexGrammarData.getTenseById(tid).nameVi, wrong: st.wrong }));

    $("grammar-play-area")?.classList.add("hidden");
    $("grammar-completion-area")?.classList.remove("hidden");
    if ($("gr-comp-correct")) $("gr-comp-correct").textContent = `${correct}`;
    if ($("gr-comp-wrong")) $("gr-comp-wrong").textContent = `${wrong}`;
    if ($("gr-comp-acc")) $("gr-comp-acc").textContent = `${acc}%`;

    const summaryLines = weakTenses.length
      ? `Thì cần ôn lại thêm: ${weakTenses.map((w) => `${w.name} (${w.wrong} lỗi)`).join(", ")}.`
      : "Tuyệt vời! Bạn đã trả lời đúng toàn bộ câu hỏi trong phiên này.";
    if ($("gr-comp-summary")) $("gr-comp-summary").textContent = summaryLines;

    const actions = $("gr-comp-actions");
    if (actions) {
      actions.innerHTML = "";
      const btnAgain = document.createElement("button");
      btnAgain.className = "btn btn-primary";
      btnAgain.innerHTML = `${ico("repeat")}<span>Luyện phiên mới</span>`;
      btnAgain.onclick = () => {
        const { scope, type, queue } = grammarSession;
        startGrammarPractice({ scope, type, count: Math.max(queue.length, 5) });
      };
      actions.appendChild(btnAgain);

      if (getGrammarProgress().mistakes.length > 0) {
        const btnMist = document.createElement("button");
        btnMist.className = "btn btn-amber";
        btnMist.innerHTML = `${ico("alert")}<span>Ôn câu sai (${getGrammarProgress().mistakes.length})</span>`;
        btnMist.onclick = () => startGrammarPractice({ scope: "mistakes", type: "mixed", count: 20 });
        actions.appendChild(btnMist);
      }

      const btnBack = document.createElement("button");
      btnBack.className = "btn btn-outline";
      btnBack.innerHTML = `${ico("undo")}<span>Về tùy chọn</span>`;
      btnBack.onclick = () => {
        grammarSession = null;
        $("grammar-completion-area")?.classList.add("hidden");
        $("grammar-setup-area")?.classList.remove("hidden");
        renderGrammarSetup();
      };
      actions.appendChild(btnBack);
    }

    // Record session log in stats (via LexSRS so pet rewards trigger uniformly)
    if (total > 0) {
      global.LexSRS.appendSessionLog({
        type: "grammar",
        title: grammarSession.scope === "mistakes" ? "Ôn câu sai · Ngữ pháp 12 thì" : "Ngữ pháp 12 thì",
        isSrsOrMistake: grammarSession.scope === "mistakes",
        learned_new: 0,
        correct,
        wrong,
        accuracy: acc,
        words: weakTenses.map((w) => w.name).slice(0, 4)
      });
    }
    renderStreakBadge();
    grammarSession = null;
  }

  function renderIrregularTable(query = "") {
    const tbody = $("grammar-irr-tbody");
    const countEl = $("grammar-irr-count");
    if (!tbody || !global.LexVerbs) return;
    const onlyCommon = grammarIrrMode === "common";
    const rows = global.LexVerbs.searchIrregular(query, onlyCommon);
    const totalInMode = onlyCommon && global.LexVerbs.getCommonCount
      ? global.LexVerbs.getCommonCount()
      : global.LexVerbs.getAll().length;
    document.querySelectorAll("#grammar-irr-filter-row .grammar-chip-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.irrMode === grammarIrrMode);
    });
    if (countEl) {
      countEl.textContent = `${rows.length} / ${totalInMode} động từ${onlyCommon ? " phổ biến" : ""}`;
    }
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:18px;">Không tìm thấy động từ phù hợp "${escapeHtml(query)}".</td></tr>`;
      return;
    }
    tbody.innerHTML = rows.map((v) => `
      <tr>
        <td><strong>${escapeHtml(v.v1)}</strong></td>
        <td>${escapeHtml(v.v2)}</td>
        <td>${escapeHtml(v.v3)}</td>
        <td>${escapeHtml(v.ving)}</td>
        <td>${escapeHtml(v.vi)}</td>
        <td style="white-space:nowrap;">
          <button type="button" class="grammar-mini-speak" data-speak="${escapeHtml(`${v.v1}, ${v.v2.split('/')[0].trim()}, ${v.v3.split('/')[0].trim()}`)}" title="Đọc V1-V2-V3">${ico("volume")}</button>
          <button type="button" class="grammar-mini-speak" data-dict="${escapeHtml(v.v1)}" title="Tra chi tiết">${ico("book")}</button>
        </td>
      </tr>`).join("");
    tbody.querySelectorAll("[data-speak]").forEach((b) => {
      b.onclick = () => speakEnglish(b.dataset.speak);
    });
    tbody.querySelectorAll("[data-dict]").forEach((b) => {
      b.onclick = () => openDictionaryModal(b.dataset.dict);
    });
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
    const srsTotal = summary.all.count;

    $("stat-learned-total").textContent = `${dStats.learned}`;
    $("stat-srs-total").textContent = `${srsTotal}`;
    $("stat-correct-total").textContent = `${tot.correct}`;
    $("stat-acc-total").textContent = `${acc}%`;

    // Study Streak & 12-week heatmap
    const streakInfo = renderStreakBadge();
    if (streakInfo && $("streak-heatmap-grid")) {
      $("streak-current-val").textContent = `${streakInfo.currentStreak}`;
      $("streak-longest-val").textContent = `${streakInfo.longestStreak}`;
      $("streak-total-days-val").textContent = `${streakInfo.totalActiveDays}`;
      $("streak-today-val").textContent = `${streakInfo.todayCount}`;

      const badge = $("streak-status-badge");
      if (badge) {
        badge.classList.remove("active", "at-risk", "idle");
        if (streakInfo.studiedToday && streakInfo.currentStreak > 0) {
          badge.classList.add("active");
          badge.innerHTML = `${ico("check-circle")}<span>Đã giữ chuỗi hôm nay (${streakInfo.currentStreak} ngày)</span>`;
        } else if (streakInfo.atRisk) {
          badge.classList.add("at-risk");
          badge.innerHTML = `${ico("clock")}<span>Học hôm nay để giữ chuỗi ${streakInfo.currentStreak} ngày</span>`;
        } else {
          badge.classList.add("idle");
          badge.textContent = "Bắt đầu chuỗi hôm nay";
        }
      }

      const monthsEl = $("streak-heatmap-months");
      if (monthsEl && Array.isArray(streakInfo.monthLabels)) {
        monthsEl.style.gridTemplateColumns = `repeat(${streakInfo.weeks}, minmax(0, 1fr))`;
        monthsEl.innerHTML = streakInfo.monthLabels
          .map((m) => `<span class="hm-month-lbl" style="grid-column:${m.weekIdx + 1};">${escapeHtml(m.label)}</span>`)
          .join("");
      }

      const grid = $("streak-heatmap-grid");
      grid.style.gridTemplateColumns = `repeat(${streakInfo.weeks}, minmax(0, 1fr))`;
      grid.innerHTML = streakInfo.heatmap
        .map((c) => {
          const cls = ["hm-cell", `lv-${c.level}`];
          if (c.isToday) cls.push("is-today");
          if (c.isFuture) cls.push("is-future");
          const tip = c.isFuture ? `${c.label} (${c.date})` : `${c.label} (${c.date}): ${c.count} lượt`;
          return `<span class="${cls.join(" ")}" role="gridcell" title="${escapeHtml(tip)}"></span>`;
        })
        .join("");

      const scrollEl = grid.closest(".heatmap-scroll");
      if (scrollEl && scrollEl.scrollWidth > scrollEl.clientWidth) {
        scrollEl.scrollLeft = scrollEl.scrollWidth;
      }

      const rangeEl = $("streak-range-label");
      if (rangeEl && streakInfo.heatmap.length) {
        const first = streakInfo.heatmap[0];
        const last = streakInfo.heatmap[streakInfo.heatmap.length - 1];
        rangeEl.textContent = `${first.label} – ${last.label} (${streakInfo.weeks} tuần)`;
      }
    }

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
            <td><span class="inline-ico-label">${ico("check", "ico-green")}<span>${l.correct || 0}</span><span class="stat-sep">·</span>${ico("x", "ico-red")}<span>${l.wrong || 0}</span><span>(${l.accuracy || 0}%)</span></span></td>
            <td style="color:var(--text-muted);">${escapeHtml(wordPreview || "—")}</td>
          </tr>`;
      })
      .join("");
  }

  // ── Utilities ─────────────────────────────────────────────
  function ico(name, extraClass = "") {
    const cls = extraClass ? `ico ${extraClass}` : "ico";
    return `<svg class="${cls}" aria-hidden="true"><use href="#ico-${name}"></use></svg>`;
  }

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
    document.querySelectorAll(".deck-bar.popover-open, .app-header.popover-open").forEach((el) => {
      el.classList.remove("popover-open");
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
        const host = btn.closest(".deck-bar, .app-header");
        if (host) host.classList.add("popover-open");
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
    setupPopover("btn-mode-switcher", "mode-switcher-popover");
    setupPopover("btn-log-menu", "log-menu-popover");
    setupPopover("btn-vocab-srs", "vocab-srs-popover");
    setupPopover("btn-deck-more", "deck-more-popover");
    setupPopover("btn-quiz-deck-picker", "quiz-deck-popover");
    setupPopover("btn-quiz-more", "quiz-more-popover");
    setupPopover("btn-rel-deck-picker", "rel-deck-popover");
    setupPopover("btn-rel-srs", "rel-srs-popover");
    setupPopover("btn-rel-more", "rel-more-popover");
    setupPopover("btn-grammar-more", "grammar-more-popover");

    // Quiz & Relations file manager popover controls
    if ($("quiz-deck-search")) {
      $("quiz-deck-search").oninput = (e) => {
        quizDeckSearchQuery = e.target.value.trim().toLowerCase();
        renderQuizDeckList();
      };
    }
    if ($("btn-quiz-select-all")) {
      $("btn-quiz-select-all").onclick = () => {
        const qDecks = global.LexStorage.getState().quiz_decks || {};
        Object.keys(qDecks).forEach((n) => {
          if (!quizDeckSearchQuery || (qDecks[n].sourceName || n).toLowerCase().includes(quizDeckSearchQuery)) {
            qDecks[n].selected = true;
          }
        });
        global.LexStorage.saveState(true);
        renderQuizDeckList();
        rebuildCombinedQuizPool();
      };
    }
    if ($("btn-quiz-clear-all")) {
      $("btn-quiz-clear-all").onclick = () => {
        const qDecks = global.LexStorage.getState().quiz_decks || {};
        Object.keys(qDecks).forEach((n) => {
          if (!quizDeckSearchQuery || (qDecks[n].sourceName || n).toLowerCase().includes(quizDeckSearchQuery)) {
            qDecks[n].selected = false;
          }
        });
        global.LexStorage.saveState(true);
        renderQuizDeckList();
        rebuildCombinedQuizPool();
      };
    }
    if ($("btn-quiz-picker-open")) {
      $("btn-quiz-picker-open").onclick = () => $("btn-quiz-load").click();
    }
    if ($("btn-quiz-picker-ai")) {
      $("btn-quiz-picker-ai").onclick = () => { if ($("btn-quiz-ai")) $("btn-quiz-ai").click(); };
    }

    if ($("rel-deck-search")) {
      $("rel-deck-search").oninput = (e) => {
        relDeckSearchQuery = e.target.value.trim().toLowerCase();
        renderRelationsSetup();
      };
    }
    if ($("btn-rel-select-all")) {
      $("btn-rel-select-all").onclick = () => {
        const store = global.LexStorage.getState()[getRelDeckStoreKey()] || {};
        Object.keys(store).forEach((n) => {
          if (!relDeckSearchQuery || (store[n].sourceName || n).toLowerCase().includes(relDeckSearchQuery)) {
            store[n].selected = true;
          }
        });
        global.LexStorage.saveState(true);
        renderRelationsSetup();
      };
    }
    if ($("btn-rel-clear-all")) {
      $("btn-rel-clear-all").onclick = () => {
        const store = global.LexStorage.getState()[getRelDeckStoreKey()] || {};
        Object.keys(store).forEach((n) => {
          if (!relDeckSearchQuery || (store[n].sourceName || n).toLowerCase().includes(relDeckSearchQuery)) {
            store[n].selected = false;
          }
        });
        global.LexStorage.saveState(true);
        renderRelationsSetup();
      };
    }
    if ($("btn-rel-picker-open")) {
      $("btn-rel-picker-open").onclick = () => $("btn-rel-load").click();
    }
    if ($("btn-rel-picker-ai")) {
      $("btn-rel-picker-ai").onclick = () => { if ($("btn-rel-ai")) $("btn-rel-ai").click(); };
    }
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".popover-wrap")) closeAllPopovers();
    });

    // Quiz timer input enable/disable sync
    const qTimerChk = $("quiz-timer-check");
    const qTimerSecs = $("quiz-timer-secs");
    if (qTimerChk && qTimerSecs) {
      qTimerSecs.disabled = !qTimerChk.checked;
      qTimerChk.onchange = () => { qTimerSecs.disabled = !qTimerChk.checked; };
    }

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

    // 12 Tenses Grammar tab listeners
    document.querySelectorAll("#grammar-subnav .grammar-sub-btn").forEach((b) => {
      b.onclick = () => switchGrammarSubView(b.dataset.gview);
    });
    if ($("btn-grammar-quick-practice")) {
      $("btn-grammar-quick-practice").onclick = () => {
        switchGrammarSubView("practice");
        startGrammarPractice({ scope: "all", type: "mixed", count: 10 });
      };
    }
    if ($("grammar-scope-select")) $("grammar-scope-select").onchange = renderGrammarSetup;
    if ($("grammar-type-select")) $("grammar-type-select").onchange = renderGrammarSetup;
    if ($("btn-grammar-start")) {
      $("btn-grammar-start").onclick = () => {
        const scope = ($("grammar-scope-select") && $("grammar-scope-select").value) || "all";
        const type = ($("grammar-type-select") && $("grammar-type-select").value) || "mixed";
        const count = Number(($("grammar-count-select") && $("grammar-count-select").value) || 10);
        startGrammarPractice({ scope, type, count });
      };
    }
    if ($("btn-grammar-mistakes")) {
      $("btn-grammar-mistakes").onclick = () => {
        switchGrammarSubView("practice");
        startGrammarPractice({ scope: "mistakes", type: "mixed", count: 20 });
      };
    }
    if ($("btn-grammar-stop")) {
      $("btn-grammar-stop").onclick = () => {
        if (grammarSession && (grammarSession.correct + grammarSession.wrong) > 0) {
          finishGrammarPractice();
          return;
        }
        grammarSession = null;
        $("grammar-play-area")?.classList.add("hidden");
        $("grammar-setup-area")?.classList.remove("hidden");
        renderGrammarSetup();
      };
    }
    if ($("btn-grammar-next")) {
      $("btn-grammar-next").onclick = () => {
        if (!grammarSession) return;
        grammarSession.idx++;
        renderGrammarQuestion();
      };
    }
    if ($("grammar-irr-search")) {
      $("grammar-irr-search").oninput = (e) => renderIrregularTable(e.target.value);
    }
    document.querySelectorAll("#grammar-irr-filter-row .grammar-chip-btn").forEach((b) => {
      b.onclick = () => {
        grammarIrrMode = b.dataset.irrMode || "all";
        renderIrregularTable($("grammar-irr-search") ? $("grammar-irr-search").value : "");
      };
    });

    // AI prompt tabs, copy buttons & direct import modals (Vocab + Relations + Quiz + 12 Tenses)
    renderVocabPromptBox("convert");
    renderRelPromptBox("convert");
    renderQuizPromptBox("convert");
    renderGrammarPromptBox("convert");
    document.querySelectorAll("#vocab-prompt-tabs .grammar-chip-btn").forEach((b) => {
      b.onclick = () => renderVocabPromptBox(b.dataset.vprompt);
    });
    document.querySelectorAll("#rel-prompt-tabs .grammar-chip-btn").forEach((b) => {
      b.onclick = () => renderRelPromptBox(b.dataset.rprompt);
    });
    document.querySelectorAll("#quiz-prompt-tabs .grammar-chip-btn").forEach((b) => {
      b.onclick = () => renderQuizPromptBox(b.dataset.qprompt);
    });
    document.querySelectorAll("#grammar-prompt-tabs .grammar-chip-btn").forEach((b) => {
      b.onclick = () => renderGrammarPromptBox(b.dataset.gprompt);
    });
    if ($("btn-vocab-copy-prompt")) {
      $("btn-vocab-copy-prompt").onclick = () => copyTextToClipboard($("vocab-prompt-text")?.textContent || "", "Prompt Từ vựng");
    }
    if ($("btn-rel-copy-prompt")) {
      $("btn-rel-copy-prompt").onclick = () => copyTextToClipboard($("rel-prompt-text")?.textContent || "", relMode === "synonym" ? "Prompt Đồng nghĩa" : "Prompt Trái nghĩa");
    }
    if ($("btn-quiz-copy-prompt")) {
      $("btn-quiz-copy-prompt").onclick = () => copyTextToClipboard($("quiz-prompt-text")?.textContent || "", "Prompt Trắc nghiệm");
    }
    if ($("btn-grammar-copy-prompt")) {
      $("btn-grammar-copy-prompt").onclick = () => copyTextToClipboard($("grammar-prompt-text")?.textContent || "", "Prompt 12 Thì");
    }
    if ($("btn-deck-ai")) $("btn-deck-ai").onclick = openVocabPasteAiModal;
    if ($("btn-vocab-paste-ai")) $("btn-vocab-paste-ai").onclick = openVocabPasteAiModal;
    if ($("btn-rel-ai")) $("btn-rel-ai").onclick = openRelPasteAiModal;
    if ($("btn-rel-guide")) $("btn-rel-guide").onclick = openRelGuideModal;
    if ($("btn-rel-paste-ai")) $("btn-rel-paste-ai").onclick = openRelPasteAiModal;
    if ($("btn-quiz-ai")) $("btn-quiz-ai").onclick = openQuizPasteAiModal;
    if ($("btn-quiz-paste-ai")) $("btn-quiz-paste-ai").onclick = openQuizPasteAiModal;
    if ($("btn-grammar-paste-ai")) $("btn-grammar-paste-ai").onclick = openGrammarImportAiModal;
    if ($("btn-grammar-clear-ai")) {
      $("btn-grammar-clear-ai").onclick = () => {
        const gp = getGrammarProgress();
        if (!gp.custom_exercises.length) return;
        const customIds = new Set(gp.custom_exercises.map((x) => x.id));
        gp.custom_exercises = [];
        gp.mistakes = gp.mistakes.filter((id) => !customIds.has(id));
        global.LexStorage.saveState(true);
        if ($("grammar-scope-select")?.value === "custom") $("grammar-scope-select").value = "all";
        renderGrammarSetup();
        showToast("Đã xóa toàn bộ đề AI tự thêm.", "info");
      };
    }

    $("btn-personalize").onclick = () => openPersonalizeModal("appearance");
    if ($("btn-edit-profile-quick")) $("btn-edit-profile-quick").onclick = () => openPersonalizeModal("profile");
    if ($("header-streak-pill")) $("header-streak-pill").onclick = () => switchTab("stats");
    if ($("header-pet-pill")) $("header-pet-pill").onclick = () => global.LexPet?.openPetHubModal("care");
    $("btn-donate-footer").onclick = openDonateModal;
    $("input-log-file").onchange = (e) => {
      if (e.target.files[0]) handleImportLogFile(e.target.files[0]);
      e.target.value = "";
    };

    // SRS stage cards
    $("btn-dictation").onclick = openDictationModal;
    ["all", ...REVIEW_STAGES].forEach((stage) => {
      $(`srs-card-${stage}`).onclick = () => onClickReviewStage(stage);
    });
    $("srs-card-mistake").onclick = () => {
      if (!getMistakes().length) {
        showToast("Chưa có từ nào sai! Cố lên!", "info");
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
          title: "Xác nhận xóa bộ từ",
      icon: "trash",
          bodyHtml: `<p style="color:var(--text-muted);">Bạn có chắc muốn xóa bộ từ <strong>${escapeHtml(displayName)}</strong> và tiến độ của bộ này khỏi danh sách?</p>`,
          actions: [
            {
              label: "Xóa bộ từ",
          icon: "trash",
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
        title: "Xác nhận đặt lại tiến độ",
      icon: "alert",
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
    $("btn-speak-front").onclick = (e) => speakCurrentWord(e);
    $("btn-speak-back").onclick = (e) => {
      if (trainer?.current?.example) speakEnglish(trainer.current.example, e);
      else speakCurrentWord(e);
    };
    $("btn-speak-mc").onclick = (e) => speakCurrentWord(e);
    if ($("btn-dict-front")) $("btn-dict-front").onclick = (e) => openDictionaryModal(trainer?.current?.en, e);
    if ($("btn-dict-back")) $("btn-dict-back").onclick = (e) => openDictionaryModal(trainer?.current?.en, e);
    if ($("btn-dict-mc")) $("btn-dict-mc").onclick = (e) => openDictionaryModal(trainer?.current?.en, e);
    $("typing-form").onsubmit = (e) => {
      e.preventDefault();
      onTypingSubmit();
    };
    if ($("btn-typing-hint")) $("btn-typing-hint").onclick = revealTypingHint;
    if ($("btn-typing-speak")) {
      $("btn-typing-speak").onclick = () => {
        speakCurrentWord();
        const inp = $("typing-input");
        if (inp) inp.focus();
      };
    }
    if ($("btn-focus-mode")) $("btn-focus-mode").onclick = () => toggleFocusMode();
    if ($("btn-exit-focus")) $("btn-exit-focus").onclick = () => toggleFocusMode(false);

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
        title: "Tạo file từ vựng mới",
      icon: "file",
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
        title: "Tạo file đề trắc nghiệm mới",
      icon: "file",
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
      $("quiz-file-label").textContent = `Quiz Mistakes (${mistakes.length} câu)`;
      $("quiz-num-slider").max = String(Math.max(1, mistakes.length));
      $("quiz-num-slider").value = String(Math.min(10, mistakes.length));
      $("quiz-num-val").textContent = $("quiz-num-slider").value;
      $("btn-quiz-start").disabled = false;
      startQuizSession();
    };
    if ($("btn-quiz-relink")) {
      $("btn-quiz-relink").onclick = () => {
        const qDecks = global.LexStorage.getState().quiz_decks || {};
        const selected = Object.keys(qDecks).filter((n) => qDecks[n].selected);
        if (!selected.length) return;
        relinkDeckFromPicker("quiz", selected[0]);
      };
    }
    if ($("btn-quiz-sample")) {
      $("btn-quiz-sample").onclick = () => {
        const rows = [
          { question: "She ___ to school every day.", answer: "B", A: "go", B: "goes", C: "going", D: "went" },
          { question: "They ___ dinner when I arrived.", answer: "C", A: "have", B: "had", C: "were having", D: "will have" },
          { question: "I have lived here ___ 2020.", answer: "A", A: "since", B: "for", C: "in", D: "at" },
          { question: "By next week, she ___ the project.", answer: "D", A: "finishes", B: "finished", C: "will finish", D: "will have finished" },
          { question: "If it rains tomorrow, we ___ at home.", answer: "B", A: "stay", B: "will stay", C: "stayed", D: "have stayed" }
        ];
        global.LexStorage.downloadCsvFile("mau_trac_nghiem.csv", ["question", "answer", "A", "B", "C", "D"], rows);
        showToast("Đã tải file mẫu mau_trac_nghiem.csv!", "success");
      };
    }
    if ($("btn-quiz-reset-mistakes")) {
      $("btn-quiz-reset-mistakes").onclick = () => {
        openModal({
          title: "Đặt lại danh sách câu sai",
          icon: "alert",
          bodyHtml: `<p style="color:var(--text-muted);">Bạn có chắc muốn xóa toàn bộ câu sai đang lưu của chế độ <strong>Trắc nghiệm</strong>?</p>`,
          actions: [
            {
              label: "Xóa câu sai",
              cls: "btn-danger",
              onClick: () => {
                global.LexStorage.getState().quiz_mistakes = [];
                global.LexStorage.saveState(true);
                updateQuizMistakeBadge();
                showToast("Đã đặt lại danh sách câu sai Trắc nghiệm!", "info");
              }
            },
            { label: "Hủy", cls: "btn-outline" }
          ]
        });
      };
    }
    if ($("btn-quiz-delete")) {
      $("btn-quiz-delete").onclick = () => {
        const qDecks = global.LexStorage.getState().quiz_decks || {};
        const selected = Object.keys(qDecks).filter((n) => qDecks[n].selected);
        if (!selected.length) return;
        openModal({
          title: "Xóa bộ đề đang chọn",
          icon: "trash",
          bodyHtml: `<p style="color:var(--text-muted);">Bạn có chắc muốn xóa <strong>${selected.length}</strong> bộ đề đang chọn?</p>`,
          actions: [
            {
              label: "Xóa",
              cls: "btn-danger",
              onClick: async () => {
                for (const id of selected) await deleteDeckByKind("quiz", id);
                showToast(`Đã xóa ${selected.length} bộ đề.`, "info");
              }
            },
            { label: "Hủy", cls: "btn-outline" }
          ]
        });
      };
    }
    $("quiz-num-slider").oninput = (e) => {
      $("quiz-num-val").textContent = e.target.value;
    };
    $("btn-quiz-start").onclick = startQuizWithVerify;
    $("btn-quiz-stop").onclick = finishQuizSession;

    // Synonyms & Antonyms Tab
    ["all", ...REVIEW_STAGES].forEach((stage) => {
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
    if ($("btn-rel-relink")) {
      $("btn-rel-relink").onclick = () => {
        const store = global.LexStorage.getState()[getRelDeckStoreKey()] || {};
        const selected = Object.keys(store).filter((n) => store[n].selected);
        if (!selected.length) return;
        relinkDeckFromPicker(relMode, selected[0]);
      };
    }
    if ($("btn-rel-delete")) {
      $("btn-rel-delete").onclick = () => {
        const store = global.LexStorage.getState()[getRelDeckStoreKey()] || {};
        const selected = Object.keys(store).filter((n) => store[n].selected);
        if (!selected.length) return;
        openModal({
          title: "Xóa file đang chọn",
          icon: "trash",
          bodyHtml: `<p style="color:var(--text-muted);">Bạn có chắc muốn xóa <strong>${selected.length}</strong> file ${relMode === "synonym" ? "Đồng nghĩa" : "Trái nghĩa"} đang chọn?</p>`,
          actions: [
            {
              label: "Xóa",
              cls: "btn-danger",
              onClick: async () => {
                for (const id of selected) await deleteDeckByKind(relMode, id);
                showToast(`Đã xóa ${selected.length} file.`, "info");
              }
            },
            { label: "Hủy", cls: "btn-outline" }
          ]
        });
      };
    }
    if ($("btn-grammar-reset")) {
      $("btn-grammar-reset").onclick = () => {
        openModal({
          title: "Đặt lại tiến độ 12 thì",
          icon: "alert",
          bodyHtml: `<p style="color:var(--text-muted);">Bạn có chắc muốn đặt lại toàn bộ dấu <strong>Đã nắm</strong>, thống kê và câu sai của <strong>12 thì</strong>? (Đề AI tự thêm vẫn được giữ nguyên.)</p>`,
          actions: [
            {
              label: "Đặt lại",
              cls: "btn-danger",
              onClick: () => {
                const gp = getGrammarProgress();
                gp.mastered = {};
                gp.tense_stats = {};
                gp.mistakes = [];
                global.LexStorage.saveState(true);
                renderGrammarTab();
                showToast("Đã đặt lại tiến độ 12 thì!", "info");
              }
            },
            { label: "Hủy", cls: "btn-outline" }
          ]
        });
      };
    }
    $("btn-rel-limit").onclick = openRelLimitModal;
    $("btn-rel-review").onclick = openRelReviewModal;
    $("btn-rel-extra").onclick = () =>
      startRelWithVerify({ sourceType: "daily", studyMode: "daily", extraBatch: true });
    $("btn-rel-reset").onclick = () => {
      const label = relMode === "synonym" ? "Đồng nghĩa" : "Trái nghĩa";
      openModal({
        title: `Đặt lại tiến độ ${label}`,
      icon: "alert",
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
        title: isSyn ? "Tạo file Đồng nghĩa mới" : "Tạo file Trái nghĩa mới",
      icon: "file",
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
      global.LexStorage.downloadCsvFile(
        "lexflow_srs_words.csv",
        ["word", "type", "meaning", "example", "translate_example", "stage", "due", "stability_days", "difficulty", "lapses"],
        global.LexSRS.getSrsExportRows()
      );
      showToast("Đã xuất danh sách từ đang ôn SRS!", "success");
    };

    // Global Keyboard Shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeAllPopovers();
        if (!isModalOpen() && document.body.classList.contains("focus-mode")) {
          toggleFocusMode(false);
          return;
        }
      }
      if (isModalOpen()) {
        if (e.key === "Escape") closeModal();
        return;
      }

      const tag = (document.activeElement && document.activeElement.tagName || "").toLowerCase();
      const isInput = tag === "input" || tag === "textarea" || tag === "select";

      if (
        e.key === "Tab" &&
        activeTab === "learn" &&
        !sessionCompleted &&
        trainer &&
        trainer.currentStyle === "typing" &&
        !waitingForNext &&
        document.activeElement === $("typing-input")
      ) {
        e.preventDefault();
        revealTypingHint();
        return;
      }

      if (!isInput && (e.key === "f" || e.key === "F")) {
        e.preventDefault();
        toggleFocusMode();
        return;
      }

      if (!isInput && (e.key === "t" || e.key === "T")) {
        e.preventDefault();
        openDictionaryModal(getCurrentStudyWord());
        return;
      }

      // Shortcuts for 12 English Tenses Practice
      if (activeTab === "grammar" && grammarSession && !$("grammar-play-area").classList.contains("hidden")) {
        const curEx = grammarSession.queue[grammarSession.idx];
        if ((e.key === " " || e.code === "Space" || e.key === "Enter") && grammarSession.waitingNext) {
          e.preventDefault();
          grammarSession.idx++;
          renderGrammarQuestion();
          return;
        }
        if (!isInput && !grammarSession.answered && curEx) {
          const mapKeys = { "1": 0, "2": 1, "3": 2, "4": 3, "a": 0, "b": 1, "c": 2, "d": 3 };
          const idx = mapKeys[String(e.key).toLowerCase()];
          if (idx !== undefined) {
            if (curEx.type === "identify" || curEx.type === "mcq") {
              const btns = $("grammar-answer-area").querySelectorAll(".mc-btn");
              if (btns[idx]) {
                e.preventDefault();
                btns[idx].click();
                return;
              }
            } else if (curEx.type === "error") {
              const toks = $("grammar-answer-area").querySelectorAll(".grammar-err-token");
              if (toks[idx]) {
                e.preventDefault();
                toks[idx].click();
                return;
              }
            }
          }
        }
        if (!isInput && grammarSession.answered && (e.key === "r" || e.key === "R") && curEx) {
          const s = curEx.fullSentence || (curEx.type === "identify" ? curEx.prompt : "");
          if (s) speakEnglish(s);
          return;
        }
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

      if (e.code === "Space" && e.ctrlKey && trainer.step === STEP_DICTATION) {
        e.preventDefault();
        speakCurrentWord();
        return;
      }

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
        speakCurrentWord();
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
    if (global.LexPet && typeof global.LexPet.syncFromState === "function") {
      global.LexPet.syncFromState();
    }

    const state = global.LexStorage.getState();
    if (state.active_deck_id && state.decks[state.active_deck_id]) {
      const stats = getDeckStats(state.active_deck_id);
      if (stats.today_learned < stats.daily_limit) {
        startTrainer({ sourceType: "deck", deckId: state.active_deck_id, studyMode: "daily" });
      } else {
        $("learn-empty-view").classList.add("hidden");
        trainer = new WordTrainer({ sourceType: "deck", deckId: state.active_deck_id, studyMode: "daily" });
        showCompletionView();
        $("direction-banner").textContent = "Đã hoàn thành mục tiêu hôm nay! Chọn Học tiếp hoặc Ôn tập SRS phía trên.";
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
      showVocabSourceBanner(`Bộ "${res.name}" có liên kết tới file gốc — bấm "Kiểm tra file gốc" để xác nhận đường dẫn hoặc chọn lại file.`);
    } else if (res.status === "updated") {
      renderInitialView();
      showToast(`Đã tự động cập nhật nội dung mới từ "${res.name}"!`, "info");
    } else {
      hideVocabSourceBanner();
    }
  }

  global.LexUI = {
    openModal,
    closeModal,
    showToast,
    ico,
    escapeHtml,
    getSettings
  };

  async function bootstrap() {
    wireEvents();
    await global.LexStorage.initState();
    renderInitialView();
    if (global.LexPet && typeof global.LexPet.init === "function") {
      global.LexPet.init();
    }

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

  // Cài như ứng dụng & mở offline: chỉ có khi chạy qua http(s), mở bằng file:// thì bỏ qua
  function setupPwa() {
    if (!/^https?:$/.test(location.protocol)) return;
    const link = document.createElement("link");
    link.rel = "manifest";
    link.href = "manifest.webmanifest";
    document.head.appendChild(link);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
  document.addEventListener("DOMContentLoaded", setupPwa);
})(window);
