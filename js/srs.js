/**
 * srs.js — Core LexFlow Algorithms (Ported 1:1 from newword_backend.py)
 * - Item-level Spaced Repetition System (30min -> 1day -> 3day -> 7day)
 * - Daily Pacing & Deck Progress Memory
 * - 3-Step Reflex Ladder (Flashcard -> Multiple Choice -> Typing English)
 * - Smart answer matching & session log recording
 */
(function (global) {
  "use strict";

  const REVIEW_STAGES = ["30min", "1day", "3day", "7day"];

  const STAGE_LABELS = {
    "30min": "30 phút",
    "1day": "1 ngày",
    "3day": "3 ngày",
    "7day": "7 ngày"
  };

  const REVIEW_INTERVAL_MS = {
    "30min": 30 * 60 * 1000,
    "1day": 24 * 60 * 60 * 1000,
    "3day": 3 * 24 * 60 * 60 * 1000,
    "7day": 7 * 24 * 60 * 60 * 1000
  };

  const NEXT_STAGE = {
    "30min": "1day",
    "1day": "3day",
    "3day": "7day",
    "7day": "30min"
  };

  const STEP_FLASHCARD = 1;
  const STEP_MC = 2;
  const STEP_TYPING_EN = 3;

  const STEP_TITLES = {
    1: "1. Flashcard (Học từ)",
    2: "2. Trắc nghiệm (Anh ➔ Việt)",
    3: "3. Gõ phản xạ (Việt ➔ Anh)"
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
    return {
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
        list.push({
          word: w.word,
          type: w.type,
          meaning: w.meaning,
          example: w.example,
          translate_example: w.translate_example
        });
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

  function getWordDueDate(w, meta, stage) {
    const k = deckKeyStr(w);
    const items = (meta && meta.items) || {};
    const iso = items[k] || (meta && meta[`${stage}_due`]);
    if (iso) {
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime())) return d;
    }
    return new Date(0);
  }

  function isWordDue(w, meta, stage, now = new Date()) {
    return now.getTime() >= getWordDueDate(w, meta, stage).getTime();
  }

  function addWordsToReview(words) {
    const state = global.LexStorage.getState();
    const stageList = state.reviews["30min"];
    const existingKeys = new Set(stageList.map(deckKeyStr));
    const newlyAdded = [];
    for (const raw of words) {
      const w = normalizeWordObj(raw);
      const k = deckKeyStr(w);
      if (!existingKeys.has(k)) {
        existingKeys.add(k);
        stageList.push({
          word: w.word,
          type: w.type,
          meaning: w.meaning,
          example: w.example,
          translate_example: w.translate_example
        });
        newlyAdded.push(k);
      }
    }
    if (newlyAdded.length > 0) {
      const dueDate = new Date(Date.now() + REVIEW_INTERVAL_MS["30min"]);
      const dueIso = toLocalIso(dueDate);
      for (const k of newlyAdded) {
        state.review_meta.items[k] = dueIso;
      }
      global.LexStorage.saveState(true);
    }
    return newlyAdded.length;
  }

  function promoteReviewWord(stage, wordObj) {
    const state = global.LexStorage.getState();
    const nextStage = NEXT_STAGE[stage];
    state.reviews[stage] = removeWordFromList(state.reviews[stage], wordObj);
    const k = deckKeyStr(wordObj);

    if (nextStage !== "30min") {
      appendUniqueWords(state.reviews[nextStage], [wordObj]);
      const dueIso = toLocalIso(new Date(Date.now() + REVIEW_INTERVAL_MS[nextStage]));
      state.review_meta.items[k] = dueIso;
    } else {
      // Mastered 7day -> remove from SRS queue
      delete state.review_meta.items[k];
    }
    global.LexStorage.saveState(true);
  }

  function demoteReviewWord(stage, wordObj) {
    const state = global.LexStorage.getState();
    state.reviews[stage] = removeWordFromList(state.reviews[stage], wordObj);
    appendUniqueWords(state.reviews[stage], [wordObj]);
    const k = deckKeyStr(wordObj);
    state.review_meta.items[k] = toLocalIso(new Date(Date.now() + REVIEW_INTERVAL_MS[stage]));
    global.LexStorage.saveState(true);
  }

  function getStageWords(stage, dueOnly = false) {
    const state = global.LexStorage.getState();
    const raw = state.reviews[stage] || [];
    const normalized = raw.map(normalizeWordObj);
    if (!dueOnly) return normalized;
    const now = new Date();
    return normalized.filter((w) => isWordDue(w, state.review_meta, stage, now));
  }

  function getReviewSummary() {
    const state = global.LexStorage.getState();
    const now = new Date();
    const result = {};

    for (const stage of REVIEW_STAGES) {
      const words = state.reviews[stage] || [];
      const count = words.length;
      if (count === 0) {
        result[stage] = { count: 0, due_count: 0, due_time: null, is_due: false };
        continue;
      }

      let dueCount = 0;
      let earliestDue = null;
      for (const w of words) {
        const d = getWordDueDate(w, state.review_meta, stage);
        if (now.getTime() >= d.getTime()) {
          dueCount++;
        } else if (!earliestDue || d.getTime() < earliestDue.getTime()) {
          earliestDue = d;
        }
      }

      result[stage] = {
        count,
        due_count: dueCount,
        due_time: earliestDue,
        is_due: dueCount > 0
      };
    }
    return result;
  }

  function getDueStages() {
    const summary = getReviewSummary();
    return REVIEW_STAGES.filter((s) => summary[s].is_due);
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

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ============================================================
  // WORD TRAINER (3-STEP REFLEX LADDER)
  // ============================================================

  class WordTrainer {
    constructor({ sourceType, deckId = null, stage = null, studyMode = "daily", extraBatch = false, reviewAll = false, skipFlashcard = null }) {
      this.sourceType = sourceType; // "deck" | "review" | "mistake"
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
        this.title = `Ôn SRS · ${STAGE_LABELS[stage] || stage}`;
        this.allRawWords = getStageWords(stage, false);
        let words = getStageWords(stage, !reviewAll);
        if (!words.length && this.allRawWords.length && !reviewAll) {
          words = this.allRawWords.slice();
        }
        this.batchWords = words;
        if (!this.batchWords.length) this.sessionStatus = "EMPTY_REVIEW";
      } else if (sourceType === "mistake") {
        this.title = "Ôn câu sai (Mistakes)";
        this.allRawWords = getMistakes();
        this.batchWords = this.allRawWords.slice();
        if (!this.batchWords.length) this.sessionStatus = "EMPTY_MISTAKES";
      }

      const skipFc = skipFlashcard !== null
        ? Boolean(skipFlashcard)
        : Boolean(state.settings && state.settings.skipFlashcard);
      this.skippedFlashcard = skipFc;
      this.step = skipFc ? STEP_MC : STEP_FLASHCARD;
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
      this.logged = false;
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
      const overallDone = this.skippedFlashcard
        ? Math.max(0, this.step - STEP_MC) * total + this.stepDoneCount
        : (this.step - 1) * total + this.stepDoneCount;
      const overallTotal = total ? (this.skippedFlashcard ? 2 : 3) * total : 1;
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
        if (this.step < STEP_TYPING_EN) {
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
      if (sourcePool.length < 10 && state.active_deck_id && state.decks[state.active_deck_id]) {
        sourcePool = sourcePool.concat(state.decks[state.active_deck_id].words.map(normalizeWordObj));
      }

      const poolSet = new Set();
      const pool = [];
      for (const w of sourcePool) {
        const candidate = this.currentMode === "en_vi" ? w.vi : w.en;
        if (candidate && norm(candidate) !== norm(correct) && !poolSet.has(norm(candidate))) {
          poolSet.add(norm(candidate));
          pool.push(candidate);
        }
      }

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

        if (this.step === STEP_TYPING_EN) {
          if (!this.failedKeysInSession.has(wKey)) {
            this.passedWords.push(this.current);
          } else {
            this.failedWords.push(this.current);
          }

          if (this.sourceType === "mistake") {
            removeFromMistake(this.current);
          } else if (this.sourceType === "review" && this.stage) {
            if (!this.failedKeysInSession.has(wKey)) {
              promoteReviewWord(this.stage, this.current);
            }
          } else if (this.sourceType === "deck" && this.deckId) {
            if (this.studyMode !== "learned" && this.studyMode !== "today") {
              markWordLearned(this.deckId, this.current);
              addWordsToReview([this.current]);
            }
          }
        }
        return { isCorrect: true, word: this.current };
      } else {
        this.wrongCount++;
        this.streak = 0;
        recordStat(false);
        this.failedKeysInSession.add(wKey);
        this.failedWords.push(this.current);

        addToMistake(this.current);
        if (this.sourceType === "review" && this.stage) {
          demoteReviewWord(this.stage, this.current);
        }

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

  function _getRelItemDueDate(item, meta) {
    const iso = meta && meta.items && meta.items[item.key];
    if (iso) {
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime())) return d;
    }
    return new Date(0);
  }

  function addRelItemsToReview(mode, items) {
    const m = mode === "antonym" ? "antonym" : "synonym";
    const state = global.LexStorage.getState();
    const list = state.rel_reviews[m]["30min"];
    const existing = new Set(list.map((x) => x.key));
    const newlyAdded = [];
    for (const it of items) {
      if (!it || !it.key || existing.has(it.key)) continue;
      existing.add(it.key);
      list.push(it);
      newlyAdded.push(it.key);
    }
    if (newlyAdded.length) {
      const dueIso = toLocalIso(new Date(Date.now() + REVIEW_INTERVAL_MS["30min"]));
      for (const k of newlyAdded) {
        state.rel_review_meta.items[k] = dueIso;
      }
      global.LexStorage.saveState(true);
    }
    return newlyAdded.length;
  }

  function promoteRelReviewItem(mode, stage, item) {
    const m = mode === "antonym" ? "antonym" : "synonym";
    const state = global.LexStorage.getState();
    const nextStage = NEXT_STAGE[stage];
    state.rel_reviews[m][stage] = state.rel_reviews[m][stage].filter((x) => x.key !== item.key);
    if (nextStage !== "30min") {
      const targetList = state.rel_reviews[m][nextStage];
      if (!targetList.some((x) => x.key === item.key)) {
        targetList.push(item);
      }
      state.rel_review_meta.items[item.key] = toLocalIso(
        new Date(Date.now() + REVIEW_INTERVAL_MS[nextStage])
      );
    } else {
      delete state.rel_review_meta.items[item.key];
    }
    global.LexStorage.saveState(true);
  }

  function demoteRelReviewItem(mode, stage, item) {
    const m = mode === "antonym" ? "antonym" : "synonym";
    const state = global.LexStorage.getState();
    state.rel_reviews[m][stage] = state.rel_reviews[m][stage].filter((x) => x.key !== item.key);
    state.rel_reviews[m][stage].push(item);
    state.rel_review_meta.items[item.key] = toLocalIso(
      new Date(Date.now() + REVIEW_INTERVAL_MS[stage])
    );
    global.LexStorage.saveState(true);
  }

  function getRelStageItems(mode, stage, dueOnly = false) {
    const m = mode === "antonym" ? "antonym" : "synonym";
    const state = global.LexStorage.getState();
    const list = (state.rel_reviews[m] && state.rel_reviews[m][stage]) || [];
    if (!dueOnly) return list.slice();
    const nowMs = Date.now();
    return list.filter((it) => nowMs >= _getRelItemDueDate(it, state.rel_review_meta).getTime());
  }

  function getRelReviewSummary(mode) {
    const m = mode === "antonym" ? "antonym" : "synonym";
    const state = global.LexStorage.getState();
    const nowMs = Date.now();
    const result = {};
    for (const stage of REVIEW_STAGES) {
      const list = (state.rel_reviews[m] && state.rel_reviews[m][stage]) || [];
      if (!list.length) {
        result[stage] = { count: 0, due_count: 0, due_time: null, is_due: false };
        continue;
      }
      let dueCount = 0;
      let earliest = null;
      for (const it of list) {
        const d = _getRelItemDueDate(it, state.rel_review_meta);
        if (nowMs >= d.getTime()) dueCount++;
        else if (!earliest || d.getTime() < earliest.getTime()) earliest = d;
      }
      result[stage] = {
        count: list.length,
        due_count: dueCount,
        due_time: earliest,
        is_due: dueCount > 0
      };
    }
    return result;
  }

  function getAllRelDueCount() {
    let total = 0;
    for (const m of ["synonym", "antonym"]) {
      const s = getRelReviewSummary(m);
      for (const stage of REVIEW_STAGES) total += s[stage].due_count || 0;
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
    NEXT_STAGE,
    STEP_FLASHCARD,
    STEP_MC,
    STEP_TYPING_EN,
    STEP_TITLES,
    DEFAULT_DAILY_LIMIT,
    norm,
    toLocalDateStr,
    toLocalIso,
    normalizeWordObj,
    deckKeyStr,
    addWordsToReview,
    promoteReviewWord,
    demoteReviewWord,
    getStageWords,
    getReviewSummary,
    getDueStages,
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
    promoteRelReviewItem,
    demoteRelReviewItem,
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
