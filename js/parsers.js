/**
 * parsers.js — Pure client-side parsers for CSV, Excel (.xlsx/.xls), and Anki (.apkg/.txt/.tsv)
 * Ports all logic from anki_converter.py (including chemical-symbol POS fix & paired IELTS notes).
 */
(function (global) {
  "use strict";

  const VI_CHARS_REGEX = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

  const POS_MAP = {
    noun: "n", verb: "v", adjective: "adj", adverb: "adv",
    preposition: "prep", conjunction: "conj", pronoun: "pron",
    phrase: "phr", idiom: "idiom", expression: "exp"
  };

  // Thư viện nặng (~2,3 MB) chỉ nạp khi thật sự mở file Excel / Anki
  const _libPromises = {};
  function loadLib(globalName, src) {
    if (global[globalName]) return Promise.resolve();
    if (!_libPromises[src]) {
      _libPromises[src] = new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = src;
        el.onload = () => resolve();
        el.onerror = () => {
          delete _libPromises[src];
          el.remove();
          reject(new Error(`Không nạp được thư viện ${src}`));
        };
        document.head.appendChild(el);
      });
    }
    return _libPromises[src];
  }

  function isVietnamese(text) {
    return VI_CHARS_REGEX.test(text || "");
  }

  function cleanHtml(text) {
    if (!text) return "";
    let s = String(text);
    s = s.replace(/<(br|div|p|li)\s*\/?>/gi, "\n");
    s = s.replace(/<\/(p|div|li)>/gi, "\n");
    // Cloze: {{c1::word::hint}} -> word
    s = s.replace(/\{\{c\d+::([^:}]+)(?:::.*?)?\}\}/g, "$1");
    // Strip HTML tags
    s = s.replace(/<[^>]+>/g, "");
    // Unescape HTML entities using textarea
    const ta = document.createElement("textarea");
    ta.innerHTML = s;
    s = ta.value;
    // Spaces & sound tags
    s = s.replace(/\u00a0/g, " ").replace(/[\u200b\ufeff]/g, "");
    s = s.replace(/\[sound:[^\]]+\]/g, "");
    s = s.replace(/[ \t]+/g, " ");
    return s
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .join("\n");
  }

  function extractPos(text) {
    let s = String(text || "");
    let pos = "";
    const fullWordRe = /\b(noun|verb|adjective|adverb|preposition|conjunction|pronoun|phrase|idiom|expression)\b/i;
    // Case-sensitive for abbreviations so chemical symbols (N), (O) are NOT treated as (n)
    const abbrRe = /\((n|v|adj|adv|prep|conj|pron|num|art|phrase|phr|idiom|exp)\.?\)/;

    let match = abbrRe.exec(s);
    if (!match) {
      match = fullWordRe.exec(s);
    }
    if (match) {
      const raw = (match[1] || "").toLowerCase().replace(/\.$/, "");
      pos = POS_MAP[raw] || raw;
      s = s.replace(match[0], "").replace(/^[\s()[\],-]+|[\s()[\],-]+$/g, "").trim();
    }
    return { word: s, pos };
  }

  // RFC-4180 compliant CSV parser (handles quoted commas, quotes, CRLF/LF, BOM)
  function parseDelimitedText(text, delimiter = null) {
    let src = String(text || "").replace(/^\ufeff/, "");
    if (!delimiter) {
      const firstLine = src.split(/\r?\n/, 1)[0] || "";
      delimiter = firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";
    }

    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQuotes) {
        if (ch === '"') {
          if (src[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          row.push(field);
          field = "";
        } else if (ch === "\r") {
          if (src[i + 1] === "\n") i++;
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
        } else if (ch === "\n") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  function rowsToVocabObjects(rows) {
    if (!rows || !rows.length) return [];
    const first = rows[0].map((c) => String(c || "").trim().toLowerCase());
    const hasHeader =
      first.some((h) => ["word", "en", "english", "từ", "tu", "meaning", "vi", "nghĩa", "front"].includes(h));

    const startIdx = hasHeader ? 1 : 0;
    const words = [];
    for (let i = startIdx; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 2) continue;
      if (String(r[0] || "").startsWith("#")) continue;

      const c0 = String(r[0] || "").trim();
      const c1 = String(r[1] || "").trim();
      const c2 = String(r[2] || "").trim();
      const c3 = String(r[3] || "").trim();
      const c4 = String(r[4] || "").trim();

      if (hasHeader || r.length >= 3) {
        // LexFlow standard CSV: word, type, meaning, example, translate_example
        const en = c0;
        const pos = c1;
        const vi = c2 || c1;
        if (en && vi) {
          words.push({
            word: en,
            type: c2 ? pos : "",
            meaning: vi,
            example: c3,
            translate_example: c4
          });
        }
      } else {
        // 2-column TXT/TSV from Anki
        let f0 = cleanHtml(c0);
        let f1 = cleanHtml(c1);
        let rawW = f0, vi = f1;
        if (isVietnamese(f0) && !isVietnamese(f1)) {
          rawW = f1;
          vi = f0;
        }
        const extracted = extractPos(rawW);
        if ((extracted.word || rawW) && vi) {
          words.push({
            word: extracted.word || rawW,
            type: extracted.pos,
            meaning: vi,
            example: "",
            translate_example: ""
          });
        }
      }
    }
    return words;
  }

  function rowsToQuizObjects(rows) {
    if (!rows || !rows.length) return [];
    const first = rows[0].map((c) => String(c || "").trim().toLowerCase());
    const hasHeader = first.some((h) => ["question", "câu hỏi", "answer", "đáp án"].includes(h));
    const startIdx = hasHeader ? 1 : 0;
    const items = [];
    for (let i = startIdx; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 2) continue;
      const q = String(r[0] || "").trim();
      const ans = String(r[1] || "").trim().toUpperCase();
      const A = String(r[2] || "").trim();
      const B = String(r[3] || "").trim();
      const C = String(r[4] || "").trim();
      const D = String(r[5] || "").trim();
      if (q && ans) {
        items.push({ question: q, answer: ans, A, B, C, D });
      }
    }
    return items;
  }

  async function parseSpreadsheetArrayBuffer(buffer) {
    await loadLib("XLSX", "libs/xlsx.full.min.js");
    if (!global.XLSX) {
      throw new Error("Thư viện đọc Excel (SheetJS) chưa được nạp.");
    }
    const wb = global.XLSX.read(buffer, { type: "array" });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) return [];
    const ws = wb.Sheets[firstSheet];
    return global.XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
  }

  let _sqlPromise = null;
  async function getSqlEngine() {
    await loadLib("initSqlJs", "libs/sql-asm.js");
    if (!global.initSqlJs) {
      throw new Error("Thư viện SQLite (sql-asm.js) chưa được nạp.");
    }
    if (!_sqlPromise) {
      _sqlPromise = global.initSqlJs();
    }
    return _sqlPromise;
  }

  function readAnki21bFieldNames(SQL, dbObj) {
    const queryFields = (db) => {
      const res = db.exec("SELECT ntid, ord, name FROM fields;");
      return res.length ? res[0].values : [];
    };

    let rows = [];
    try {
      rows = queryFields(dbObj.db);
    } catch (_) {
      try {
        dbObj.db.exec("PRAGMA writable_schema = ON;");
        dbObj.db.exec("UPDATE sqlite_master SET sql = replace(sql, 'COLLATE unicase', '') WHERE sql LIKE '%unicase%';");
        try {
          dbObj.db.exec("PRAGMA writable_schema = RESET;");
          rows = queryFields(dbObj.db);
        } catch (__) {
          dbObj.db.exec("PRAGMA writable_schema = OFF;");
          const patched = dbObj.db.export();
          dbObj.db.close();
          dbObj.db = new SQL.Database(patched);
          rows = queryFields(dbObj.db);
        }
      } catch (__) {
        rows = [];
      }
    }

    const grouped = {};
    for (const [ntid, ord, name] of rows) {
      const key = Number(ntid);
      if (Number.isNaN(key)) continue;
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push({ ord: Number(ord) || 0, name: String(name || "").trim().toLowerCase() });
    }
    const map = {};
    for (const [ntid, list] of Object.entries(grouped)) {
      list.sort((a, b) => a.ord - b.ord);
      map[ntid] = list.map((f) => f.name);
    }
    return map;
  }

  function mapNoteByFieldNames(parts, fieldNames) {
    let word = "";
    let pos = "";
    let meaningPrimary = "";
    let meaningFallback = "";
    let ex = "";
    let exVi = "";

    const isIgnored = (name) =>
      ["nhiễu", "distractor", "ảnh", "image", "img", "âm thanh", "audio", "sound", "đục lỗ", "cloze", "ipa", "phonetic", "pronunciation", "classify", "comment", "header", "occlusion"].some((k) => name.includes(k));

    fieldNames.forEach((name, idx) => {
      if (idx >= parts.length) return;
      const val = String(parts[idx] || "").trim();
      if (!val || isIgnored(name)) return;

      if (["translate_example", "dịch ví dụ", "example_translation", "example translation", "nghĩa ví dụ", "nghĩa của ví dụ"].some((k) => name.includes(k))) {
        if (!exVi) exVi = val;
      } else if (["từ loại", "part of speech", "word type", "pos", "loại từ", "type"].some((k) => name === k || name.includes(k))) {
        if (!pos) pos = val;
      } else if (["từ vựng", "word", "expression", "front", "term", "vocabulary", "vocab"].some((k) => name === k || name.includes(k)) || name === "từ") {
        if (!word) word = val;
      } else if (["nghĩa tiếng việt", "vietnamese", "meaning", "nghĩa", "back", "dịch"].some((k) => name.includes(k))) {
        if (!meaningPrimary) meaningPrimary = val;
      } else if (["definition", "nghĩa tiếng anh", "english meaning"].some((k) => name.includes(k))) {
        if (!meaningFallback) meaningFallback = val;
      } else if (["example", "sentence", "ví dụ"].some((k) => name.includes(k))) {
        if (!ex) ex = val;
      }
    });

    return {
      word,
      pos,
      meaning: meaningPrimary || meaningFallback,
      ex,
      exVi
    };
  }

  // ── Âm thanh & ảnh trong .apkg ────────────────────────────
  // Danh sách từ → Map(tên file → hàm đọc Blob). Để ngoài mảng từ để không bị lưu vào state.
  const _mediaByWords = new WeakMap();

  const MEDIA_MIME = {
    mp3: "audio/mpeg", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", wav: "audio/wav",
    m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac", webm: "audio/webm",
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
    avif: "image/avif", bmp: "image/bmp"
  };

  // Anki mới: danh mục media là protobuf MediaEntries { repeated MediaEntry { name = 1; ... } = 1 }
  function readMediaEntryNames(bytes) {
    let pos = 0;
    const varint = () => {
      let value = 0;
      let mul = 1;
      while (pos < bytes.length) {
        const b = bytes[pos++];
        value += (b & 0x7f) * mul;
        if (b < 0x80) break;
        mul *= 128;
      }
      return value;
    };
    const readFields = (end, onBytes) => {
      while (pos < end) {
        const tag = varint();
        const wire = tag & 7;
        if (wire === 0) varint();
        else if (wire === 1) pos += 8;
        else if (wire === 5) pos += 4;
        else if (wire === 2) {
          const len = varint();
          const stop = pos + len;
          onBytes(tag >>> 3, stop);
          pos = stop;
        } else throw new Error("Danh mục media không hợp lệ");
      }
    };
    const names = [];
    readFields(bytes.length, (field, stop) => {
      if (field !== 1) return;
      let name = "";
      readFields(stop, (sub, subStop) => {
        if (sub === 1) name = new TextDecoder().decode(bytes.subarray(pos, subStop));
      });
      names.push(name);
    });
    return names;
  }

  async function readApkgMedia(zip) {
    const loaders = new Map();
    const index = zip.file("media");
    if (!index) return loaders;
    const isZstd = (b) => b.length > 4 && b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd;
    try {
      const raw = await index.async("uint8array");
      const entries = isZstd(raw)
        ? readMediaEntryNames(global.fzstd.decompress(raw)).map((name, i) => [String(i), name])
        : Object.entries(JSON.parse(new TextDecoder().decode(raw)));
      for (const [zipName, name] of entries) {
        const entry = zip.file(zipName);
        const mime = MEDIA_MIME[String(name).split(".").pop().toLowerCase()];
        if (!entry || !mime) continue;
        loaders.set(name.normalize("NFC"), async () => {
          const data = await entry.async("uint8array");
          return new Blob([isZstd(data) ? global.fzstd.decompress(data) : data], { type: mime });
        });
      }
    } catch (err) {
      console.warn("Không đọc được media trong .apkg:", err);
    }
    return loaders;
  }

  // Ưu tiên media của chính từ vựng, bỏ qua media thuộc câu ví dụ
  function findNoteMedia(flds, fieldNames, loaders) {
    const out = {};
    if (!loaders.size) return out;
    const isExample = (i) => /ví dụ|example|sentence/.test(fieldNames[i] || "");
    const decode = (n) => {
      const ta = document.createElement("textarea");
      ta.innerHTML = n;
      let name = ta.value;
      if (!loaders.has(name.normalize("NFC"))) {
        try { name = decodeURIComponent(name); } catch (_) {}
      }
      return name.normalize("NFC");
    };
    String(flds || "").split("\x1f").forEach((raw, i) => {
      if (isExample(i)) return;
      const snd = /\[sound:([^\]]+)\]/.exec(raw);
      const img = /<img[^>]+src\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(raw);
      if (snd && !out.audio && loaders.has(decode(snd[1]))) out.audio = decode(snd[1]);
      const src = img && decode(img[1] || img[2] || img[3]);
      if (src && !out.image && loaders.has(src)) out.image = src;
    });
    return out;
  }

  /** Lưu media mà các từ đang dùng rồi đổi tên file thành khóa "<deckId>::<tên>". Trả về số file đã lưu. */
  async function storeWordMedia(deckId, words) {
    const loaders = _mediaByWords.get(words);
    _mediaByWords.delete(words);
    if (!loaders) return 0;
    const storage = global.LexStorage;
    const names = Array.from(new Set(words.flatMap((w) => [w.audio, w.image]).filter(Boolean)));
    const saved = new Set();
    await storage.removeDeckMedia(deckId);
    try {
      for (let i = 0; i < names.length; i += 50) {
        const chunk = names.slice(i, i + 50);
        const batch = [];
        for (const name of chunk) {
          try {
            batch.push([`${deckId}::${name}`, await loaders.get(name)()]);
          } catch (_) {} // file media hỏng: bỏ qua, từ đó dùng giọng đọc máy
        }
        await storage.putMediaBatch(batch);
        batch.forEach(([key]) => saved.add(key));
      }
    } catch (err) {
      console.warn("Không lưu hết media Anki:", err);
    }
    for (const w of words) {
      for (const field of ["audio", "image"]) {
        if (!w[field]) continue;
        const key = `${deckId}::${w[field]}`;
        if (saved.has(key)) w[field] = key;
        else delete w[field];
      }
    }
    return saved.size;
  }

  async function parseApkgBuffer(arrayBuffer) {
    await loadLib("JSZip", "libs/jszip.min.js");
    if (!global.JSZip) {
      throw new Error("Thư viện JSZip chưa được nạp.");
    }
    const zip = await global.JSZip.loadAsync(arrayBuffer);
    let dbBytes = null;

    // Prefer collection.anki21b (modern Anki 23.10+) because such .apkg files
    // also include a 1-card stub collection.anki2 ("Please update Anki").
    if (zip.file("collection.anki21b")) {
      await loadLib("fzstd", "libs/fzstd.min.js");
      if (!global.fzstd) {
        throw new Error("File Anki dùng nén zstd nhưng thiếu thư viện fzstd.");
      }
      const compressed = await zip.file("collection.anki21b").async("uint8array");
      dbBytes = global.fzstd.decompress(compressed);
    } else if (zip.file("collection.anki21")) {
      dbBytes = await zip.file("collection.anki21").async("uint8array");
    } else if (zip.file("collection.anki2")) {
      dbBytes = await zip.file("collection.anki2").async("uint8array");
    } else {
      throw new Error("Không tìm thấy cơ sở dữ liệu collection.anki trong file .apkg");
    }

    const media = await readApkgMedia(zip);
    const SQL = await getSqlEngine();
    const dbObj = { db: new SQL.Database(dbBytes) };

    let models = {};
    let modelFieldNames = {};
    let notes = [];
    try {
      try {
        const colRes = dbObj.db.exec("SELECT models FROM col LIMIT 1;");
        if (colRes.length && colRes[0].values.length && colRes[0].values[0][0]) {
          models = JSON.parse(colRes[0].values[0][0]);
        }
      } catch (_) {}

      for (const [midStr, m] of Object.entries(models)) {
        const mid = Number(midStr);
        if (!Number.isNaN(mid) && m && Array.isArray(m.flds)) {
          modelFieldNames[mid] = m.flds.map((f) => String(f.name || "").trim().toLowerCase());
        }
      }

      if (!Object.keys(modelFieldNames).length) {
        modelFieldNames = readAnki21bFieldNames(SQL, dbObj);
      }

      const notesRes = dbObj.db.exec("SELECT id, mid, flds FROM notes ORDER BY id;");
      if (notesRes.length) {
        notes = notesRes[0].values;
      }
    } finally {
      dbObj.db.close();
    }

    if (!notes.length) return [];

    let vocabCand = 0;
    let sentenceCand = 0;
    const cleanedNotes = [];

    for (const [nid, mid, flds] of notes) {
      const parts = String(flds || "").split("\x1f").map((p) => cleanHtml(p));
      const f0 = parts[0] || "";
      const f1 = parts[1] || "";
      const lines1 = f1.split("\n").map((l) => l.trim()).filter(Boolean);

      let isVocabCard = false;
      if (lines1.length && !isVietnamese(f0)) {
        const firstLine = lines1[0];
        const wordsCount = firstLine.split(/\s+/).length;
        if (wordsCount <= 6 && firstLine.length <= 50) {
          const hasSlash = lines1.slice(1).some((l) => l.startsWith("/") && l.endsWith("/"));
          const f0Low = f0.toLowerCase();
          const hasDef =
            f0Low.includes("definition:") ||
            ["(n)", "(v)", "(adj)", "(adv)", "(prep)", "(conj)", "(pron)"].some((p) => f0Low.startsWith(p));
          const hasPos = /(?:\b(noun|verb|adjective|adverb)\b|\((n|v|adj|adv|prep|conj|pron|phrase|phr|idiom)\.?\)\s*$)/i.test(
            firstLine
          );
          if (hasSlash || hasDef || (hasPos && lines1.length >= 2)) {
            isVocabCard = true;
          }
        }
      }

      if (isVocabCard) vocabCand++;
      else if (f0.includes(" ") && f1.includes(" ") && f0.length > 10 && f1.length > 10) sentenceCand++;

      const noteMedia = findNoteMedia(flds, modelFieldNames[mid] || [], media);
      cleanedNotes.push({ nid, mid, parts, isVocabCard, noteMedia });
    }

    const hasPairedExamples = vocabCand >= 10 && sentenceCand >= 10;
    const results = [];

    if (hasPairedExamples) {
      let currVocab = null;
      for (const note of cleanedNotes) {
        const f0 = note.parts[0] || "";
        const f1 = note.parts[1] || "";
        if (note.isVocabCard) {
          const lines = f1.split("\n").map((l) => l.trim()).filter(Boolean);
          const wordRaw = lines.length ? lines[0] : f0;
          let { word, pos } = extractPos(wordRaw);
          if (!pos) pos = extractPos(f0).pos;

          const meaningLines = lines.slice(1).filter((l) => !(l.startsWith("/") && l.endsWith("/")));
          const meaning = meaningLines.length ? meaningLines.join(", ") : f0;

          currVocab = { word, type: pos, meaning, example: "", translate_example: "", ...note.noteMedia };
          results.push(currVocab);
        } else if (currVocab && !currVocab.example) {
          if (isVietnamese(f0) && !isVietnamese(f1)) {
            currVocab.translate_example = f0;
            currVocab.example = f1;
          } else if (isVietnamese(f1) && !isVietnamese(f0)) {
            currVocab.translate_example = f1;
            currVocab.example = f0;
          } else {
            currVocab.translate_example = f0;
            currVocab.example = f1;
          }
        }
      }
    } else {
      for (const note of cleanedNotes) {
        const parts = note.parts;
        const fieldNames = modelFieldNames[note.mid] || [];
        let word = "", pos = "", meaning = "", ex = "", exVi = "";

        if (parts.length >= 3 && fieldNames.length) {
          const mapped = mapNoteByFieldNames(parts, fieldNames);
          word = mapped.word;
          pos = mapped.pos;
          meaning = mapped.meaning;
          ex = mapped.ex;
          exVi = mapped.exVi;
        }

        if (!word || !meaning) {
          const f0 = parts[0] || "";
          const f1 = parts[1] || "";
          const f2 = parts[2] || "";
          if (!f0 && !f1) continue;

          let wordRaw = f0;
          if (isVietnamese(f0) && !isVietnamese(f1)) {
            wordRaw = f1;
            meaning = f0;
          } else {
            wordRaw = f0;
            meaning = f1;
          }
          const wLines = wordRaw.split("\n").map((l) => l.trim()).filter(Boolean);
          const ext = extractPos(wLines[0] || wordRaw);
          word = ext.word;
          if (ext.pos && !pos) pos = ext.pos;
          if (!pos) pos = extractPos(meaning).pos;
          if (f2 && !ex) ex = f2;
        }

        if (word.trim()) {
          results.push({
            word: word.trim(),
            type: pos.trim(),
            meaning: meaning.trim(),
            example: ex.trim(),
            translate_example: exVi.trim(),
            ...note.noteMedia
          });
        }
      }
    }

    // Deduplicate while preserving order
    const unique = [];
    const seen = new Set();
    for (const item of results) {
      if (!item.word || !item.meaning) continue;
      const key = `${item.word.trim().toLowerCase()}|${item.meaning.trim().toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(item);
      }
    }
    _mediaByWords.set(unique, media);
    return unique;
  }

  async function parseVocabFile(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith(".apkg")) {
      const buf = await file.arrayBuffer();
      return parseApkgBuffer(buf);
    }
    if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
      const buf = await file.arrayBuffer();
      const rows = await parseSpreadsheetArrayBuffer(buf);
      return rowsToVocabObjects(rows);
    }
    if (name.endsWith(".csv") || name.endsWith(".txt") || name.endsWith(".tsv")) {
      const txt = await file.text();
      const delim = name.endsWith(".tsv") ? "\t" : null;
      const rows = parseDelimitedText(txt, delim);
      return rowsToVocabObjects(rows);
    }
    throw new Error("Định dạng tệp chưa hỗ trợ. Vui lòng chọn .csv, .xlsx, .apkg hoặc .txt.");
  }

  async function parseQuizFile(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
      const buf = await file.arrayBuffer();
      const rows = await parseSpreadsheetArrayBuffer(buf);
      return rowsToQuizObjects(rows);
    }
    const txt = await file.text();
    const rows = parseDelimitedText(txt, name.endsWith(".tsv") ? "\t" : null);
    return rowsToQuizObjects(rows);
  }

  const RELATION_HEADER_TOKENS = new Set([
    "word", "words", "term", "question", "base", "từ", "tu", "từ gốc", "từ câu hỏi",
    "synonym", "synonyms", "synonym_1", "synonym 1", "đồng nghĩa", "dong nghia",
    "antonym", "antonyms", "antonym_1", "antonym 1", "trái nghĩa", "trai nghia"
  ]);

  function _looksLikeRelationHeader(row) {
    if (!row || !row.length) return false;
    const cells = row.map((c) => String(c || "").trim().toLowerCase()).filter(Boolean);
    if (!cells.length) return false;
    // Match exact header labels or pattern like syn1, ant2, synonym1, đồng nghĩa 1
    const matches = cells.filter(
      (c) =>
        RELATION_HEADER_TOKENS.has(c) ||
        /^(syn|synonym|ant|antonym|đồng nghĩa|trái nghĩa|word|col)[_\s-]?\d*$/i.test(c)
    );
    return matches.length >= 2 || (cells.length >= 1 && RELATION_HEADER_TOKENS.has(cells[0]));
  }

  function rowsToRelationObjects(rows, kind) {
    if (!rows || !rows.length) return [];
    const startIdx = _looksLikeRelationHeader(rows[0]) ? 1 : 0;
    const items = [];

    for (let i = startIdx; i < rows.length; i++) {
      const r = rows[i];
      if (!r || !r.length) continue;

      // Clean cells & deduplicate within row preserving order
      const cleanCells = [];
      const seen = new Set();
      for (const cell of r) {
        const val = String(cell == null ? "" : cell).trim();
        if (!val) continue;
        const low = val.toLowerCase();
        if (!seen.has(low)) {
          seen.add(low);
          cleanCells.push(val);
        }
      }

      if (cleanCells.length < 2) continue;

      if (kind === "antonym") {
        // Column 0 is question word, columns 1..N are antonyms
        items.push({
          base: cleanCells[0],
          antonyms: cleanCells.slice(1)
        });
      } else {
        // Synonym: all words on the row are synonymous with each other
        items.push({
          words: cleanCells
        });
      }
    }
    return items;
  }

  async function parseRelationFile(file, kind = "synonym") {
    const name = file.name.toLowerCase();
    let rows;
    if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
      const buf = await file.arrayBuffer();
      rows = await parseSpreadsheetArrayBuffer(buf);
    } else if (name.endsWith(".csv") || name.endsWith(".txt") || name.endsWith(".tsv")) {
      const txt = await file.text();
      rows = parseDelimitedText(txt, name.endsWith(".tsv") ? "\t" : null);
    } else {
      throw new Error("Định dạng chưa hỗ trợ. Vui lòng chọn file .csv, .xlsx, .xls hoặc .tsv");
    }
    return rowsToRelationObjects(rows, kind);
  }

  global.LexParsers = {
    parseVocabFile,
    storeWordMedia,
    parseQuizFile,
    parseRelationFile,
    parseDelimitedText,
    rowsToVocabObjects,
    rowsToQuizObjects,
    rowsToRelationObjects
  };
})(window);
