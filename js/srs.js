/**
 * srs.js — Core LexFlow Algorithms (Ported 1:1 from newword_backend.py)
 * - Lịch ôn từng từ: SRS tới 7 ngày rồi FSRS-6 (xem fsrs.js)
 * - Daily Pacing & Deck Progress Memory
 * - 4-Step Reflex Ladder (Flashcard -> Multiple Choice -> Typing English -> Listen & Type)
 * - Smart answer matching & session log recording
 */
(function (global) {
  "use strict";

  const FSRS = global.LexFSRS;
  const { RATING } = FSRS;

  // Nhóm hiển thị theo mốc; "all" = mọi thẻ, dùng cho nút "Ôn hôm nay"
  const REVIEW_STAGES = ["learning", "d1", "d3", "d7", "fsrs"];
  const STAGE_LABELS = {
    all: "Ôn hôm nay",
    learning: "Đang học",
    d1: "1 ngày",
    d3: "3 ngày",
    d7: "7 ngày",
    fsrs: "Trên 7 ngày (FSRS)"
  };
  const REVIEW_BATCH_SIZE = 20;

  const STEP_FLASHCARD = 1;
  const STEP_MC = 2;
  const STEP_TYPING_EN = 3;
  const STEP_DICTATION = 4;

  const STEP_TITLES = {
    1: "1. Flashcard (Học từ)",
    2: "2. Trắc nghiệm (Anh ➔ Việt)",
    3: "3. Gõ phản xạ (Việt ➔ Anh)",
    4: "4. Nghe & gõ lại"
  };

  const DEFAULT_DAILY_LIMIT = 15;

  const FALLBACK_POOL = [
    { word: "book", type: "n", meaning: "quyển sách" },
    { word: "computer", type: "n", meaning: "máy tính" },
    { word: "water", type: "n", meaning: "nước" },
    { word: "happy", type: "adj", meaning: "vui vẻ" },
    { word: "learn", type: "v", meaning: "học tập" },
    { word: "friend", type: "n", meaning: "bạn bè" },
    { word: "future", type: "n", meaning: "tương lai" },
    { word: "strong", type: "adj", meaning: "mạnh mẽ" }
  ];

  function norm(text) {
    return String(text || "").trim().toLowerCase();
  }

  function toLocalDateStr(d = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function toLocalIso(d = new Date()) {
    const pad = (n, len = 2) => String(n).padStart(len, "0");
    return (
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
      `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
    );
  }

  function normalizeWordObj(w) {
    const en = (w.en || w.word || "").trim();
    const vi = (w.vi || w.meaning || "").trim();
    const pos = (w.pos || w.type || "").trim();
    const ex = (w.example || "").trim();
    const exVi = (w.example_vi || w.translate_example || "").trim();
    const out = {
      word: en,
      type: pos,
      meaning: vi,
      example: ex,
      translate_example: exVi,
      en,
      vi,
      pos,
      example_vi: exVi
    };
    if (w.audio) out.audio = w.audio;
    if (w.image) out.image = w.image;
    return out;
  }

  // Bản gọn để lưu trữ (không lặp en/vi/pos)
  function toStoredWord(raw) {
    const w = normalizeWordObj(raw);
    const out = {
      word: w.word,
      type: w.type,
      meaning: w.meaning,
      example: w.example,
      translate_example: w.translate_example
    };
    if (w.audio) out.audio = w.audio;
    if (w.image) out.image = w.image;
    return out;
  }

  function deckKeyStr(w) {
    const word = w.word || w.en || "";
    const meaning = w.meaning || w.vi || "";
    return `${norm(word)}|${norm(meaning)}`;
  }

  function appendUniqueWords(list, newWords) {
    const existingKeys = new Set(list.map(deckKeyStr));
    let added = 0;
    for (const raw of newWords) {
      const w = normalizeWordObj(raw);
      const k = deckKeyStr(w);
      if (!existingKeys.has(k)) {
        existingKeys.add(k);
        list.push(toStoredWord(w));
        added++;
      }
    }
    return added;
  }

  function removeWordFromList(list, wordObj) {
    const target = deckKeyStr(wordObj);
    return list.filter((w) => deckKeyStr(w) !== target);
  }

  // ============================================================
  // ITEM-LEVEL SRS ENGINE
  // ============================================================

  function getRetention() {
    const st = global.LexStorage.getState().settings || {};
    return Number(st.fsrsRetention) || FSRS.DEFAULT_RETENTION;
  }

  function stageOfCard(card) {
    return card.step === "review" ? REVIEW_STAGES[card.lv] : "learning";
  }

  function pickCards(cards, stage, dueOnly) {
    const now = Date.now();
    return Object.values(cards)
      .filter((c) => (stage === "all" || stageOfCard(c) === stage) && (!dueOnly || c.due <= now))
      .sort((a, b) => FSRS.currentRecall(a, now) - FSRS.currentRecall(b, now)); // dễ quên nhất trước
  }

  function summarizeCards(cards) {
    const now = Date.now();
    const result = {};
    for (const st of ["all", ...REVIEW_STAGES]) {
      result[st] = { count: 0, due_count: 0, due_time: null, is_due: false };
    }
    for (const c of Object.values(cards)) {
      for (const info of [result.all, result[stageOfCard(c)]]) {
        info.count++;
        if (c.due <= now) {
          info.due_count++;
          info.is_due = true;
        } else if (info.due_time === null || c.due < info.due_time) {
          info.due_time = c.due;
        }
      }
    }
    for (const info of Object.values(result)) {
      if (info.due_time !== null) info.due_time = new Date(info.due_time);
    }
    return result;
  }

  // Thẻ đã có lịch thì giữ nguyên: học lại (Cram) không được ghi đè hạn ôn cũ
  function addCard(cards, key, content, rating) {
    if (!key || cards[key]) return false;
    cards[key] = FSRS.newCard(content, rating);
    return true;
  }

  function addWordsToReview(words, rating = RATING.GOOD) {
    const cards = global.LexStorage.getState().srs_cards;
    let added = 0;
    for (const raw of words) {
      if (addCard(cards, deckKeyStr(raw), toStoredWord(raw), rating)) added++;
    }
    if (added) global.LexStorage.saveState(true);
    return added;
  }

  // Nạp lại file từ: cập nhật ví dụ / âm thanh / ảnh cho thẻ đã có, giữ nguyên lịch ôn
  function refreshCardContent(words) {
    const cards = global.LexStorage.getState().srs_cards;
    for (const w of words) {
      const card = cards[deckKeyStr(w)];
      if (card) card.w = toStoredWord(w);
    }
  }

  function gradeReviewWord(wordObj, rating) {
    const card = global.LexStorage.getState().srs_cards[deckKeyStr(wordObj)];
    if (!card) return;
    FSRS.gradeCard(card, rating, getRetention());
    global.LexStorage.saveState(true);
  }

  function getStageWords(stage, dueOnly = false) {
    return pickCards(global.LexStorage.getState().srs_cards, stage, dueOnly).map((c) => normalizeWordObj(c.w));
  }

  function getReviewSummary() {
    return summarizeCards(global.LexStorage.getState().srs_cards);
  }

  function getSrsExportRows() {
    return Object.values(global.LexStorage.getState().srs_cards).map((c) =>
      Object.assign({}, c.w, {
        stage: STAGE_LABELS[stageOfCard(c)],
        due: toLocalIso(new Date(c.due)).slice(0, 16),
        stability_days: c.s.toFixed(1),
        difficulty: c.d.toFixed(1),
        lapses: String(c.lapses || 0)
      })
    );
  }

  // ============================================================
  // MISTAKES
  // ============================================================

  function getMistakes() {
    return (global.LexStorage.getState().mistakes || []).map(normalizeWordObj);
  }

  function addToMistake(wordObj) {
    const state = global.LexStorage.getState();
    const added = appendUniqueWords(state.mistakes, [wordObj]);
    if (added > 0) global.LexStorage.saveState(true);
  }

  function removeFromMistake(wordObj) {
    const state = global.LexStorage.getState();
    const before = state.mistakes.length;
    state.mistakes = removeWordFromList(state.mistakes, wordObj);
    if (state.mistakes.length !== before) global.LexStorage.saveState(true);
  }

  // ============================================================
  // STATS & SESSION LOGS
  // ============================================================

  function recordStat(isCorrect) {
    const state = global.LexStorage.getState();
    const today = toLocalDateStr();
    if (!state.stats[today]) {
      state.stats[today] = { correct: 0, wrong: 0 };
    }
    if (isCorrect) state.stats[today].correct++;
    else state.stats[today].wrong++;
    global.LexStorage.saveState(true);
  }

  function getWeeklyStats() {
    const stats = global.LexStorage.getState().stats || {};
    const out = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = toLocalDateStr(d);
      const entry = stats[iso] || { correct: 0, wrong: 0 };
      const pad = (n) => String(n).padStart(2, "0");
      out.push({
        date: iso,
        label: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`,
        correct: entry.correct || 0,
        wrong: entry.wrong || 0
      });
    }
    return out;
  }

  function getTotalStats() {
    const stats = global.LexStorage.getState().stats || {};
    let correct = 0, wrong = 0;
    for (const v of Object.values(stats)) {
      correct += v.correct || 0;
      wrong += v.wrong || 0;
    }
    return { correct, wrong };
  }

  function getStudyStreakStats(weeks = 52) {
    const state = global.LexStorage.getState() || {};
    const activity = {};

    const addCount = (iso, cnt) => {
      if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      const n = Number(cnt) || 0;
      if (n <= 0) return;
      activity[iso] = Math.max(activity[iso] || 0, n);
    };

    // 1. Daily answer stats
    const stats = state.stats || {};
    for (const [iso, entry] of Object.entries(stats)) {
      addCount(iso, (entry && entry.correct || 0) + (entry && entry.wrong || 0));
    }

    // 2. Session logs (handles UTC timestamps safely into local calendar day)
    const logs = state.session_logs || [];
    for (const log of logs) {
      if (!log || !log.timestamp) continue;
      const rawTs = String(log.timestamp);
      let iso = rawTs.slice(0, 10);
      if (rawTs.endsWith("Z")) {
        const parsed = new Date(rawTs);
        if (!Number.isNaN(parsed.getTime())) iso = toLocalDateStr(parsed);
      }
      const n = Math.max(1, (log.correct || 0) + (log.wrong || 0) + (log.learned_new || 0));
      addCount(iso, n);
    }

    // 3. Per-deck daily learning history
    const deckProg = state.deck_progress || {};
    for (const rec of Object.values(deckProg)) {
      const dh = rec && rec.daily_history;
      if (!dh) continue;
      for (const [iso, cnt] of Object.entries(dh)) {
        addCount(iso, cnt);
      }
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayIso = toLocalDateStr(today);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const yesterdayIso = toLocalDateStr(yesterday);

    const todayCount = activity[todayIso] || 0;
    const studiedToday = todayCount > 0;

    // Current consecutive streak (if yesterday active and today not yet, streak stays alive at risk)
    let currentStreak = 0;
    const cursor = new Date(today);
    if (!studiedToday) {
      if ((activity[yesterdayIso] || 0) > 0) cursor.setDate(today.getDate() - 1);
    }
    if ((activity[toLocalDateStr(cursor)] || 0) > 0) {
      while ((activity[toLocalDateStr(cursor)] || 0) > 0) {
        currentStreak++;
        cursor.setDate(cursor.getDate() - 1);
      }
    }
    const atRisk = !studiedToday && currentStreak > 0;

    // Longest streak across all recorded active days (UTC midnight diff prevents DST drift)
    const activeDates = Object.keys(activity).filter((k) => activity[k] > 0).sort();
    let longestStreak = 0;
    let run = 0;
    let prevDayNum = null;
    for (const iso of activeDates) {
      const [y, m, d] = iso.split("-").map(Number);
      const dayNum = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
      if (prevDayNum !== null && dayNum === prevDayNum + 1) run++;
      else run = 1;
      if (run > longestStreak) longestStreak = run;
      prevDayNum = dayNum;
    }

    // Build full Mon–Sun weeks ending on the current week's Sunday
    const safeWeeks = Math.max(4, Math.min(53, Number(weeks) || 52));
    const monOffset = (today.getDay() + 6) % 7; // Mon=0 .. Sun=6
    const thisMonday = new Date(today);
    thisMonday.setDate(today.getDate() - monOffset);
    const startMonday = new Date(thisMonday);
    startMonday.setDate(thisMonday.getDate() - (safeWeeks - 1) * 7);

    const pad = (n) => String(n).padStart(2, "0");
    const heatmap = [];
    const monthLabels = [];
    let prevMonth = -1;
    let lastLabeledWeek = -10;
    for (let i = 0; i < safeWeeks * 7; i++) {
      const d = new Date(startMonday);
      d.setDate(startMonday.getDate() + i);
      const iso = toLocalDateStr(d);
      const count = activity[iso] || 0;
      const level = count === 0 ? 0 : count < 10 ? 1 : count < 25 ? 2 : count < 50 ? 3 : 4;
      heatmap.push({
        date: iso,
        label: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`,
        count,
        level,
        isToday: iso === todayIso,
        isFuture: d.getTime() > today.getTime()
      });
      if (i % 7 === 0) {
        const w = i / 7;
        const m = d.getMonth();
        if ((w === 0 || m !== prevMonth) && (w - lastLabeledWeek >= 3)) {
          monthLabels.push({ weekIdx: w, label: `Th${m + 1}` });
          lastLabeledWeek = w;
        }
        prevMonth = m;
      }
    }

    return {
      currentStreak,
      longestStreak,
      totalActiveDays: activeDates.length,
      studiedToday,
      atRisk,
      todayCount,
      heatmap,
      monthLabels,
      weeks: safeWeeks
    };
  }

  function appendSessionLog(entry) {
    const state = global.LexStorage.getState();
    state.session_logs.unshift(Object.assign({
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: toLocalIso(new Date())
    }, entry));
    if (global.LexPet && typeof global.LexPet.onStudySessionComplete === "function") {
      global.LexPet.onStudySessionComplete(entry);
    }
    global.LexStorage.saveState(true);
  }

  // ============================================================
  // DECK PROGRESS & PACING
  // ============================================================

  function getDeckRecord(deckId) {
    const state = global.LexStorage.getState();
    let rec = state.deck_progress[deckId];
    if (!rec) {
      rec = {
        deck_id: deckId,
        basename: deckId,
        daily_limit: DEFAULT_DAILY_LIMIT,
        last_studied_date: null,
        today_learned_count: 0,
        learned_keys: [],
        daily_history: {}
      };
      state.deck_progress[deckId] = rec;
    }

    const today = toLocalDateStr();
    if (rec.last_studied_date !== today) {
      rec.today_learned_count = 0;
      rec.last_studied_date = today;
      global.LexStorage.saveState(false);
    }
    return rec;
  }

  function getDeckStats(deckId) {
    const state = global.LexStorage.getState();
    const deck = state.decks[deckId];
    const total = deck && Array.isArray(deck.words) ? deck.words.length : 0;
    const rec = getDeckRecord(deckId);
    const learned = (rec.learned_keys || []).length;
    const todayLearned = rec.today_learned_count || 0;
    const dailyLimit = rec.daily_limit || DEFAULT_DAILY_LIMIT;
    const percent = total ? Math.floor((learned / total) * 100) : 0;
    return {
      total,
      learned,
      today_learned: todayLearned,
      daily_limit: dailyLimit,
      remaining: Math.max(0, total - learned),
      percent
    };
  }

  function setDeckDailyLimit(deckId, limit) {
    const rec = getDeckRecord(deckId);
    rec.daily_limit = Math.max(1, parseInt(limit, 10) || DEFAULT_DAILY_LIMIT);
    global.LexStorage.saveState(true);
  }

  function resetDeckProgress(deckId) {
    const rec = getDeckRecord(deckId);
    rec.learned_keys = [];
    rec.today_learned_count = 0;
    rec.daily_history = {};
    global.LexStorage.saveState(true);
  }

  function markWordLearned(deckId, wordObj) {
    const rec = getDeckRecord(deckId);
    const k = deckKeyStr(wordObj);
    const set = new Set(rec.learned_keys || []);
    const today = toLocalDateStr();
    if (!set.has(k)) {
      rec.learned_keys.push(k);
      rec.today_learned_count = (rec.today_learned_count || 0) + 1;
      rec.last_studied_date = today;
      if (!rec.daily_history[today]) rec.daily_history[today] = [];
      rec.daily_history[today].push(k);
      global.LexStorage.saveState(true);
      return true;
    }
    return false;
  }

  function getSessionWords(deckId, studyMode = "daily", extraBatch = false) {
    const state = global.LexStorage.getState();
    const deck = state.decks[deckId];
    const rawWords = deck && deck.words ? deck.words.map(normalizeWordObj) : [];

    if (studyMode === "all") {
      return { words: rawWords, status: rawWords.length ? "OK" : "EMPTY_DECK" };
    }

    const rec = getDeckRecord(deckId);
    const dailyLimit = rec.daily_limit || DEFAULT_DAILY_LIMIT;
    const todayCount = rec.today_learned_count || 0;
    const learnedSet = new Set(rec.learned_keys || []);

    if (studyMode === "learned") {
      const learnedWords = rawWords.filter((w) => learnedSet.has(deckKeyStr(w)));
      return learnedWords.length
        ? { words: learnedWords, status: "OK" }
        : { words: [], status: "NO_LEARNED_WORDS" };
    }

    if (studyMode === "today") {
      const todayStr = toLocalDateStr();
      const hist = rec.daily_history || {};
      let keys = hist[todayStr] || [];
      let dateUsed = todayStr;
      if (!keys.length) {
        const dates = Object.keys(hist).sort();
        if (dates.length) {
          dateUsed = dates[dates.length - 1];
          keys = hist[dateUsed] || [];
        }
      }
      const keySet = new Set(keys);
      const todayWords = rawWords.filter((w) => keySet.has(deckKeyStr(w)));
      return todayWords.length
        ? { words: todayWords, status: "OK", dateUsed }
        : { words: [], status: "NO_TODAY_WORDS" };
    }

    const unlearned = rawWords.filter((w) => !learnedSet.has(deckKeyStr(w)));
    if (!unlearned.length) {
      return { words: [], status: "ALL_COMPLETED" };
    }

    if (extraBatch) {
      return { words: unlearned.slice(0, dailyLimit), status: "OK" };
    }

    const remainingForToday = Math.max(0, dailyLimit - todayCount);
    if (remainingForToday <= 0) {
      return { words: [], status: "QUOTA_REACHED" };
    }

    return { words: unlearned.slice(0, remainingForToday), status: "OK" };
  }

  // ============================================================
  // ANSWER MATCHING
  // ============================================================

  function isEnglishMatch(userInput, correctWord) {
    const clean = (str) =>
      String(str || "")
        .replace(/[^a-zA-Z0-9\s\-']/g, "")
        .trim()
        .toLowerCase();
    const u = clean(userInput);
    const c = clean(correctWord);
    if (!u || !c) return false;
    if (u === c) return true;
    const withoutParen = String(correctWord || "").replace(/\s*\([^)]+\)/g, "");
    return u === clean(withoutParen);
  }

  // Khoảng cách sửa đúng 1 bước: thừa / thiếu / sai một ký tự, hoặc đảo hai ký tự kề nhau
  function isOneEditApart(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    if (a.length === b.length) {
      if (a.slice(i + 1) === b.slice(i + 1)) return true;
      return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
    }
    const [long, short] = a.length > b.length ? [a, b] : [b, a];
    return long.slice(i + 1) === short.slice(i);
  }

  function isNearEnglishMatch(userInput, correctWord) {
    const u = norm(userInput);
    if (u.length < 3 || isEnglishMatch(userInput, correctWord)) return false;
    const noParen = String(correctWord || "").replace(/\s*\([^)]+\)/g, "");
    return [norm(correctWord), norm(noParen)].some((c) => c.length >= 4 && isOneEditApart(u, c));
  }

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ============================================================
  // WORD TRAINER (4-STEP REFLEX LADDER)
  // ============================================================

  class WordTrainer {
    constructor({ sourceType, deckId = null, stage = null, studyMode = "daily", extraBatch = false, reviewAll = false, skipFlashcard = null, words = null }) {
      this.sourceType = sourceType; // "deck" | "review" | "mistake" | "dictation"
      this.deckId = deckId;
      this.stage = stage;
      this.studyMode = studyMode;
      this.extraBatch = extraBatch;
      this.sessionStatus = "OK";
      this.allRawWords = [];
      this.batchWords = [];

      const state = global.LexStorage.getState();

      if (sourceType === "deck" && deckId && state.decks[deckId]) {
        const deck = state.decks[deckId];
        this.title = deck.name || deckId;
        this.allRawWords = (deck.words || []).map(normalizeWordObj);
        const res = getSessionWords(deckId, studyMode, extraBatch);
        this.sessionStatus = res.status;
        this.batchWords = res.words;
        this.dateUsed = res.dateUsed || null;
      } else if (sourceType === "review" && stage) {
        this.title = stage === "all" ? "Ôn hôm nay" : `Ôn SRS · ${STAGE_LABELS[stage] || stage}`;
        this.allRawWords = getStageWords(stage, false);
        this.batchWords = getStageWords(stage, !reviewAll).slice(0, REVIEW_BATCH_SIZE);
        if (!this.batchWords.length) this.sessionStatus = "EMPTY_REVIEW";
      } else if (sourceType === "dictation") {
        this.title = "Nghe & gõ lại";
        this.batchWords = shuffleArray((words || []).map(normalizeWordObj)).slice(0, REVIEW_BATCH_SIZE);
        this.allRawWords = this.batchWords.slice();
      } else if (sourceType === "mistake") {
        this.title = "Ôn câu sai (Mistakes)";
        this.allRawWords = getMistakes();
        this.batchWords = this.allRawWords.slice();
        if (!this.batchWords.length) this.sessionStatus = "EMPTY_MISTAKES";
      }

      // Ôn SRS luôn bỏ qua Flashcard: xem đáp án trước thì điểm FSRS không còn phản ánh trí nhớ
      const skipFc = skipFlashcard !== null
        ? Boolean(skipFlashcard)
        : sourceType === "review" || Boolean(state.settings && state.settings.skipFlashcard);
      this.isDictation = sourceType === "dictation"; // phiên chỉ có bước nghe & gõ
      this.skippedFlashcard = skipFc;
      this.step = this.isDictation ? STEP_DICTATION : skipFc ? STEP_MC : STEP_FLASHCARD;
      this.words = skipFc ? shuffleArray(this.batchWords) : this.batchWords.slice();
      this.stepDoneCount = 0;
      this.current = null;
      this.currentMode = "en_vi";
      this.currentStyle = skipFc ? "multiple_choice" : "flashcard";

      this.correctCount = 0;
      this.wrongCount = 0;
      this.streak = 0;
      this.bestStreak = 0;

      this.passedWords = [];
      this.failedWords = [];
      this.failedKeysInSession = new Set();
      this.assistedKeys = new Set(); // đúng nhưng nhờ gợi ý hoặc sửa lỗi gõ → chấm "Khó"
      this.listenMissedKeys = new Set(); // sai ở bước 4 của lộ trình → không được lên mốc
      this.logged = false;
    }

    _isLadderStep4() {
      return this.step === STEP_DICTATION && !this.isDictation;
    }

    markAssisted() {
      if (!this.current || this._isLadderStep4()) return;
      this.assistedKeys.add(deckKeyStr(this.current));
    }

    _ratingFor(key) {
      if (this.failedKeysInSession.has(key)) return RATING.AGAIN;
      return this.assistedKeys.has(key) ? RATING.HARD : RATING.GOOD;
    }

    // Ghi nhận quên từ (chỉ chấm "Quên" một lần mỗi từ trong một phiên)
    // Sai ở bước 4 không phải là quên nghĩa: chỉ giữ từ ở nguyên mốc, không lùi
    markForgotten() {
      const key = deckKeyStr(this.current);
      if (this._isLadderStep4()) {
        this.listenMissedKeys.add(key);
        return;
      }
      if (this.failedKeysInSession.has(key)) return;
      this.failedKeysInSession.add(key);
      this.failedWords.push(this.current);
      if (this.sourceType === "review") gradeReviewWord(this.current, RATING.AGAIN);
    }

    // Qua bước 4 mới xếp lịch. Điểm trí nhớ lấy từ bước 2–3, trước khi được nghe đáp án.
    _settleWord() {
      const key = deckKeyStr(this.current);
      const rating = this._ratingFor(key);
      const held = this.listenMissedKeys.has(key);
      if (rating !== RATING.AGAIN && !held) this.passedWords.push(this.current);

      if (this.sourceType === "mistake") {
        if (!held) removeFromMistake(this.current);
      } else if (this.sourceType === "review") {
        if (rating !== RATING.AGAIN && !held) gradeReviewWord(this.current, rating);
      } else if (this.sourceType === "deck" && this.deckId) {
        if (this.studyMode !== "learned" && this.studyMode !== "today") {
          markWordLearned(this.deckId, this.current);
          addWordsToReview([this.current], rating);
        }
      }
    }

    // Số từ nhớ được nhưng bị giữ mốc vì sai bước 4
    getHeldCount() {
      return Array.from(this.listenMissedKeys).filter((k) => !this.failedKeysInSession.has(k)).length;
    }

    skipFlashcardStep() {
      if (this.step !== STEP_FLASHCARD) return false;
      this.skippedFlashcard = true;
      this.step = STEP_MC;
      this.words = shuffleArray(this.batchWords);
      this.stepDoneCount = 0;
      this.current = null;
      this.currentStyle = "multiple_choice";
      return true;
    }

    getStepInfo() {
      const total = this.batchWords.length;
      if (this.isDictation) {
        return {
          step: this.step,
          title: STEP_TITLES[this.step],
          doneInStep: this.stepDoneCount,
          totalInStep: total,
          overallDone: this.stepDoneCount,
          overallTotal: total || 1,
          style: this.currentStyle,
          direction: this.currentMode
        };
      }
      const overallDone = this.skippedFlashcard
        ? Math.max(0, this.step - STEP_MC) * total + this.stepDoneCount
        : (this.step - 1) * total + this.stepDoneCount;
      const overallTotal = total ? (this.skippedFlashcard ? 3 : 4) * total : 1;
      return {
        step: this.step,
        title: STEP_TITLES[this.step] || "",
        doneInStep: this.stepDoneCount,
        totalInStep: total,
        overallDone,
        overallTotal,
        style: this.currentStyle,
        direction: this.currentMode
      };
    }

    nextWord() {
      if (!this.words.length) {
        if (this.step < STEP_DICTATION) {
          this.step++;
          this.words = shuffleArray(this.batchWords);
          this.stepDoneCount = 0;
          return { action: "STEP_CHANGED", newStep: this.step };
        }
        this.current = null;
        return null;
      }

      this.current = normalizeWordObj(this.words.shift());
      if (this.step === STEP_FLASHCARD) {
        this.currentMode = "en_vi";
        this.currentStyle = "flashcard";
      } else if (this.step === STEP_MC) {
        this.currentMode = "en_vi";
        this.currentStyle = "multiple_choice";
      } else {
        this.currentMode = "vi_en";
        this.currentStyle = "typing";
      }
      return this.current;
    }

    getQuestion() {
      if (!this.current) return null;
      if (this.currentMode === "en_vi") {
        return { question: this.current.en, type: this.current.pos, answer: this.current.vi };
      }
      return { question: this.current.vi, type: this.current.pos, answer: this.current.en };
    }

    getChoices() {
      const q = this.getQuestion();
      if (!q) return [];
      const correct = q.answer;
      const state = global.LexStorage.getState();

      // Build distractor pool from current deck/raw words, plus active deck if reviewing
      let sourcePool = this.allRawWords.slice();
      if (sourcePool.length < 60 && state.active_deck_id && state.decks[state.active_deck_id]) {
        sourcePool = sourcePool.concat(state.decks[state.active_deck_id].words.map(normalizeWordObj));
      }

      const senses = (text) => norm(text).split(/[,;/\n]+/).map((x) => x.trim()).filter(Boolean);
      const correctSenses = new Set(senses(correct));
      const curEn = norm(this.current.en);
      const curPos = norm(this.current.pos);
      const poolSet = new Set();
      const ranked = [];
      for (const w of sourcePool) {
        const candidate = this.currentMode === "en_vi" ? w.vi : w.en;
        const key = norm(candidate);
        if (!key || key === norm(correct) || poolSet.has(key)) continue;
        // Loại đáp án cũng đúng: nghĩa khác của chính từ đó, hoặc trùng một nét nghĩa
        if (norm(w.en) === curEn || senses(candidate).some((x) => correctSenses.has(x))) continue;
        poolSet.add(key);
        const en = norm(w.en);
        let score = Math.random();
        if (curPos && norm(w.pos) === curPos) score += 2;
        if (en.slice(0, 3) === curEn.slice(0, 3)) score += 1;
        else if (en.length > 5 && en.slice(-4) === curEn.slice(-4)) score += 0.6;
        if (Math.abs(candidate.length - correct.length) <= 6) score += 0.5;
        ranked.push({ candidate, score });
      }
      // Chọn trong nhóm giống nhất để khó đoán mò, nhưng vẫn đổi giữa các lần hỏi
      const pool = ranked
        .sort((a, b) => b.score - a.score)
        .slice(0, 8)
        .map((x) => x.candidate);

      if (pool.length < 3) {
        for (const fb of FALLBACK_POOL) {
          const candidate = this.currentMode === "en_vi" ? fb.meaning : fb.word;
          if (norm(candidate) !== norm(correct) && !poolSet.has(norm(candidate))) {
            poolSet.add(norm(candidate));
            pool.push(candidate);
          }
          if (pool.length >= 6) break;
        }
      }

      const wrong = shuffleArray(pool).slice(0, Math.min(3, pool.length));
      const choices = [{ text: correct, correct: true }].concat(
        wrong.map((text) => ({ text, correct: false }))
      );
      return shuffleArray(choices);
    }

    checkAnswer(answer) {
      if (!this.current) return { isCorrect: false, word: null };
      const q = this.getQuestion();
      if (!q) return { isCorrect: false, word: null };

      const wKey = deckKeyStr(this.current);

      if (this.step === STEP_FLASHCARD) {
        this.stepDoneCount++;
        return { isCorrect: true, word: this.current };
      }

      const isCorrect =
        this.step === STEP_MC
          ? norm(answer) === norm(q.answer)
          : isEnglishMatch(answer, q.answer);

      if (isCorrect) {
        this.correctCount++;
        this.streak++;
        if (this.streak > this.bestStreak) this.bestStreak = this.streak;
        recordStat(true);
        this.stepDoneCount++;

        if (this.isDictation) {
          if (!this.failedKeysInSession.has(wKey)) this.passedWords.push(this.current);
        } else if (this.step === STEP_DICTATION) {
          this._settleWord();
        }
        return { isCorrect: true, word: this.current };
      } else {
        this.wrongCount++;
        this.streak = 0;
        recordStat(false);
        this.markForgotten();
        addToMistake(this.current);

        // Re-queue wrong word within current step
        this.words.push(this.current);
        return { isCorrect: false, word: this.current };
      }
    }

    finalizeSessionLog() {
      if (this.logged || !this.batchWords.length) return;
      this.logged = true;
      const total = this.correctCount + this.wrongCount;
      const acc = total ? Math.round((this.correctCount * 100) / total) : 0;

      let modeDesc = this.title;
      if (this.sourceType === "deck") {
        if (this.studyMode === "today") modeDesc = `Ôn từ hôm nay · ${this.title}`;
        else if (this.studyMode === "learned") modeDesc = `Ôn từ đã học · ${this.title}`;
        else if (this.studyMode === "all") modeDesc = `Học toàn bộ (Cram) · ${this.title}`;
        else modeDesc = `Học từ mới · ${this.title}`;
      }

      appendSessionLog({
        type: this.sourceType,
        title: modeDesc,
        deck_id: this.deckId,
        stage: this.stage,
        learned_new: this.sourceType === "deck" && this.studyMode === "daily" ? this.passedWords.length : 0,
        correct: this.correctCount,
        wrong: this.wrongCount,
        accuracy: acc,
        best_streak: this.bestStreak,
        words: this.batchWords.map((w) => w.en || w.word)
      });
    }
  }

  // ============================================================
  // SYNONYMS & ANTONYMS — EXPANSION, PACING, SRS & MISTAKES
  // (Completely separate from Vocabulary SRS & Mistakes)
  // ============================================================

  function expandRelationRows(rows, mode) {
    const items = [];
    const seenKeys = new Set();
    for (const row of rows || []) {
      if (mode === "antonym") {
        const base = String(row.base || "").trim();
        const ants = (row.antonyms || []).map((a) => String(a || "").trim()).filter(Boolean);
        if (!base || !ants.length) continue;
        const groupWords = [base].concat(ants);
        const rowKey = `ant_row|${norm(base)}`;
        for (const ant of ants) {
          const key = `ant|${norm(base)}|${norm(ant)}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          items.push({
            key,
            mode: "antonym",
            qWord: ant,          // Every word outside col 1 becomes a question
            answers: [base],     // Column 1 is the correct answer
            base,
            groupWords,
            rowKey
          });
        }
      } else {
        const words = (row.words || []).map((w) => String(w || "").trim()).filter(Boolean);
        if (words.length < 2) continue;
        const rowKey = `syn_row|${words.map(norm).slice().sort().join("|")}`;
        for (const w of words) {
          const others = words.filter((x) => norm(x) !== norm(w));
          if (!others.length) continue;
          const key = `syn|${rowKey}|${norm(w)}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          items.push({
            key,
            mode: "synonym",
            qWord: w,            // Every word on the row gets asked once
            answers: others,     // Any other word on the same row is valid answer
            groupWords: words.slice(),
            rowKey
          });
        }
      }
    }
    return items;
  }

  function getRelRecord(mode) {
    const state = global.LexStorage.getState();
    const m = mode === "antonym" ? "antonym" : "synonym";
    if (!state.rel_progress[m]) {
      state.rel_progress[m] = {
        daily_limit: DEFAULT_DAILY_LIMIT,
        last_studied_date: null,
        today_learned_count: 0,
        learned_keys: [],
        daily_history: {},
        active_session: null
      };
    }
    const rec = state.rel_progress[m];
    const today = toLocalDateStr();
    if (rec.last_studied_date !== today) {
      rec.today_learned_count = 0;
      rec.last_studied_date = today;
      global.LexStorage.saveState(false);
    }
    return rec;
  }

  function getRelStats(mode, expandedItems = []) {
    const rec = getRelRecord(mode);
    const total = expandedItems.length;
    const learnedSet = new Set(rec.learned_keys || []);
    // Count learned among currently selected files (or overall if empty)
    const learned = total
      ? expandedItems.filter((it) => learnedSet.has(it.key)).length
      : learnedSet.size;
    const todayLearned = rec.today_learned_count || 0;
    const dailyLimit = rec.daily_limit || DEFAULT_DAILY_LIMIT;
    const percent = total ? Math.floor((learned / total) * 100) : 0;
    return {
      total,
      learned,
      today_learned: todayLearned,
      daily_limit: dailyLimit,
      remaining: Math.max(0, total - learned),
      percent
    };
  }

  function setRelDailyLimit(mode, limit) {
    const rec = getRelRecord(mode);
    rec.daily_limit = Math.max(1, parseInt(limit, 10) || DEFAULT_DAILY_LIMIT);
    global.LexStorage.saveState(true);
  }

  function resetRelProgress(mode) {
    const rec = getRelRecord(mode);
    rec.learned_keys = [];
    rec.today_learned_count = 0;
    rec.daily_history = {};
    rec.active_session = null;
    global.LexStorage.saveState(true);
  }

  function markRelLearned(mode, item) {
    if (!item || !item.key) return false;
    const rec = getRelRecord(mode);
    const set = new Set(rec.learned_keys || []);
    const today = toLocalDateStr();
    if (!set.has(item.key)) {
      rec.learned_keys.push(item.key);
      rec.today_learned_count = (rec.today_learned_count || 0) + 1;
      rec.last_studied_date = today;
      if (!rec.daily_history[today]) rec.daily_history[today] = [];
      rec.daily_history[today].push(item.key);
      global.LexStorage.saveState(true);
      return true;
    }
    return false;
  }

  function getRelSessionItems(mode, expandedItems, studyMode = "daily", extraBatch = false) {
    if (!expandedItems || !expandedItems.length) {
      return { items: [], status: "EMPTY" };
    }
    if (studyMode === "all") {
      return { items: expandedItems.slice(), status: "OK" };
    }
    const rec = getRelRecord(mode);
    const dailyLimit = rec.daily_limit || DEFAULT_DAILY_LIMIT;
    const todayCount = rec.today_learned_count || 0;
    const learnedSet = new Set(rec.learned_keys || []);

    if (studyMode === "learned") {
      const learnedItems = expandedItems.filter((it) => learnedSet.has(it.key));
      return learnedItems.length
        ? { items: learnedItems, status: "OK" }
        : { items: [], status: "NO_LEARNED_WORDS" };
    }

    if (studyMode === "today") {
      const todayStr = toLocalDateStr();
      const hist = rec.daily_history || {};
      let keys = hist[todayStr] || [];
      let dateUsed = todayStr;
      if (!keys.length) {
        const dates = Object.keys(hist).sort();
        if (dates.length) {
          dateUsed = dates[dates.length - 1];
          keys = hist[dateUsed] || [];
        }
      }
      const keySet = new Set(keys);
      const todayItems = expandedItems.filter((it) => keySet.has(it.key));
      return todayItems.length
        ? { items: todayItems, status: "OK", dateUsed }
        : { items: [], status: "NO_TODAY_WORDS" };
    }

    const unlearned = expandedItems.filter((it) => !learnedSet.has(it.key));
    if (!unlearned.length) {
      return { items: [], status: "ALL_COMPLETED" };
    }
    if (extraBatch) {
      return { items: unlearned.slice(0, dailyLimit), status: "OK" };
    }
    const remainingForToday = Math.max(0, dailyLimit - todayCount);
    if (remainingForToday <= 0) {
      return { items: [], status: "QUOTA_REACHED" };
    }
    return { items: unlearned.slice(0, remainingForToday), status: "OK" };
  }

  function getRelCards(mode) {
    return global.LexStorage.getState().rel_cards[mode === "antonym" ? "antonym" : "synonym"];
  }

  function addRelItemsToReview(mode, items, rating = RATING.GOOD) {
    const cards = getRelCards(mode);
    let added = 0;
    for (const it of items) {
      if (it && addCard(cards, it.key, it, rating)) added++;
    }
    if (added) global.LexStorage.saveState(true);
    return added;
  }

  function gradeRelReviewItem(mode, item, rating) {
    const card = getRelCards(mode)[item.key];
    if (!card) return;
    FSRS.gradeCard(card, rating, getRetention());
    global.LexStorage.saveState(true);
  }

  function getRelStageItems(mode, stage, dueOnly = false) {
    return pickCards(getRelCards(mode), stage, dueOnly).map((c) => c.w);
  }

  function getRelReviewSummary(mode) {
    return summarizeCards(getRelCards(mode));
  }

  function getAllRelDueCount() {
    let total = 0;
    for (const m of ["synonym", "antonym"]) {
      total += getRelReviewSummary(m).all.due_count;
    }
    return total;
  }

  function getRelMistakes(mode) {
    const key = mode === "antonym" ? "antonym_mistakes" : "synonym_mistakes";
    return (global.LexStorage.getState()[key] || []).slice();
  }

  function addRelMistake(mode, item) {
    if (!item || !item.key) return;
    const key = mode === "antonym" ? "antonym_mistakes" : "synonym_mistakes";
    const state = global.LexStorage.getState();
    state[key] = (state[key] || []).filter((x) => x.key !== item.key);
    state[key].push(item);
    global.LexStorage.saveState(true);
  }

  function removeRelMistake(mode, item) {
    if (!item || !item.key) return;
    const key = mode === "antonym" ? "antonym_mistakes" : "synonym_mistakes";
    const state = global.LexStorage.getState();
    const before = (state[key] || []).length;
    state[key] = (state[key] || []).filter((x) => x.key !== item.key);
    if (state[key].length !== before) global.LexStorage.saveState(true);
  }

  function saveRelActiveSession(mode, sessionObj) {
    const rec = getRelRecord(mode);
    rec.active_session = sessionObj;
    global.LexStorage.saveState(true);
  }

  function getRelActiveSession(mode) {
    return getRelRecord(mode).active_session || null;
  }

  function clearRelActiveSession(mode) {
    const rec = getRelRecord(mode);
    if (rec.active_session) {
      rec.active_session = null;
      global.LexStorage.saveState(true);
    }
  }

  global.LexSRS = {
    REVIEW_STAGES,
    STAGE_LABELS,
    REVIEW_BATCH_SIZE,
    RATING,
    STEP_FLASHCARD,
    STEP_MC,
    STEP_TYPING_EN,
    STEP_DICTATION,
    STEP_TITLES,
    DEFAULT_DAILY_LIMIT,
    norm,
    toLocalDateStr,
    toLocalIso,
    normalizeWordObj,
    deckKeyStr,
    addWordsToReview,
    gradeReviewWord,
    refreshCardContent,
    getSrsExportRows,
    getStageWords,
    getReviewSummary,
    getMistakes,
    addToMistake,
    removeFromMistake,
    recordStat,
    getWeeklyStats,
    getTotalStats,
    getStudyStreakStats,
    appendSessionLog,
    getDeckRecord,
    getDeckStats,
    setDeckDailyLimit,
    resetDeckProgress,
    markWordLearned,
    getSessionWords,
    isEnglishMatch,
    isNearEnglishMatch,
    shuffleArray,
    WordTrainer,
    // Relation SRS & Pacing
    expandRelationRows,
    getRelRecord,
    getRelStats,
    setRelDailyLimit,
    resetRelProgress,
    markRelLearned,
    getRelSessionItems,
    addRelItemsToReview,
    gradeRelReviewItem,
    getRelStageItems,
    getRelReviewSummary,
    getAllRelDueCount,
    getRelMistakes,
    addRelMistake,
    removeRelMistake,
    saveRelActiveSession,
    getRelActiveSession,
    clearRelActiveSession
  };
})(window);
