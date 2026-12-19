/* ============================================================
   محلل البيانات — data layer
   parsing, column detection, aggregation
   ============================================================ */
(function (global) {
  "use strict";

  /* ---------- text helpers ---------- */
  const AR_DIGITS = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9", "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };

  function fixDigits(s) {
    return String(s).replace(/[٠-٩۰-۹]/g, d => AR_DIGITS[d] || d);
  }

  function normalize(s) {
    if (s === null || s === undefined) return "";
    let t = fixDigits(String(s)).toLowerCase().trim();
    t = t.replace(/[\u064B-\u0652\u0670\u0640]/g, ""); // diacritics + tatweel
    t = t.replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي");
    t = t.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return t;
  }

  function parseNumber(v) {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number") return isFinite(v) ? v : null;
    let s = fixDigits(v).trim();
    if (!s) return null;
    let neg = /^\(.*\)$/.test(s);
    s = s.replace(/[()]/g, "");
    s = s.replace(/[٪%]/g, "");
    s = s.replace(/\s|\u00a0/g, "");
    // thousands separators
    if (s.includes(",") && s.includes(".")) {
      if (s.lastIndexOf(",") > s.lastIndexOf(".")) { s = s.replace(/\./g, "").replace(",", "."); }
      else { s = s.replace(/,/g, ""); }
    } else if ((s.match(/,/g) || []).length >= 1 && !/,\d{1,2}$/.test(s)) {
      s = s.replace(/,/g, "");
    } else if (s.includes(",")) {
      s = s.replace(",", ".");
    }
    s = s.replace(/[^\d.\-+]/g, "");
    const n = parseFloat(s);
    if (!isFinite(n)) return null;
    return neg ? -n : n;
  }

  const AR_MONTHS = {
    "يناير": 1, "فبراير": 2, "مارس": 3, "ابريل": 4, "مايو": 5, "يونيو": 6, "يوليو": 7, "اغسطس": 8, "سبتمبر": 9, "اكتوبر": 10, "نوفمبر": 11, "ديسمبر": 12,
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6, "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12
  };

  function excelSerialToDate(n) {
    const ms = Math.round((n - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return isNaN(d) ? null : new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }

  function parseDate(v) {
    if (v === null || v === undefined || v === "") return null;
    if (v instanceof Date && !isNaN(v)) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
    if (typeof v === "number") {
      if (v > 20000 && v < 60000) return excelSerialToDate(v);
      if (v > 1900 && v < 2100) return new Date(v, 0, 1);
      return null;
    }
    let s = fixDigits(v).trim();
    if (!s) return null;
    // a bare number is a quantity or a code, not a date (guard against Date parsing "400" as a year)
    if (/^\d{1,8}$/.test(s)) return null;
    // yyyy-mm-dd
    let m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    // dd/mm/yyyy or dd-mm-yy
    m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/);
    if (m) {
      let y = +m[3]; if (y < 100) y += y > 70 ? 1900 : 2000;
      const d = +m[1], mo = +m[2];
      if (d <= 31 && mo <= 12) return new Date(y, mo - 1, d);
      if (mo <= 31 && d <= 12) return new Date(y, d - 1, mo);
    }
    // 12 ديسمبر 2026 / 12 Dec 2026
    const norm = normalize(s);
    const parts = norm.split(" ");
    if (parts.length >= 2) {
      const day = parseInt(parts[0], 10);
      const monName = parts.find(p => AR_MONTHS[p]);
      const yearPart = parts.find(p => /^\d{4}$/.test(p));
      if (day && monName) return new Date(yearPart ? +yearPart : new Date().getFullYear(), AR_MONTHS[monName] - 1, day);
    }
    return null;
  }

  const pad = n => (n < 10 ? "0" : "") + n;
  const dayKey = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());

  /* ---------- field dictionary ---------- */
  const FIELDS = [
    { key: "date", label: "التاريخ", kind: "date", aliases: ["التاريخ", "تاريخ", "اليوم", "تاريخ الانتاج", "تاريخ اليوم", "date", "day", "production date"] },
    { key: "line", label: "الخط / القسم", kind: "text", aliases: ["الخط", "خط الانتاج", "الخط الانتاجي", "خط", "القسم", "قسم الانتاج", "السكشن", "line", "production line", "section", "dept", "department", "cell", "وحدة الانتاج"] },
    { key: "style", label: "الموديل / الستايل", kind: "text", aliases: ["الموديل", "موديل", "الستايل", "ستايل", "كود الموديل", "اسم الموديل", "style", "style no", "style name", "model", "model no"] },
    { key: "order", label: "رقم الأوردر", kind: "text", aliases: ["رقم الاوردر", "الاوردر", "اوردر", "امر التشغيل", "رقم امر التشغيل", "رقم الطلب", "order", "order no", "order number", "po", "po no", "ref", "job order"] },
    { key: "size", label: "المقاس", kind: "text", aliases: ["المقاس", "مقاس", "المقاسات", "size", "size name"] },
    { key: "fabric", label: "نوع القماش", kind: "text", aliases: ["نوع القماش", "القماش", "الخامه", "الخامة", "قماش", "fabric", "fabric type", "material", "composition"] },
    { key: "fabricUsed", label: "القماش المصروف", kind: "number", aliases: ["القماش المصروف", "متر القماش", "امتار القماش", "صرف القماش", "استهلاك القماش", "المتر المستهلك", "امتار", "متر", "fabric used", "fabric consumption", "meters used", "metres used", "mtrs", "issued meters"] },
    { key: "roll", label: "رقم الرول / الباتش", kind: "text", aliases: ["رقم الرول", "الرول", "رول", "رقم الباتش", "باتش", "roll", "roll no", "batch", "batch no", "lot no"] },
    { key: "width", label: "عرض القماش (سم)", kind: "number", aliases: ["عرض القماش", "العرض", "عرض", "عرض القماش سم", "عرض القماش (سم)", "fabric width", "width", "width cm", "gsm width"] },
    { key: "fabricReturned", label: "المرتجع للمخزن", kind: "number", aliases: ["المرتجع للمخزن", "بواقي القماش", "البواقي", "بواقي", "المرتجع قماش", "returned to store", "leftover", "fabric returned", "balance returned"] },
    { key: "fabricPrice", label: "سعر القماش", kind: "number", aliases: ["سعر المتر", "سعر الكيلو", "سعر المتر الكيلو", "سعر القماش", "سعر المتر/الكيلو", "fabric price", "price per meter", "price per kg", "price per metre"] },
    { key: "consPerPiece", label: "استهلاك القطعة (م)", kind: "number", aliases: ["استهلاك القطعه", "متر القطعه", "استهلاك القطعة للقماش", "الاستهلاك القياسي", "متر للقطعه", "consumption per piece", "cons per pcs", "per piece consumption", "m pc", "mpc", "std consumption"] },
    { key: "color", label: "اللون", kind: "text", aliases: ["اللون", "لون", "الالوان", "color", "colour"] },
    { key: "batch", label: "التشغيلة / الشحنة", kind: "text", aliases: ["التشغيله", "تشغيله", "الباتش", "باتش", "الشحنه", "شحنه", "رقم الشحنه", "رقم التشغيله", "باتش القماش", "lot", "batch", "batch no", "fabric batch", "roll"] },
    { key: "qty", label: "الكمية المنتجة", kind: "number", aliases: ["الكميه المنتجه", "الكميه", "كميه", "الانتاج", "انتاج", "الانتاج اليومي", "عدد القطع", "القطع", "قطعه", "المنتجه", "الكميه المنتج", "qty", "quantity", "produced", "output", "pcs", "pieces", "units", "produced qty", "total qty"] },
    { key: "unit", label: "الوحدة", kind: "text", aliases: ["الوحده", "وحده القياس", "unit", "uom", "unit of measure"] },
    { key: "defects", label: "العيوب / المرفوض", kind: "number", aliases: ["العيوب", "عيوب", "عدد العيوب", "المرفوض", "مرفوض", "الهالك", "هالك", "التالف", "تالف", "المرتجع من الجوده", "defects", "defect qty", "rejects", "rejected", "reject", "waste", "defective", "spoilage", "second"] },
    { key: "defectType", label: "نوع العيب", kind: "text", aliases: ["نوع العيب", "انواع العيوب", "سبب العيب", "العيب", "المشكله", "نوع المشكله", "defect type", "defect", "defect reason", "reason", "problem"] },
    { key: "downtime", label: "وقت التوقف", kind: "number", aliases: ["وقت التوقف", "التوقف", "ساعات التوقف", "الداون تايم", "وقت ضائع", "الوقت الضائع", "ساعات ضائعه", "downtime", "down time", "stoppage", "lost time", "hours lost", "stop hours"] },
    { key: "target", label: "الهدف / المستهدف", kind: "number", aliases: ["الهدف", "المستهدف", "التارجت", "هدف الانتاج", "الخطه", "المخطط", "plan", "target", "quota", "planned", "plan qty", "target qty"] },
    { key: "shift", label: "الوردية", kind: "text", aliases: ["الورديه", "الشيفت", "الفتره", "shift", "shift name"] },
    { key: "supervisor", label: "المشرف / المسؤول", kind: "text", aliases: ["المشرف", "مسؤول الخط", "المسؤول", "supervisor", "leader", "line leader", "operator", "فني"] },
    { key: "notes", label: "ملاحظات", kind: "text", aliases: ["ملاحظات", "ملاحظه", "تعليقات", "notes", "note", "comments", "remarks", "comment"] },
    { key: "price", label: "السعر", kind: "number", aliases: ["السعر", "سعر الوحده", "سعر القطعه", "سعر البيع", "price", "unit price", "selling price"] },
    { key: "cost", label: "التكلفة", kind: "number", aliases: ["التكلفه", "تكلفه القطعه", "تكلفه", "cost", "unit cost"] },
    { key: "sales", label: "المبيعات / القيمة", kind: "number", aliases: ["المبيعات", "اجمالي المبيعات", "القيمه", "الاجمالي", "sales", "amount", "revenue", "total", "value", "net sales"] },
    { key: "branch", label: "الفرع / المحل", kind: "text", aliases: ["الفرع", "فرع", "المحل", "المتجر", "الموقع", "branch", "store", "shop", "location", "outlet"] },
    { key: "product", label: "المنتج / الصنف", kind: "text", aliases: ["المنتج", "الصنف", "صنف", "product", "item", "sku", "article"] },
    { key: "customer", label: "العميل", kind: "text", aliases: ["العميل", "اسم العميل", "customer", "client", "buyer"] },
    { key: "invoice", label: "رقم الفاتورة", kind: "text", aliases: ["رقم الفاتوره", "الفاتوره", "invoice", "invoice no", "bill", "receipt", "فاتوره"] },
    { key: "returns", label: "المرتجع", kind: "number", aliases: ["المرتجع", "مرتجع", "المرتجعات", "returns", "refund", "returned"] }
  ];

  const FIELD_BY_KEY = {};
  FIELDS.forEach(f => { FIELD_BY_KEY[f.key] = f; });

  /* ---------- column profiling ---------- */
  function profileColumn(values) {
    let num = 0, date = 0, text = 0, filled = 0;
    const uniques = new Set();
    values.forEach(v => {
      if (v === null || v === undefined || v === "") return;
      filled++;
      if (v instanceof Date) { date++; return; }
      if (typeof v === "number") { num++; return; }
      const s = String(v).trim();
      if (!s) return;
      if (uniques.size < 400) uniques.add(normalize(s));
      if (parseDate(v)) { date++; return; }
      if (parseNumber(s) !== null && /^[\d\s.,\-+()%٪٠-٩]+$/.test(fixDigits(s))) { num++; return; }
      text++;
    });
    const total = filled || 1;
    return {
      filled,
      kind: date / total > 0.6 ? "date" : num / total > 0.6 ? "number" : "text",
      distinct: uniques.size,
      ratioNum: num / total, ratioDate: date / total
    };
  }

  function scoreAlias(headerNorm, alias) {
    if (!headerNorm) return 0;
    if (headerNorm === alias) return 1000 + alias.length * 3;
    const ht = " " + headerNorm + " ";
    if (ht.includes(" " + alias + " ")) return 700 + alias.length * 2;
    if (headerNorm.startsWith(alias + " ") || headerNorm.endsWith(" " + alias)) return 620 + alias.length * 2;
    if (alias.length >= 3 && headerNorm.includes(alias)) return 480 + alias.length;
    return 0;
  }

  /* ---------- detect mapping ---------- */
  function detectMapping(headers, rows, opts) {
    opts = opts || {};
    const profiles = headers.map((h, i) => profileColumn(rows.map(r => r[i])));
    const headerNorms = headers.map(h => normalize(h));
    const candidates = [];
    FIELDS.forEach(f => {
      headerNorms.forEach((hn, ci) => {
        let best = 0;
        f.aliases.forEach(a => { best = Math.max(best, scoreAlias(hn, normalize(a))); });
        if (best > 0) {
          // type sanity
          const p = profiles[ci];
          if (f.kind === "number" && p.kind === "text" && p.ratioNum < 0.35) best -= 220;
          if (f.kind === "date" && p.ratioDate < 0.4) best -= 260;
          if (f.kind === "text" && p.kind === "number" && p.distinct > 50) best -= 120;
          candidates.push({ field: f.key, col: ci, score: best, viaHeader: true });
        }
      });
    });
    candidates.sort((a, b) => b.score - a.score);
    const mapping = {};
    const usedCols = new Set();
    candidates.forEach(c => {
      if (mapping[c.field] !== undefined) return;
      if (usedCols.has(c.col)) return;
      if (c.score < 200) return;
      mapping[c.field] = c.col;
      usedCols.add(c.col);
    });

    // sizes as separate columns (garment sheets often split quantity by size)
    const SIZE_RE = /^(xs|s|m|l|xl|xxl|2xl|3xl|4xl|5xl|صغير|وسط|متوسط|كبير|مقاس صغير|مقاس وسط|مقاس كبير)$/;
    const sizeCols = [];
    profiles.forEach((p, i) => {
      if (usedCols.has(i)) return;
      if (SIZE_RE.test(headerNorms[i]) && p.kind === "number" && p.ratioNum > 0.6) sizeCols.push(i);
    });
    if (sizeCols.length >= 2) mapping.qtySizeCols = sizeCols;

    // ---- type based fallbacks ----
    const free = [];
    profiles.forEach((p, i) => { if (!usedCols.has(i) && p.filled > 0) free.push(i); });
    const nums = free.filter(i => profiles[i].kind === "number" && profiles[i].ratioNum > 0.6);
    const dates = free.filter(i => profiles[i].kind === "date" || profiles[i].ratioDate > 0.6);
    const texts = free.filter(i => profiles[i].kind === "text" && profiles[i].distinct > 0);

    if (mapping.date === undefined && dates.length) mapping.date = dates[0];
    if (mapping.qty === undefined && nums.length && !(sizeCols.length >= 2) && !opts.noHeader) {
      // biggest-sum numeric column that is not obviously a year or an id
      let best = null, bestSum = -1;
      nums.forEach(i => {
        const sum = rows.reduce((s, r) => s + (parseNumber(r[i]) || 0), 0);
        if (sum > bestSum) { bestSum = sum; best = i; }
      });
      if (best !== null) mapping.qty = best;
    }
    if (mapping.line === undefined) {
      const cand = texts.find(i => profiles[i].distinct >= 2 && profiles[i].distinct <= 25);
      if (cand !== undefined) mapping.line = cand;
    }
    if (mapping.style === undefined) {
      const cand = texts.find(i => i !== mapping.line && profiles[i].distinct >= 2 && profiles[i].distinct <= 60);
      if (cand !== undefined) mapping.style = cand;
    }

    // confidence
    const confidence = {};
    FIELDS.forEach(f => {
      const col = mapping[f.key];
      if (col === undefined) { confidence[f.key] = 0; return; }
      const c = candidates.find(x => x.field === f.key && x.col === col);
      confidence[f.key] = c ? Math.min(1, c.score / 800) : 0.35; // fallback = low confidence
    });

    if (mapping.qtySizeCols) { confidence.qty = 0.5; }
    const required = ["qty"];
    const missing = required.filter(k => mapping[k] === undefined);
    const unsure = missing.length > 0 || (confidence.qty || 0) < 0.4 || (confidence.date || 0) < 0.3 && mapping.date !== undefined;

    return { mapping, profiles, confidence, missing, unsure, sizeCols };
  }

  /* ---------- dataset type ---------- */
  function detectType(mapping) {
    const has = k => mapping[k] !== undefined;
    let prod = 0, sales = 0;
    if (has("line")) prod += 3;
    if (has("style")) prod += 2;
    if (has("batch")) prod += 2;
    if (has("defects")) prod += 3;
    if (has("defectType")) prod += 2;
    if (has("downtime")) prod += 3;
    if (has("target")) prod += 2;
    if (has("shift")) prod += 1;
    if (has("color")) prod += 1;
    if (has("price") || has("cost") || has("sales")) sales += 4;
    if (has("branch")) sales += 3;
    if (has("customer")) sales += 2;
    if (has("invoice")) sales += 2;
    if (has("returns")) sales += 2;
    if (has("product")) sales += 1;
    if (prod === 0 && sales === 0) return { type: "unknown", prod, sales };
    if (prod === sales) return { type: "unknown", prod, sales };
    return { type: prod > sales ? "production" : "sales", prod, sales };
  }

  /* ---------- build records ---------- */
  function buildRecords(mapping, rows) {
    const out = [];
    const col = k => (mapping[k] === undefined ? -1 : mapping[k]);
    const cDate = col("date"), cLine = col("line"), cStyle = col("style"), cColor = col("color"),
      cBatch = col("batch"), cQty = col("qty"), cDef = col("defects"), cDefT = col("defectType"),
      cOrder = col("order"), cSize = col("size"), cFabric = col("fabric"), cFabUsed = col("fabricUsed"), cCons = col("consPerPiece"),
      cRoll = col("roll"), cWidth = col("width"), cFabRet = col("fabricReturned"), cFabPrice = col("fabricPrice"),
      cDown = col("downtime"), cTarget = col("target"), cShift = col("shift"), cSup = col("supervisor"),
      cNotes = col("notes"), cPrice = col("price"), cCost = col("cost"), cSales = col("sales"),
      cBranch = col("branch"), cProduct = col("product"), cCustomer = col("customer"), cInvoice = col("invoice"),
      cReturns = col("returns"), cUnit = col("unit");

    const sizeCols = Array.isArray(mapping.qtySizeCols) ? mapping.qtySizeCols : null;

    rows.forEach(r => {
      if (!r || r.length === 0) return;
      let qty = cQty >= 0 ? parseNumber(r[cQty]) : null;
      if (qty === null && sizeCols) {
        let sumSizes = 0, anySize = false;
        sizeCols.forEach(i => { const v = parseNumber(r[i]); if (v !== null) { sumSizes += v; anySize = true; } });
        if (anySize) qty = sumSizes;
      }
      const rec = {
        date: cDate >= 0 ? parseDate(r[cDate]) : null,
        line: cLine >= 0 ? cleanText(r[cLine]) : null,
        style: cStyle >= 0 ? cleanText(r[cStyle]) : null,
        color: cColor >= 0 ? cleanText(r[cColor]) : null,
        batch: cBatch >= 0 ? cleanText(r[cBatch]) : null,
        order: cOrder >= 0 ? cleanText(r[cOrder]) : null,
        size: cSize >= 0 ? cleanText(r[cSize]) : null,
        fabric: cFabric >= 0 ? cleanText(r[cFabric]) : null,
        fabricUsed: cFabUsed >= 0 ? parseNumber(r[cFabUsed]) : null,
        consPerPiece: cCons >= 0 ? parseNumber(r[cCons]) : null,
        roll: cRoll >= 0 ? cleanText(r[cRoll]) : null,
        width: cWidth >= 0 ? parseNumber(r[cWidth]) : null,
        fabricReturned: cFabRet >= 0 ? parseNumber(r[cFabRet]) : null,
        fabricPrice: cFabPrice >= 0 ? parseNumber(r[cFabPrice]) : null,
        qty: qty === null ? 0 : qty,
        hasQty: qty !== null,
        defects: cDef >= 0 ? (parseNumber(r[cDef]) || 0) : null,
        defectType: cDefT >= 0 ? cleanText(r[cDefT]) : null,
        downtime: cDown >= 0 ? (parseNumber(r[cDown]) || 0) : null,
        target: cTarget >= 0 ? parseNumber(r[cTarget]) : null,
        shift: cShift >= 0 ? cleanText(r[cShift]) : null,
        supervisor: cSup >= 0 ? cleanText(r[cSup]) : null,
        notes: cNotes >= 0 ? cleanText(r[cNotes]) : null,
        price: cPrice >= 0 ? parseNumber(r[cPrice]) : null,
        cost: cCost >= 0 ? parseNumber(r[cCost]) : null,
        sales: cSales >= 0 ? parseNumber(r[cSales]) : null,
        branch: cBranch >= 0 ? cleanText(r[cBranch]) : null,
        product: cProduct >= 0 ? cleanText(r[cProduct]) : null,
        customer: cCustomer >= 0 ? cleanText(r[cCustomer]) : null,
        invoice: cInvoice >= 0 ? cleanText(r[cInvoice]) : null,
        returns: cReturns >= 0 ? (parseNumber(r[cReturns]) || 0) : null,
        unit: cUnit >= 0 ? cleanText(r[cUnit]) : null
      };
      // skip fully empty rows
      const anyVal = Object.keys(rec).some(k => rec[k] !== null && rec[k] !== 0 && rec[k] !== false && rec[k] !== "");
      if (anyVal) out.push(rec);
    });
    return out;
  }

  function cleanText(v) {
    if (v === null || v === undefined) return null;
    if (v instanceof Date) return dayKey(v);
    const s = fixDigits(String(v)).trim();
    return s ? s : null;
  }

  /* ---------- aggregation ---------- */
  function sum(arr, fn) { let s = 0; for (const x of arr) { const v = fn(x); if (typeof v === "number" && isFinite(v)) s += v; } return s; }

  function groupBy(records, keyFn, metrics) {
    const map = new Map();
    records.forEach(r => {
      const k = keyFn(r);
      if (k === null || k === undefined || k === "") return;
      let g = map.get(k);
      if (!g) { g = { key: k, qty: 0, defects: 0, downtime: 0, target: 0, sales: 0, cost: 0, meters: 0, stdCons: 0, rows: 0, dates: new Set() }; map.set(k, g); }
      g.qty += r.qty || 0;
      if (r.defects) g.defects += r.defects;
      if (r.downtime) g.downtime += r.downtime;
      if (r.target) g.target += r.target;
      if (r.sales) g.sales += r.sales;
      if (r.fabricUsed) g.meters += r.fabricUsed;
      if (r.consPerPiece && r.qty) g.stdCons += r.consPerPiece * r.qty;
      if (r.cost) g.cost += r.cost;
      g.rows++;
      if (r.date) g.dates.add(dayKey(r.date));
    });
    return Array.from(map.values()).map(g => {
      g.days = g.dates.size;
      g.defectRate = g.qty > 0 ? g.defects / g.qty : null;
      g.achievement = g.target > 0 ? g.qty / g.target : null;
      g.avgPerDay = g.days > 0 ? g.qty / g.days : null;
      g.actualPerPiece = g.meters > 0 && g.qty > 0 ? g.meters / g.qty : null;
      g.stdPerPiece = g.stdCons > 0 && g.qty > 0 ? g.stdCons / g.qty : null;
      g.wastePct = (g.meters > 0 && g.stdCons > 0) ? (g.meters - g.stdCons) / g.stdCons : null;
      return g;
    });
  }

  function dailySeries(records) {
    const map = new Map();
    records.forEach(r => {
      if (!r.date) return;
      const k = dayKey(r.date);
      let g = map.get(k);
      if (!g) { g = { key: k, date: r.date, qty: 0, defects: 0, target: 0, downtime: 0 }; map.set(k, g); }
      g.qty += r.qty || 0;
      if (r.defects) g.defects += r.defects;
      if (r.target) g.target += r.target;
      if (r.downtime) g.downtime += r.downtime;
    });
    return Array.from(map.values()).sort((a, b) => a.date - b.date);
  }

  function weekStart(d) { // week starts Saturday
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dow = x.getDay(); // 0 Sun .. 6 Sat
    const diff = (dow + 1) % 7; // Sat->0, Sun->1 ...
    x.setDate(x.getDate() - diff);
    return x;
  }

  function weeklySeries(records) {
    const map = new Map();
    records.forEach(r => {
      if (!r.date) return;
      const ws = weekStart(r.date);
      const k = dayKey(ws);
      let g = map.get(k);
      if (!g) { g = { key: k, date: ws, qty: 0, defects: 0, target: 0, downtime: 0 }; map.set(k, g); }
      g.qty += r.qty || 0;
      if (r.defects) g.defects += r.defects;
      if (r.target) g.target += r.target;
      if (r.downtime) g.downtime += r.downtime;
    });
    return Array.from(map.values()).sort((a, b) => a.date - b.date);
  }

  /* ---------- sample production sheet ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  const FABRIC_INFO = {
    "قطن": { unit: "كجم", price: 210 },
    "جيرسي": { unit: "كجم", price: 180 },
    "فليس": { unit: "كجم", price: 195 },
    "بوبلين": { unit: "متر", price: 95 },
    "دنيم": { unit: "متر", price: 145 },
    "تويل": { unit: "متر", price: 120 },
    "كريب": { unit: "متر", price: 85 }
  };

  let _lastRolls = null;

  function sampleProduction(days) {
    days = days || 30;
    const rnd = mulberry32(20261218);
    const lines = [
      { name: "خط 1 — حياكة", plan: 950, quality: 0.017, down: 0.4, waste: 0.020, width: 150 },
      { name: "خط 2 — حياكة", plan: 900, quality: 0.021, down: 0.7, waste: 0.025, width: 150 },
      { name: "خط 3 — أوفر", plan: 1050, quality: 0.015, down: 0.5, waste: 0.012, width: 110 },
      { name: "خط 4 — قص وتجهيز", plan: 780, quality: 0.078, down: 1.9, waste: 0.075, width: 150 },
      { name: "خط 5 — غسيل وتشطيب", plan: 620, quality: 0.026, down: 0.9, waste: 0.030, width: 150 }
    ];
    const styles = [
      { code: "ST-1042", name: "تيشيرت قطن رجالي", customer: "تصدير — إسبانيا", fabric: "قطن", cons: 0.30 },
      { code: "ST-2087", name: "بنطلون جينز", customer: "تصدير — ألمانيا", fabric: "دنيم", cons: 1.45 },
      { code: "ST-3310", name: "هودي سويت شيرت", customer: "تصدير — هولندا", fabric: "فليس", cons: 0.55 },
      { code: "ST-4420", name: "قميص كلاسيك", customer: "تصدير — بريطانيا", fabric: "بوبلين", cons: 1.30 },
      { code: "ST-5501", name: "جاكيت بومبر", customer: "تصدير — إسبانيا", fabric: "تويل", cons: 1.55 },
      { code: "ST-6610", name: "بلوزة حريمي", customer: "محلي — القاهرة", fabric: "كريب", cons: 1.10 },
      { code: "ST-7720", name: "تونيك صيفي", customer: "تصدير — ألمانيا", fabric: "كريب", cons: 1.05 },
      { code: "ST-8830", name: "بنطلون قماش", customer: "تصدير — فرنسا", fabric: "تويل", cons: 1.40 },
      { code: "ST-9901", name: "جيبة بليسيه", customer: "محلي — الإسكندرية", fabric: "كريب", cons: 1.20 },
      { code: "ST-1055", name: "بولو بيكيه", customer: "تصدير — البرتغال", fabric: "جيرسي", cons: 0.35 },
      { code: "ST-2266", name: "سالوبيت أطفال", customer: "تصدير — هولندا", fabric: "قطن", cons: 0.28 },
      { code: "ST-3377", name: "قميص كتان", customer: "تصدير — بريطانيا", fabric: "بوبلين", cons: 1.25 }
    ];
    const colors = ["أسود", "أبيض", "كحلي", "بيج", "رمادي", "زيتي", "أحمر", "أزرق فاتح"];
    const sizes = ["S", "M", "L", "XL", "XXL"];
    const sizeMix = [0.12, 0.26, 0.30, 0.22, 0.10];
    const defectTypes = ["خياطة", "قص غير مستقيم", "اختلاف لون", "مقاس", "بقع", "ثقب في القماش"];

    const rolls = [];
    let seq = 1;
    Object.keys(FABRIC_INFO).forEach(f => {
      const info = FABRIC_INFO[f];
      const knit = info.unit === "كجم";
      [150, 110].forEach(w => {
        for (let i = 0; i < 10; i++) {
          const len = knit ? 22 + Math.round(rnd() * 18) : 90 + Math.round(rnd() * 110);
          rolls.push({ id: "R-" + String(seq++).padStart(4, "0"), fabric: f, width: w, length: len, remaining: len, unit: info.unit, price: info.price });
        }
      });
    });
    const rollByLine = new Map();
    function pickRoll(lineIdx, fabric) {
      const wantW = lines[lineIdx].width;
      let pool = rolls.filter(r => r.fabric === fabric && r.width === wantW && r.remaining > 0);
      if (!pool.length) pool = rolls.filter(r => r.fabric === fabric && r.remaining > 0);
      return pool[0] || null;
    }

    const header = ["التاريخ", "الوردية", "الخط", "رقم الأوردر", "الموديل", "اللون", "المقاس", "نوع القماش",
      "رقم الرول", "عرض القماش (سم)", "الكمية المنتجة", "الكمية المرفوضة", "نوع العيب",
      "القماش المصروف", "المرتجع للمخزن", "استهلاك القطعة", "سعر المتر/الكيلو", "ساعات التوقف",
      "المستهدف", "العميل / الوجهة"];
    const out = [header];

    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
    let di = 0;
    for (let i = 0; i < days; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      if (d.getDay() === 5) continue;
      di++;
      lines.forEach((ln, li) => {
        const st = styles[(di * 2 + li * 5) % styles.length];
        const color = colors[(di + li * 3) % colors.length];
        const order = "ORD-26-" + String(1100 + ((di + li) % 60));
        const shift = di % 2 === 0 ? "صباحي" : "مسائي";
        const info = FABRIC_INFO[st.fabric];
        let eff = 0.92 + rnd() * 0.14;
        if (li === 1 && i > days - 21) eff *= 0.82;
        if (d.getDay() === 6) eff *= 0.85;
        sizes.forEach((sz, si) => {
          const planned = Math.round(ln.plan * sizeMix[si] * (0.9 + rnd() * 0.2) / 5) * 5;
          const qty = Math.max(0, Math.round(planned * eff / 5) * 5);
          let rate = ln.quality * (0.7 + rnd() * 0.7);
          if (st.code === "ST-3310" && i > days - 14) rate *= 2.4;
          let defects = Math.round(qty * rate);
          if (rnd() < 0.16) defects = 0;
          if (defects > qty) defects = qty;

          const key = li + "|" + st.fabric;
          let roll = rollByLine.get(key) || pickRoll(li, st.fabric);
          if (!roll) roll = rolls.find(r => r.fabric === st.fabric) || rolls[0];
          let widthFactor = 150 / roll.width;
          let need = qty * st.cons * widthFactor * (1 + ln.waste);
          let returned = 0;
          if (need > roll.remaining) {
            returned = Math.round(roll.remaining * 10) / 10;
            roll.remaining = 0;
            const next = pickRoll(li, st.fabric);
            if (next) { roll = next; widthFactor = 150 / roll.width; need = qty * st.cons * widthFactor * (1 + ln.waste); }
          }
          const wasteRate = ln.waste * (0.6 + rnd() * 0.9);
          const issued = Math.round(qty * st.cons * widthFactor * (1 + wasteRate) * 10) / 10;
          roll.remaining = Math.max(0, Math.round((roll.remaining - issued) * 10) / 10);
          rollByLine.set(key, roll);

          const dt = si === 0 ? Math.round(ln.down * (0.3 + rnd() * 1.8) * 2) / 2 : 0;
          out.push([
            d, shift, ln.name, order, st.code, color, sz, st.fabric,
            roll.id, roll.width, qty, defects,
            defects > 0 ? (st.code === "ST-3310" && i > days - 14 ? "اختلاف لون" : defectTypes[Math.floor(rnd() * defectTypes.length)]) : "",
            issued, returned, st.cons, info.price, dt, planned, st.customer
          ]);
        });
      });
    }
    _lastRolls = rolls.map(r => [r.id, r.fabric, r.unit, r.width, r.length, Math.round((r.length - r.remaining) * 10) / 10, r.remaining, r.price]);
    return out;
  }

  function sampleRolls() {
    return [["رقم الرول", "نوع القماش", "الوحدة", "العرض (سم)", "طول الرول", "المستخدم من الرول", "المتبقي في الرول", "سعر الوحدة (ج.م)"]].concat(_lastRolls || []);
  }

  /* ورقة مخزون الأقمشة: النوع، الوحدة، المستلم، المطلوب للأوردرات المفتوحة */
  function sampleFabricStock() {
    return [
      ["نوع القماش", "الوحدة", "الكمية المستلمة", "المطلوب للأوردرات المفتوحة"],
      ["جيرسي", "كجم", 9000, 4800],
      ["فليس", "كجم", 15000, 2200],
      ["قطن", "كجم", 18000, 3000],
      ["كريب", "متر", 72000, 12000],
      ["تويل", "متر", 95000, 8000],
      ["بوبلين", "متر", 40000, 5500],
      ["دنيم", "متر", 26000, 6000]
    ];
  }

  function sampleSales(days) {
    days = days || 60;
    const rnd = mulberry32(777);
    const branches = ["فرع سموحة", "فرع العجمي", "فرع سيدي جابر", "فرع المندرة"];
    const products = ["تيشيرت قطن", "بنطلون جينز", "قميص كلاسيك", "هودي", "جاكيت"];
    const rows = [];
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
    for (let i = 0; i < days; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      branches.forEach((b, bi) => {
        const n = 2 + Math.floor(rnd() * 4);
        for (let k = 0; k < n; k++) {
          const p = products[Math.floor(rnd() * products.length)];
          const qty = 1 + Math.floor(rnd() * 6);
          const price = p.includes("جينز") ? 650 : p.includes("جاكيت") ? 900 : p.includes("هودي") ? 550 : p.includes("قميص") ? 450 : 250;
          const unitPrice = price * (0.9 + rnd() * 0.2);
          rows.push({
            date: d, branch: b, product: p, qty,
            price: Math.round(unitPrice), sales: Math.round(unitPrice * qty),
            cost: Math.round(unitPrice * qty * 0.62), customer: "عميل " + (1 + Math.floor(rnd() * 40)),
            invoice: "INV-" + (1000 + i * 10 + k)
          });
        }
      });
    }
    return rows;
  }

  global.DA = {
    normalize, parseNumber, parseDate, dayKey, fixDigits,
    FIELDS, FIELD_BY_KEY, profileColumn, detectMapping, detectType, buildRecords,
    groupBy, dailySeries, weeklySeries, weekStart, sum,
    sampleProduction, sampleSales, sampleFabricStock, sampleRolls, FABRIC_INFO
  };
})(window);
