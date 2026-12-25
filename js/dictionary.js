/**
 * dictionary.js — Instant Dictionary Lookup (Free Dictionary API) + Cambridge/Oxford quick links
 * Also plays all speech audio: Google Translate voice, dictionary MP3s and Anki media.
 */
(function (global) {
  "use strict";

  const API_BASE = "https://api.dictionaryapi.dev/api/v2/entries/en/";
  const GTRANS_BASE = "https://translate.googleapis.com/translate_a/single";
  const GTTS_BASE = "https://translate.google.com/translate_tts";
  const GTTS_MAX_CHARS = 180; // Google từ chối đoạn dài khoảng 200 ký tự trở lên
  const AUDIO_START_TIMEOUT_MS = 4000;
  const MYMEMORY_BASE = "https://api.mymemory.translated.net/get";
  const MAX_CACHE = 200;
  const _cache = new Map();
  const _trCache = new Map();
  let _activeAudio = null;

  function cleanTranslateQuery(raw) {
    return String(raw || "").replace(/\s+/g, " ").trim();
  }

  function cleanLookupQuery(raw) {
    let s = String(raw || "").trim();
    // Strip trailing POS tags like "(n)", "(adj)" if pasted from a list
    s = s.replace(/\s*\((n|v|adj|adv|prep|conj|pron|phr|idiom|exp)\.?\)\s*$/i, "");
    // Trim surrounding punctuation except internal hyphens/apostrophes/spaces
    s = s.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "").replace(/\s+/g, " ").trim();
    return s;
  }

  function buildExternalLinks(word, sl = "en", tl = "vi") {
    const clean = cleanLookupQuery(word).toLowerCase();
    const trText = cleanTranslateQuery(word);
    const slug = encodeURIComponent(clean.replace(/\s+/g, "-"));
    const query = encodeURIComponent(clean);
    return {
      cambridgeUrl: clean
        ? `https://dictionary.cambridge.org/dictionary/english/${slug}`
        : "https://dictionary.cambridge.org/",
      oxfordUrl: clean
        ? `https://www.oxfordlearnersdictionaries.com/definition/english/${slug}`
        : "https://www.oxfordlearnersdictionaries.com/",
      cambridgeSearchUrl: clean
        ? `https://dictionary.cambridge.org/search/english/direct/?q=${query}`
        : "https://dictionary.cambridge.org/",
      googleTranslateUrl: trText
        ? `https://translate.google.com/?sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&text=${encodeURIComponent(trText)}&op=translate`
        : `https://translate.google.com/?sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&op=translate`
    };
  }

  function detectAccentFromAudio(url) {
    const low = String(url || "").toLowerCase();
    if (/[-_/]us(\.|[-_]|$)/.test(low)) return "US";
    if (/[-_/](uk|gb)(\.|[-_]|$)/.test(low)) return "UK";
    if (/[-_/]au(\.|[-_]|$)/.test(low)) return "AU";
    return "EN";
  }

  function normalizeApiEntries(entries, queryWord) {
    const list = Array.isArray(entries) ? entries : [];
    const headword = (list[0] && list[0].word) || queryWord;

    const phonetics = [];
    const seenAudio = new Set();
    const seenIpa = new Set();

    for (const entry of list) {
      if (entry.phonetic && !seenIpa.has(entry.phonetic)) {
        seenIpa.add(entry.phonetic);
        phonetics.push({ text: entry.phonetic, audio: "", accent: "" });
      }
      for (const p of entry.phonetics || []) {
        const text = String(p.text || "").trim();
        const audio = String(p.audio || "").trim();
        if (!text && !audio) continue;
        if (audio && seenAudio.has(audio)) continue;
        if (audio) seenAudio.add(audio);
        if (text && !audio && seenIpa.has(text)) continue;
        if (text) seenIpa.add(text);
        phonetics.push({
          text,
          audio,
          accent: audio ? detectAccentFromAudio(audio) : ""
        });
      }
    }

    const meanings = [];
    const allSynonyms = [];
    const allAntonyms = [];
    const seenSyn = new Set();
    const seenAnt = new Set();

    for (const entry of list) {
      for (const m of entry.meanings || []) {
        const defs = [];
        for (const d of m.definitions || []) {
          if (d.definition) {
            defs.push({
              definition: d.definition,
              example: d.example || ""
            });
          }
          for (const s of d.synonyms || []) {
            const k = s.toLowerCase();
            if (!seenSyn.has(k)) { seenSyn.add(k); allSynonyms.push(s); }
          }
          for (const a of d.antonyms || []) {
            const k = a.toLowerCase();
            if (!seenAnt.has(k)) { seenAnt.add(k); allAntonyms.push(a); }
          }
          if (defs.length >= 4) break;
        }
        for (const s of m.synonyms || []) {
          const k = s.toLowerCase();
          if (!seenSyn.has(k)) { seenSyn.add(k); allSynonyms.push(s); }
        }
        for (const a of m.antonyms || []) {
          const k = a.toLowerCase();
          if (!seenAnt.has(k)) { seenAnt.add(k); allAntonyms.push(a); }
        }
        if (defs.length) {
          meanings.push({
            partOfSpeech: m.partOfSpeech || "",
            definitions: defs
          });
        }
      }
    }

    const links = buildExternalLinks(headword);
    return {
      found: meanings.length > 0 || phonetics.length > 0,
      word: headword,
      phonetics,
      meanings,
      synonyms: allSynonyms.slice(0, 10),
      antonyms: allAntonyms.slice(0, 10),
      ...links
    };
  }

  async function lookup(rawWord) {
    const clean = cleanLookupQuery(rawWord);
    const links = buildExternalLinks(clean);
    if (!clean) {
      return { found: false, word: "", offline: false, empty: true, ...links };
    }

    const cacheKey = clean.toLowerCase();
    if (_cache.has(cacheKey)) {
      return _cache.get(cacheKey);
    }

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 6500) : null;

    try {
      const resp = await global.fetch(`${API_BASE}${encodeURIComponent(clean.toLowerCase())}`, {
        signal: controller ? controller.signal : undefined
      });
      if (timer) clearTimeout(timer);

      if (!resp.ok) {
        const res = {
          found: false,
          word: clean,
          notFound: resp.status === 404,
          offline: false,
          ...links
        };
        if (resp.status === 404) {
          if (_cache.size >= MAX_CACHE) _cache.delete(_cache.keys().next().value);
          _cache.set(cacheKey, res);
        }
        return res;
      }

      const data = await resp.json();
      const normalized = normalizeApiEntries(data, clean);
      if (_cache.size >= MAX_CACHE) _cache.delete(_cache.keys().next().value);
      _cache.set(cacheKey, normalized);
      return normalized;
    } catch (err) {
      if (timer) clearTimeout(timer);
      return {
        found: false,
        word: clean,
        offline: true,
        error: err && err.name === "AbortError" ? "Quá thời gian kết nối từ điển." : "Không kết nối được API từ điển (kiểm tra mạng).",
        ...links
      };
    }
  }

  function stopAudio() {
    if (_activeAudio) _activeAudio.pause();
    _activeAudio = null;
  }

  function isAudioPlaying() {
    return Boolean(_activeAudio && !_activeAudio.paused && !_activeAudio.ended && !_activeAudio.error);
  }

  // Phát một file; trả về phần tử audio khi đã bắt đầu phát, null nếu lỗi / quá lâu
  async function startAudio(url, rate) {
    stopAudio();
    const audio = new Audio(url);
    audio.playbackRate = rate;
    _activeAudio = audio;
    let timer = null;
    try {
      await Promise.race([
        audio.play(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("timeout")), AUDIO_START_TIMEOUT_MS);
        })
      ]);
      return audio;
    } catch (_) {
      // Bị lần đọc mới thay thế thì không tính là lỗi (tránh đọc chồng bằng giọng dự phòng)
      if (_activeAudio !== audio) return audio;
      stopAudio();
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function playAudioUrl(url, rate = 1) {
    return Boolean(url && (await startAudio(url, rate)));
  }

  function splitForTts(text) {
    const chunks = [];
    let cur = "";
    for (const word of cleanTranslateQuery(text).split(" ")) {
      if (cur && cur.length + 1 + word.length > GTTS_MAX_CHARS) {
        chunks.push(cur);
        cur = word;
      } else {
        cur = cur ? `${cur} ${word}` : word;
      }
    }
    if (cur) chunks.push(cur);
    return chunks;
  }

  /** Đọc bằng giọng Google Dịch. Trả về true ngay khi đoạn đầu bắt đầu phát. */
  async function speakWithGoogle(text, lang = "en-US", rate = 1) {
    const chunks = splitForTts(text);
    const playFrom = async (i) => {
      const url = `${GTTS_BASE}?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(chunks[i])}`;
      const audio = await startAudio(url, rate);
      if (audio && i + 1 < chunks.length) {
        audio.onended = () => {
          if (_activeAudio === audio) playFrom(i + 1);
        };
      }
      return Boolean(audio);
    };
    return chunks.length > 0 && playFrom(0);
  }

  async function trySpeakWithDictAudio(rawWord, preferredAccent = "US") {
    const clean = cleanLookupQuery(rawWord);
    if (!clean || clean.split(/\s+/).length > 3) return false;
    const res = await lookup(clean);
    if (!res || !res.found || !res.phonetics.length) return false;
    const audios = res.phonetics.filter((p) => p.audio);
    if (!audios.length) return false;
    const match = audios.find((p) => p.accent === preferredAccent) || audios[0];
    return playAudioUrl(match.audio);
  }

  async function translateWithGoogle(rawText, sl = "en", tl = "vi") {
    const clean = cleanTranslateQuery(rawText);
    if (!clean) {
      return { found: false, empty: true, text: "", translated: "", dictEntries: [], sl, tl };
    }

    const cacheKey = `${sl}:${tl}:${clean.toLowerCase()}`;
    if (_trCache.has(cacheKey)) {
      return _trCache.get(cacheKey);
    }

    const setCache = (val) => {
      if (_trCache.size >= MAX_CACHE) _trCache.delete(_trCache.keys().next().value);
      _trCache.set(cacheKey, val);
      return val;
    };

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 6500) : null;

    try {
      const url = `${GTRANS_BASE}?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=bd&q=${encodeURIComponent(clean)}`;
      const resp = await global.fetch(url, { signal: controller ? controller.signal : undefined });
      if (timer) clearTimeout(timer);

      if (resp.ok) {
        const data = await resp.json();
        const translated = Array.isArray(data && data[0])
          ? data[0].map((seg) => (seg && seg[0] ? String(seg[0]) : "")).join("").trim()
          : "";
        const dictEntries = Array.isArray(data && data[1])
          ? data[1]
              .filter((row) => Array.isArray(row) && row[0] && Array.isArray(row[1]))
              .map((row) => ({
                pos: String(row[0]),
                terms: row[1].map((t) => String(t)).slice(0, 6)
              }))
          : [];
        if (translated) {
          return setCache({
            found: true,
            provider: "Google Dịch",
            text: clean,
            translated,
            dictEntries,
            detectedLang: (data && data[2]) || sl,
            sl,
            tl
          });
        }
      }
    } catch (_) {
      if (timer) clearTimeout(timer);
    }

    // Fallback: MyMemory API
    try {
      const mmUrl = `${MYMEMORY_BASE}?q=${encodeURIComponent(clean)}&langpair=${encodeURIComponent(sl)}|${encodeURIComponent(tl)}`;
      const resp2 = await global.fetch(mmUrl);
      if (resp2.ok) {
        const data2 = await resp2.json();
        const translated2 = data2 && data2.responseData && String(data2.responseData.translatedText || "").trim();
        if (translated2) {
          return setCache({
            found: true,
            provider: "MyMemory",
            text: clean,
            translated: translated2,
            dictEntries: [],
            detectedLang: sl,
            sl,
            tl
          });
        }
      }
    } catch (_) {}

    return {
      found: false,
      offline: true,
      text: clean,
      translated: "",
      dictEntries: [],
      error: "Không kết nối được Google Dịch (kiểm tra mạng).",
      sl,
      tl
    };
  }

  global.LexDict = {
    cleanLookupQuery,
    cleanTranslateQuery,
    buildExternalLinks,
    lookup,
    translateWithGoogle,
    stopAudio,
    isAudioPlaying,
    playAudioUrl,
    speakWithGoogle,
    trySpeakWithDictAudio
  };
})(window);
