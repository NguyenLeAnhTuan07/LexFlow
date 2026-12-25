/**
 * fsrs.js — Lịch ôn kết hợp: SRS mốc cố định tới 7 ngày, sau đó FSRS-6. Chạy 100% offline.
 *   SRS : 30 phút → 1 ngày → 3 ngày → 7 ngày (quên thì lùi một mốc)
 *   FSRS: qua mốc 7 ngày, khoảng ôn tính theo trí nhớ của từng từ; quên mà khoảng ôn
 *         còn từ 7 ngày trở xuống thì từ quay về mốc SRS tương ứng
 * Độ bền & độ khó được FSRS theo dõi ngay từ đầu, nên lúc chuyển giao đã có sẵn dữ liệu.
 * Công thức & trọng số mặc định theo open-spaced-repetition:
 * https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm#fsrs-6
 *
 * Mỗi thẻ: { w, s, d, lv, due, last, step, reps, lapses }
 *   w = nội dung từ/câu · s = độ bền trí nhớ (ngày) · d = độ khó 1..10
 *   lv = mốc hiện tại: 0 = 30 phút, 1 = 1 ngày, 2 = 3 ngày, 3 = 7 ngày, 4 = FSRS
 *   due/last = epoch ms · step = "learning" | "review" | "relearning"
 */
