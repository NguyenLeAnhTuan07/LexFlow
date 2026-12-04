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

  async function parseApkgBuffer(arrayBuffer) {
    if (!global.JSZip) {
      throw new Error("Thư viện JSZip chưa được nạp.");
    }
    const zip = await global.JSZip.loadAsync(arrayBuffer);
    let dbBytes = null;

    // Prefer collection.anki21b (modern Anki 23.10+) because such .apkg files
    // also include a 1-card stub collection.anki2 ("Please update Anki").
    if (zip.file("collection.anki21b")) {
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

      cleanedNotes.push({ nid, mid, parts, isVocabCard });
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

          currVocab = { word, type: pos, meaning, example: "", translate_example: "" };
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
            translate_example: exVi.trim()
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
    parseQuizFile,
    parseRelationFile,
    parseDelimitedText,
    rowsToVocabObjects,
    rowsToQuizObjects,
    rowsToRelationObjects
  };
})(window);