(function (global) {
  "use strict";

  const RATING = { AGAIN: 1, HARD: 2, GOOD: 3, EASY: 4 };

  const W = [
    0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666,
    0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542
  ];
  const DECAY = -W[20];
  const FACTOR = Math.pow(0.9, 1 / DECAY) - 1;
  const S_MIN = 0.001;
  const S_MAX = 36500;

  const MIN_MS = 60 * 1000;
  const DAY_MS = 24 * 60 * MIN_MS;
  const LEARNING_STEP_MS = 30 * MIN_MS;
  const RELEARNING_STEP_MS = 10 * MIN_MS;
  const MAX_INTERVAL_DAYS = 365;
  const DEFAULT_RETENTION = 0.9;
  const SRS_VERSION = 3;
  const SRS_DAYS = [0, 1, 3, 7]; // theo lv; lv 0 dùng LEARNING_STEP_MS
  const FSRS_LEVEL = SRS_DAYS.length;

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  function retrievability(elapsedDays, stability) {
    return Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY);
  }

  function rawInitDifficulty(g) {
    return W[4] - Math.exp((g - 1) * W[5]) + 1;
  }

  function initState(g) {
    return { s: W[g - 1], d: clamp(rawInitDifficulty(g), 1, 10) };
  }

  function nextDifficulty(d, g) {
    const delta = -W[6] * (g - 3);
    const damped = d + (delta * (10 - d)) / 9;
    return clamp(W[7] * rawInitDifficulty(RATING.EASY) + (1 - W[7]) * damped, 1, 10);
  }

  function nextStability(s, d, elapsedDays, g) {
    let out;
    if (elapsedDays <= 0) {
      const inc = Math.pow(s, -W[19]) * Math.exp(W[17] * (g - 3 + W[18]));
      out = s * (g >= RATING.HARD ? Math.max(inc, 1) : inc);
    } else {
      const r = retrievability(elapsedDays, s);
      if (g === RATING.AGAIN) {
        const forget =
          W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]);
        out = Math.min(forget, s / Math.exp(W[17] * W[18]));
      } else {
        const mod = g === RATING.HARD ? W[15] : g === RATING.EASY ? W[16] : 1;
        out =
          s *
          (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * mod);
      }
    }
    return clamp(out, S_MIN, S_MAX);
  }

  function nextState(mem, elapsedDays, g) {
    if (!mem) return initState(g);
    return { s: nextStability(mem.s, mem.d, elapsedDays, g), d: nextDifficulty(mem.d, g) };
  }

  function nextInterval(stability, retention) {
    const r = clamp(Number(retention) || DEFAULT_RETENTION, 0.7, 0.97);
    const days = Math.round((stability / FACTOR) * (Math.pow(r, 1 / DECAY) - 1));
    return clamp(days, 1, MAX_INTERVAL_DAYS);
  }

  // Rải nhẹ lịch để các từ học cùng ngày không dồn lại vào cùng một ngày ôn
  function fuzzInterval(days) {
    if (days < 3) return days;
    const span = Math.max(1, Math.round(days * 0.05));
    return clamp(days + Math.floor(Math.random() * (2 * span + 1)) - span, 2, MAX_INTERVAL_DAYS);
  }

  function startOfDay(ms, plusDays = 0) {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plusDays).getTime();
  }

  function calendarDaysBetween(fromMs, toMs) {
    return Math.max(0, Math.round((startOfDay(toMs) - startOfDay(fromMs)) / DAY_MS));
  }

  function newCard(content, rating, now = Date.now()) {
    const m = initState(rating);
    return {
      w: content,
      s: m.s,
      d: m.d,
      lv: 0,
      due: now + LEARNING_STEP_MS,
      last: now,
      step: "learning",
      reps: 1,
      lapses: 0
    };
  }

  function levelForDays(days) {
    if (days > 7) return FSRS_LEVEL;
    return days >= 7 ? 3 : days >= 3 ? 2 : 1;
  }

  function gradeCard(card, rating, retention, now = Date.now()) {
    const m = nextState({ s: card.s, d: card.d }, calendarDaysBetween(card.last, now), rating);
    card.s = m.s;
    card.d = m.d;
    const wasDue = card.due <= now;
    card.last = now;
    card.reps = (card.reps || 0) + 1;

    if (rating === RATING.AGAIN) {
      if (card.step === "review") card.lapses = (card.lapses || 0) + 1;
      const target =
        card.lv === FSRS_LEVEL ? levelForDays(nextInterval(card.s, retention)) : Math.max(1, card.lv - 1);
      card.lv = target - 1; // ôn lại đúng thì lên lv + 1 = target
      card.step = card.step === "learning" ? "learning" : "relearning";
      card.due = now + RELEARNING_STEP_MS;
      return card;
    }

    if (card.lv < FSRS_LEVEL) {
      // "Khó" thì giữ mốc; ôn sớm khi chưa đến hạn cũng không được nhảy mốc
      const stay = card.step === "review" && (rating === RATING.HARD || !wasDue);
      card.lv = Math.max(1, stay ? card.lv : card.lv + 1);
    }
    card.step = "review";
    const days =
      card.lv < FSRS_LEVEL
        ? SRS_DAYS[card.lv]
        : Math.max(8, fuzzInterval(nextInterval(card.s, retention)));
    // Đến hạn từ đầu ngày, để "Ôn hôm nay" gom đủ mọi từ của ngày đó
    card.due = startOfDay(now, days);
    return card;
  }

  function currentRecall(card, now = Date.now()) {
    return retrievability(Math.max(0, now - card.last) / DAY_MS, card.s);
  }

  // ── Chuyển dữ liệu 4 mốc cũ (30min/1day/3day/7day) sang FSRS ──
  const LEGACY_STAGES = [
    ["7day", 7],
    ["3day", 3],
    ["1day", 1],
    ["30min", 0]
  ];

  function legacyCard(content, days, dueMs, now) {
    const base = initState(RATING.GOOD);
    const due = Number.isFinite(dueMs) ? dueMs : now;
    const gap = days ? days * DAY_MS : LEARNING_STEP_MS;
    return {
      w: content,
      s: days || base.s,
      d: base.d,
      due,
      last: Math.min(now, due - gap),
      step: days ? "review" : "learning",
      reps: 1,
      lapses: 0
    };
  }

  function migrateLists(lists, metaItems, keyOf, cards, now) {
    // Mốc cao nhất được ưu tiên nếu một từ từng bị nhân đôi ở nhiều mốc
    for (const [stage, days] of LEGACY_STAGES) {
      for (const it of (lists && lists[stage]) || []) {
        const k = keyOf(it);
        if (!k || cards[k]) continue;
        cards[k] = legacyCard(it, days, Date.parse((metaItems && metaItems[k]) || ""), now);
      }
    }
  }

  // Từ đã qua mốc 7 ngày từng bị xóa khỏi lịch: đưa lại, rải đều để không dồn một ngày
  function restoreGraduated(items, cards, now) {
    const span = clamp(Math.ceil(items.length / 15), 28, 120);
    items.forEach(([k, content], i) => {
      cards[k] = {
        w: content,
        s: 21,
        d: initState(RATING.GOOD).d,
        due: startOfDay(now, 3 + (i % span)),
        last: now - 7 * DAY_MS,
        step: "review",
        reps: 4,
        lapses: 0
      };
    });
  }

  function vocabKey(w) {
    const n = (t) => String(t || "").trim().toLowerCase();
    return `${n(w.word || w.en)}|${n(w.meaning || w.vi)}`;
  }

  function isObj(x) {
    return Boolean(x) && typeof x === "object" && !Array.isArray(x);
  }

  // Thẻ chưa có mốc (dữ liệu cũ): suy ra từ khoảng ôn đang chờ, giữ nguyên hạn ôn
  function assignLevels(cards) {
    for (const c of Object.values(cards)) {
      if (Number.isInteger(c.lv)) continue;
      if (c.step === "learning") c.lv = 0;
      else if (c.step === "relearning") c.lv = levelForDays(nextInterval(c.s, DEFAULT_RETENTION)) - 1;
      else c.lv = levelForDays(calendarDaysBetween(c.last, c.due));
    }
  }

  /** Nâng cấp state tại chỗ. Trả về true nếu vừa chuyển từ định dạng cũ. */
  function migrateState(s, now = Date.now()) {
    s.srs_cards = isObj(s.srs_cards) ? s.srs_cards : {};
    s.rel_cards = isObj(s.rel_cards) ? s.rel_cards : {};
    for (const m of ["synonym", "antonym"]) {
      if (!isObj(s.rel_cards[m])) s.rel_cards[m] = {};
    }
    if (s.srs_version === SRS_VERSION) return false;
    if (!s.srs_version) migrateLegacyStages(s, now);
    for (const cards of [s.srs_cards, s.rel_cards.synonym, s.rel_cards.antonym]) assignLevels(cards);
    s.srs_version = SRS_VERSION;
    return true;
  }

  function migrateLegacyStages(s, now) {
    migrateLists(s.reviews, s.review_meta && s.review_meta.items, vocabKey, s.srs_cards, now);
    const graduated = new Map();
    for (const [deckId, rec] of Object.entries(s.deck_progress || {})) {
      const learned = new Set((rec && rec.learned_keys) || []);
      const words = (s.decks && s.decks[deckId] && s.decks[deckId].words) || [];
      for (const w of learned.size ? words : []) {
        const k = vocabKey(w);
        if (learned.has(k) && !s.srs_cards[k]) graduated.set(k, w);
      }
    }
    restoreGraduated(Array.from(graduated), s.srs_cards, now);

    for (const m of ["synonym", "antonym"]) {
      const cards = s.rel_cards[m];
      migrateLists(
        s.rel_reviews && s.rel_reviews[m],
        s.rel_review_meta && s.rel_review_meta.items,
        (it) => it && it.key,
        cards,
        now
      );
      const learned = new Set((s.rel_progress && s.rel_progress[m] && s.rel_progress[m].learned_keys) || []);
      const expand = global.LexSRS && global.LexSRS.expandRelationRows;
      if (learned.size && expand) {
        const rows = Object.values(s[`${m}_decks`] || {}).flatMap((d) => (d && d.items) || []);
        const relGrad = new Map();
        for (const it of expand(rows, m)) {
          if (learned.has(it.key) && !cards[it.key]) relGrad.set(it.key, it);
        }
        restoreGraduated(Array.from(relGrad), cards, now);
      }
    }

    delete s.reviews;
    delete s.review_meta;
    delete s.rel_reviews;
    delete s.rel_review_meta;
  }

  global.LexFSRS = {
    RATING,
    DEFAULT_RETENTION,
    SRS_VERSION,
    retrievability,
    nextState,
    nextInterval,
    newCard,
    gradeCard,
    currentRecall,
    migrateState
  };
})(typeof window !== "undefined" ? window : globalThis);
