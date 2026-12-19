/* ============================================================
   محلل البيانات — app / UI wiring
   ============================================================ */
(function () {
  "use strict";
  const DA = window.DA, CH = window.CH, KP = window.KP;

  const S = {
    fileName: "", sheetNames: [], sheetIndex: 0, aoa: [],
    headers: [], rows: [], mapping: {}, profiles: {}, confidence: {}, missing: [],
    records: [], type: "production", manualType: null,
    filters: { period: "all", from: "", to: "", line: "all", style: "all", color: "all", shift: "all" },
    k: null, rep: null, view: "overview", ready: false
  };

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));

  /* ---------------- boot ---------------- */
  document.addEventListener("DOMContentLoaded", init);

  function init() {
    $("#btnPick").addEventListener("click", () => $("#fileInput").click());
    $("#dropzone").addEventListener("click", () => $("#fileInput").click());
    $("#dropzone").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#fileInput").click(); } });
    $("#fileInput").addEventListener("change", e => { const f = e.target.files && e.target.files[0]; if (f) handleFile(f); });
    $("#btnSampleProd").addEventListener("click", () => loadSample("production"));
    $("#btnSampleSales").addEventListener("click", () => loadSample("sales"));
    $("#btnNewFile").addEventListener("click", () => {
      const inp = $("#fileInput");
      if (inp) inp.click();
    });
    $("#btnPrintTop").addEventListener("click", () => { if (!S.ready) return toast("ارفع ملف الأول"); showView("report"); setTimeout(() => window.print(), 220); });
    $("#btnPrint").addEventListener("click", () => window.print());
    $("#btnCopyReport").addEventListener("click", copyReport);
    $("#btnRemap").addEventListener("click", () => { applyMappingFromUI(); rebuild(); });
    $("#btnAutoMap").addEventListener("click", () => { autoMap(); rebuild(); });
    $("#btnResetFilters").addEventListener("click", resetFilters);

    $$(".tab").forEach(b => b.addEventListener("click", () => showView(b.dataset.view)));
    const form = $("#askForm");
    if (form) form.addEventListener("submit", e => {
      e.preventDefault();
      const input = $("#askInput");
      const q = input.value.trim();
      if (!q) return;
      input.value = "";
      askAssistant(q);
    });

    // drag & drop
    const dz = $("#dropzone");
    ["dragenter", "dragover"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add("over"); }));
    ["dragleave", "drop"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove("over"); }));
    dz.addEventListener("drop", e => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFile(f);
    });

    // filters
    $("#fPeriod").addEventListener("change", onPeriodChange);
    $("#fFrom").addEventListener("change", () => { S.filters.from = $("#fFrom").value; renderAll(); });
    $("#fTo").addEventListener("change", () => { S.filters.to = $("#fTo").value; renderAll(); });
    $("#fLine").addEventListener("change", e => { S.filters.line = e.target.value; renderAll(); });
    $("#fStyle").addEventListener("change", e => { S.filters.style = e.target.value; renderAll(); });
    $("#fColor").addEventListener("change", e => { S.filters.color = e.target.value; renderAll(); });
    $("#fShift").addEventListener("change", e => { S.filters.shift = e.target.value; renderAll(); });

    window.addEventListener("resize", debounce(() => { if (S.ready) renderCharts(); }, 200));

    // deep link demo
    const params = new URLSearchParams(location.search);
    const demo = params.get("demo");
    if (demo === "sales") loadSample("sales");
    else if (demo === "prod" || demo === "production") loadSample("production");

    try { const last = localStorage.getItem("da_last_file"); if (last) $("#startFoot").textContent = "آخر ملف: " + last; } catch (e) { }
  }

  function debounce(fn, ms) { let t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }

  function showView(v) {
    S.view = v;
    $$(".view").forEach(el => el.classList.remove("active"));
    const map = { start: "#view-start", overview: "#view-overview", analysis: "#view-analysis", fabrics: "#view-fabrics", assistant: "#view-assistant", report: "#view-report", data: "#view-data" };
    const node = $(map[v] || "#view-start");
    if (node) node.classList.add("active");
    $("#tabbar").hidden = !S.ready || v === "start";
    $$(".tab").forEach(b => b.classList.toggle("active", b.dataset.view === v));
    $("#btnPrintTop").hidden = v === "start";
    if (S.ready && v !== "start") {
      if (v === "overview" || v === "analysis") renderCharts();
      if (v === "assistant") openAssistant();
      if (v === "fabrics") renderFabrics();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------------- file loading ---------------- */
  function handleFile(file) {
    if (!file) return;
    showLoading(true, "بيقرأ الملف…");
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const bytes = new Uint8Array(e.target.result);
        const isText = /\.(csv|txt|tsv)$/i.test(file.name) || (bytes[0] !== 0x50 && bytes[0] !== 0xD0);
        let wb;
        if (isText) {
          // CSV: decode as UTF-8, fall back to Arabic Windows codepage when the bytes are not valid UTF-8
          let text = new TextDecoder("utf-8").decode(bytes);
          if (text.indexOf("\uFFFD") !== -1) {
            try { text = new TextDecoder("windows-1256").decode(bytes); } catch (err) { }
          }
          wb = XLSX.read(text, { type: "string", raw: true, cellDates: false });
        } else {
          const isOldXls = /\.xls$/i.test(file.name);
          wb = XLSX.read(bytes, isOldXls ? { type: "array", cellDates: true, codepage: 1256 } : { type: "array", cellDates: true });
        }
        S.fileName = file.name;
        S.isDemo = /sample|تجريب|عينة|الإنتاج-والقماش|شيت-الإنتاج/i.test(file.name || "");
        S.sheetNames = wb.SheetNames.slice();
        // choose the richest sheet
        let best = 0, bestScore = -1;
        wb.SheetNames.forEach((n, i) => {
          const ws = wb.Sheets[n];
          const ref = ws["!ref"] || "A1";
          const range = XLSX.utils.decode_range(ref);
          const score = (range.e.r - range.s.r + 1) * (range.e.c - range.s.c + 1);
          if (score > bestScore) { bestScore = score; best = i; }
        });
        S.sheetIndex = best;
        loadSheet(wb, best);
        try { localStorage.setItem("da_last_file", file.name); } catch (err) { }
        $("#startFoot").textContent = "آخر ملف: " + file.name;
      } catch (err) {
        console.error(err);
        toast("مش قادر أقرأ الملف. جرّب تحفظه من Excel بصيغة .xlsx أو .csv");
      } finally { showLoading(false); }
    };
    reader.onerror = () => { showLoading(false); toast("حصلت مشكلة في قراءة الملف"); };
    reader.readAsArrayBuffer(file);
    S._wb = null;
  }

  function parseStockSheet(wb) {
    for (let si = 0; si < wb.SheetNames.length; si++) {
      const ws = wb.Sheets[wb.SheetNames[si]];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
      if (!aoa.length || aoa.length < 2) continue;
      const hIdx = findHeaderRow(aoa);
      const headers = (aoa[hIdx] || []).map(h => h === null || h === undefined ? "" : String(h).trim());
      const nrm = headers.map(h => DA.normalize(h));
      const iFab = nrm.findIndex(h => /قماش|خام|fabric/.test(h));
      const iRec = nrm.findIndex(h => /مستلم|وارد|استلمت|متاح|رصيد|received|stock in|on hand/.test(h));
      const iReq = nrm.findIndex(h => /مطلوب|محتاج|اوردرات|اوردر|required|open order|needed/.test(h));
      const iUnit = nrm.findIndex(h => /^الوحده$|وحده|unit|uom/.test(h));
      if (iFab >= 0 && iRec >= 0 && iFab !== iRec) {
        const rows = aoa.slice(hIdx + 1).filter(r => r && r[iFab] !== null && String(r[iFab]).trim() !== "");
        if (!rows.length) continue;
        const stock = rows.map(r => ({
          fabric: String(r[iFab]).trim(),
          unit: iUnit >= 0 && r[iUnit] ? String(r[iUnit]).trim() : null,
          received: DA.parseNumber(r[iRec]),
          required: iReq >= 0 ? DA.parseNumber(r[iReq]) : null
        })).filter(x => x.fabric);
        if (stock.length) { S.stockSheetName = wb.SheetNames[si]; return stock; }
      }
    }
    return null;
  }

  function loadSheet(wb, idx) {
    S._wb = wb;
    S.sheetIndex = idx;
    S.stock = parseStockSheet(wb);
    const ws = wb.Sheets[wb.SheetNames[idx]];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
    S.aoa = aoa;
    buildFromAOA();
  }

  function loadSample(kind) {
    showLoading(true, "بيجهّز بيانات تجريبية…");
    setTimeout(() => {
      try {
        let aoa;
        if (kind === "production") {
          const wb = XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(DA.sampleProduction(60)), "الإنتاج");
          XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(DA.sampleFabricStock()), "المخزون");
          S.fileName = "شيت إنتاج — مصنع ملابس جاهزة (بيانات تجريبية)";
          S._wb = wb;
          S.sheetNames = wb.SheetNames.slice();
          S.sheetIndex = 0;
          S.stock = parseStockSheet(wb);
          aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null, blankrows: false });
        } else {
          S.stock = null;
          S.stockSheetName = null;
          const recs = DA.sampleSales(60);
          aoa = [["التاريخ", "الفرع", "المنتج", "الكمية", "سعر الوحدة", "المبيعات", "التكلفة", "العميل", "رقم الفاتورة"]];
          recs.forEach(r => aoa.push([r.date, r.branch, r.product, r.qty, r.price, r.sales, r.cost, r.customer, r.invoice]));
          S.fileName = "شيت مبيعات تجريبي — شهرين";
        }
        S.aoa = aoa;
        S.isDemo = true;
        if (kind !== "production") { S.sheetNames = ["Sheet1"]; S.sheetIndex = 0; S._wb = null; }
        buildFromAOA();
      } finally { showLoading(false); }
    }, 60);
  }

  /* ---------------- build from AOA ---------------- */
  function findHeaderRow(aoa) {
    const limit = Math.min(aoa.length, 20);
    let best = 0, bestScore = -1;
    for (let i = 0; i < limit; i++) {
      const row = aoa[i] || [];
      const filled = row.filter(c => c !== null && c !== undefined && String(c).trim() !== "");
      if (filled.length < 2) continue;
      const strings = filled.filter(c => typeof c === "string" && String(c).trim() && isNaN(Number(c))).length;
      const score = strings * 2 + filled.length - i * 0.4;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    return best;
  }

  function buildFromAOA() {
    const aoa = S.aoa;
    if (!aoa || aoa.length < 2) { toast("الملف فاضي أو فيه سطر واحد بس"); return; }

    let hIdx = findHeaderRow(aoa);
    // if the "header" row is mostly numbers/dates, the sheet has no header row at all
    const probe = (aoa[hIdx] || []).filter(c => c !== null && c !== undefined && String(c).trim() !== "");
    const numericish = probe.filter(c => c instanceof Date || typeof c === "number" ||
      (typeof c === "string" && (DA.parseDate(c) || /^[\d.,\s-]+$/.test(DA.fixDigits(c))))).length;
    const noHeader = probe.length > 0 && numericish / probe.length > 0.6;
    const rawHeaders = (noHeader ? (aoa[hIdx] || []).map((_, i) => "عمود " + (i + 1)) : (aoa[hIdx] || []).map((h, i) => {
      const s = h === null || h === undefined ? "" : String(h).trim();
      return s || ("عمود " + (i + 1));
    }));
    // trim trailing empty headers
    while (rawHeaders.length && /^عمود \d+$/.test(rawHeaders[rawHeaders.length - 1])) {
      const idx = rawHeaders.length - 1;
      const hasData = aoa.slice(hIdx + 1).some(r => r && r[idx] !== null && r[idx] !== undefined && String(r[idx]).trim() !== "");
      if (hasData) break;
      rawHeaders.pop();
    }
    const rows = aoa.slice(noHeader ? hIdx : hIdx + 1).filter(r => r && r.some(c => c !== null && c !== undefined && String(c).trim() !== ""));

    S.headers = rawHeaders;
    S.noHeader = noHeader;
    S.rows = rows;
    autoMap();
    rebuild();
    showView("overview");
  }

  function autoMap() {
    const det = DA.detectMapping(S.headers, S.rows, { noHeader: !!S.noHeader });
    S.mapping = det.mapping;
    S.profiles = det.profiles;
    S.confidence = det.confidence;
    S.missing = det.missing;
  }

  function applyMappingFromUI() {
    const m = {};
    $$("#mapGrid select").forEach(sel => {
      const k = sel.dataset.field;
      if (sel.value !== "") m[k] = parseInt(sel.value, 10);
    });
    S.mapping = m;
  }

  function rebuild() {
    S.records = DA.buildRecords(S.mapping, S.rows);
    const dt = DA.detectType(S.mapping);
    S.type = S.manualType || (dt.type === "unknown" ? "production" : dt.type);
    S.typeScores = dt;
    S.ready = S.records.length > 0;
    if (!S.ready) { toast("مفيش صفوف بيانات اتقرأت"); return; }
    resetFilters(false);
    const span = fullRange(S.records);
    if (span) {
      const days = Math.round((span.to - span.from) / 86400000) + 1;
      if (days >= 45) { S.filters.period = "30"; $("#fPeriod").value = "30"; }
    }
    populateFilters();
    renderAll();
    renderMapping();
    renderDataTable();
  }

  /* ---------------- filters ---------------- */
  function resetFilters(rerender) {
    S.filters = { period: "all", from: "", to: "", line: "all", style: "all", color: "all", shift: "all" };
    $("#fPeriod").value = "all";
    $("#fFromWrap").hidden = true; $("#fToWrap").hidden = true;
    if (rerender !== false) renderAll();
  }

  function onPeriodChange() {
    const v = $("#fPeriod").value;
    S.filters.period = v;
    const custom = v === "custom";
    $("#fFromWrap").hidden = !custom; $("#fToWrap").hidden = !custom;
    if (custom && !S.filters.to && S.k && S.k.lastDate) {
      const last = S.k.lastDate;
      $("#fTo").value = isoDate(last);
    }
    renderAll();
  }

  function isoDate(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

  function populateFilters() {
    const all = S.records;
    fillSelect("#fLine", "كل الخطوط", all.map(r => r.line));
    fillSelect("#fStyle", "كل الموديلات", all.map(r => r.style));
    fillSelect("#fColor", "كل الألوان", all.map(r => r.color));
    fillSelect("#fShift", "كل الورديات", all.map(r => r.shift));
    $("#fShiftWrap").hidden = !all.some(r => r.shift);
    $("#lblLine").textContent = S.type === "sales" ? "الفرع" : "الخط";
    $("#lblStyle").textContent = S.type === "sales" ? "المنتج" : "الموديل";
    $("#brandSub").textContent = S.type === "sales" ? "تحليل مبيعات" : "تحليل إنتاج المصانع";
    $("#trendTitle").textContent = S.type === "sales" ? "المبيعات اليومية" : "الإنتاج اليومي";
    $("#linesTitle").textContent = S.type === "sales" ? "المبيعات لكل فرع" : "الإنتاج لكل خط";
  }

  function fillSelect(sel, allLabel, values) {
    const node = $(sel);
    const uniq = [];
    const seen = new Set();
    values.forEach(v => { if (v && !seen.has(v)) { seen.add(v); uniq.push(v); } });
    uniq.sort((a, b) => a.localeCompare(b, "ar"));
    node.innerHTML = `<option value="all">${allLabel}</option>` + uniq.map(v => `<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`).join("");
  }

  function dimsOnly() {
    const f = S.filters;
    let recs = S.records;
    if (f.line !== "all") recs = recs.filter(r => (S.type === "sales" ? r.branch : r.line) === f.line);
    if (f.style !== "all") recs = recs.filter(r => (S.type === "sales" ? r.product : r.style) === f.style);
    if (f.color !== "all") recs = recs.filter(r => r.color === f.color);
    if (f.shift !== "all") recs = recs.filter(r => r.shift === f.shift);
    return recs;
  }

  function fullRange(recs) {
    const dated = recs.filter(r => r.date);
    if (!dated.length) return null;
    let min = dated[0].date, max = dated[0].date;
    dated.forEach(r => { if (r.date < min) min = r.date; if (r.date > max) max = r.date; });
    return { from: min, to: max };
  }

  function currentRange() {
    const all = fullRange(S.records);
    if (!all) return null;
    const f = S.filters;
    if (f.period === "custom") {
      const from = f.from ? new Date(f.from + "T00:00:00") : all.from;
      const to = f.to ? new Date(f.to + "T23:59:59") : all.to;
      return { from, to };
    }
    if (f.period !== "all") {
      const days = parseInt(f.period, 10);
      const to = all.to;
      const from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - (days - 1));
      return { from, to };
    }
    return all;
  }

  function previousRange(range) {
    if (!range) return null;
    const dayMs = 86400000;
    const start = new Date(range.from.getFullYear(), range.from.getMonth(), range.from.getDate());
    const end = new Date(range.to.getFullYear(), range.to.getMonth(), range.to.getDate());
    const len = Math.round((end - start) / dayMs) + 1;
    const to = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1);
    const from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - (len - 1));
    return { from, to, days: len };
  }

  function inRange(recs, range) {
    if (!range) return recs;
    return recs.filter(r => r.date && r.date >= range.from && r.date <= range.to);
  }

  function filtered() {
    const range = currentRange();
    return inRange(dimsOnly(), range);
  }

  function filterNote() {
    const f = S.filters;
    const bits = [];
    if (f.period !== "all") bits.push(f.period === "custom" ? `من ${f.from || "البداية"} إلى ${f.to || "النهاية"}` : `آخر ${f.period} يوم`);
    if (f.line !== "all") bits.push("الخط: " + f.line);
    if (f.style !== "all") bits.push("الموديل: " + f.style);
    if (f.color !== "all") bits.push("اللون: " + f.color);
    if (f.shift !== "all") bits.push("الوردية: " + f.shift);
    return bits.join(" · ");
  }

  /* ---------------- render ---------------- */
  function renderAll() {
    if (!S.ready) return;
    const dims = dimsOnly();
    const range = currentRange();
    const prevRange = previousRange(range);
    S.range = range; S.prevRange = prevRange;
    S.k = KP.compute(range ? inRange(dims, range) : dims, S.type);
    S.prevK = prevRange ? KP.compute(inRange(dims, prevRange), S.type) : null;
    if (S.prevK && !S.prevK.rows) S.prevK = null;
    S.k.prevQty = S.prevK ? S.prevK.qty : null;
    S.inv = KP.fabricInventory(S.records, S.stock);
    S.waste = KP.waste(S.records, S.stock);
    S.att = KP.attention(S.k, S.inv, S.waste);
    S.rep = KP.report(S.k, {
      fileName: S.fileName,
      filterNote: filterNote(),
      prev: S.prevK,
      targetCol: targetColumnName(),
      attention: S.att,
      inventory: S.inv,
      waste: S.waste,
      isDemo: !!S.isDemo
    });
    const sig = filterSig();
    if (S._sig !== undefined && S._sig !== sig && chat.messages.length) {
      resetChat("الفلاتر اتغيرت، فالأرقام اللي فوق بقت على الفلتر الجديد. اسأل تاني وأنا هحسب على نفس الفلتر.");
    }
    S._sig = sig;
    renderBanner();
    renderAttention();
    renderRecs();
    renderKPIs();
    renderCompareNote();
    renderCharts();
    renderTables();
    renderReport();
    renderWaste();
    renderFabrics();
  }

  function renderRecs() {
    const box = $("#recs");
    if (!box) return;
    const list = KP.recommendations(S.k, S.waste) || [];
    const isSales = S.type === "sales";
    const unit = isSales ? "ج.م" : "قطعة";
    let html = `<div class="att-head"><h2>اقتراحات مرتبة بالمكسب</h2><span class="hint">لو نفّذت الاقتراح، المكسب المتوقع في نفس المدة</span></div>`;
    if (!list.length) {
      html += `<div class="rec-none">مفيش اقتراح مكسبه يستحق الذكر في الفترة دي — الأرقام قريبة من معدلاتها.</div>`;
    } else {
      html += `<ol class="rec-list">` + list.map((r, i) => `
        <li class="rec-card">
          <div class="rec-top">
            <span class="rec-title">${i + 1}. ${r.title}</span>
            <span class="rec-gain">${r.tag === "هدف" ? "فجوة " : "+"}${KP.fmt(r.gain)} ${r.unit || unit}</span>
          </div>
          <div class="rec-meta"><span>المسؤول: <b>${escapeHtml(r.owner)}</b></span><span>يبدأ بـ: <b>${escapeHtml(r.check)}</b></span></div>
          <div class="rec-calc">الحساب: ${r.calc}</div>
        </li>`).join("") + `</ol>`;
    }
    box.innerHTML = html;
  }

  /* ---------------- assistant ---------------- */
  const chat = { messages: [] };

  function filterSig() {
    const f = S.filters;
    return [f.period, f.from, f.to, f.line, f.style, f.color, f.shift].join("|");
  }

  function openAssistant() {
    if (!chat.messages.length) {
      chat.messages.push({
        role: "bot",
        a: {
          html: "أنا بقرأ الشيت اللي مرفوع دلوقتي وبجاوب من أرقامه — مفيش تخمين. اسألني، أو اختار سؤال من اللي تحت.",
          calc: "",
          chips: AS.starters({ k: S.k, type: S.type })
        }
      });
      renderChat();
    }
  }

  function resetChat(note) {
    chat.messages = [];
    if (note) {
      chat.messages.push({ role: "bot", a: { html: note, calc: "", chips: AS.starters({ k: S.k, type: S.type }) } });
    }
    S.lastSubject = null;
    renderChat();
  }

  function askAssistant(q) {
    if (!S.ready) return;
    chat.messages.push({ role: "user", text: q });
    const ctx = {
      k: S.k, prevK: S.prevK, records: filtered(), type: S.type,
      headers: S.headers, mapping: S.mapping, targetCol: targetColumnName(),
      lastSubject: S.lastSubject, prevRange: S.prevRange,
      inventory: S.inv, stock: S.stock, waste: S.waste, isDemo: !!S.isDemo
    };
    let a;
    try { a = AS.ask(q, ctx); }
    catch (err) { console.error(err); a = { html: "حصلت مشكلة في حساب الإجابة دي. جرّب سؤال تاني.", calc: "", chips: AS.starters({ k: S.k, type: S.type }) }; }
    S.lastSubject = a.subject || null;
    chat.messages.push({ role: "bot", a });
    renderChat();
  }

  function renderChat() {
    const box = $("#chat");
    if (!box) return;
    box.innerHTML = chat.messages.map(m => {
      if (m.role === "user") return `<div class="msg user">${escapeHtml(m.text)}</div>`;
      const a = m.a;
      return `<div class="msg bot">${a.html}
        ${a.calc ? `<div class="calc">الحساب: ${a.calc}</div>` : ""}
        ${a.chart ? `<div class="mchart chart" data-chart="1"></div>` : ""}
        ${a.next ? `<div class="next">▸ ${a.next}</div>` : ""}
      </div>`;
    }).join("");
    const slots = box.querySelectorAll("[data-chart]");
    let i = 0;
    chat.messages.forEach(m => {
      if (m.role === "bot" && m.a.chart) {
        const el = slots[i++];
        if (el) { try { m.a.chart(el); } catch (e) { console.error(e); } }
      }
    });
    const last = chat.messages.slice().reverse().find(m => m.role === "bot");
    const chips = (last && last.a && last.a.chips) ? last.a.chips : AS.starters({ k: S.k, type: S.type });
    $("#chatChips").innerHTML = chips.map(c => `<button class="chip" type="button">${escapeHtml(c)}</button>`).join("");
    $("#chatChips").querySelectorAll(".chip").forEach(b => b.addEventListener("click", () => askAssistant(b.textContent)));
  }

  function unitShort(u) {
    if (u === "متر") return "م";
    if (u === "كجم") return "كجم";
    return u || "وحدة";
  }

  function physList(unitList) {
    return (unitList || []).map(u => `${KP.fmt(u.waste)} ${unitShort(u.unit)} · ${KP.pct(u.pct)}`).join(" + ");
  }

  function renderWaste() {
    const box = $("#waste");
    if (!box) return;
    const w = S.waste;
    if (!w) { box.innerHTML = ""; return; }
    if (!w.available) {
      box.innerHTML = `<div class="banner warn"><div><b>مش قادر أحسب هدر القماش.</b> الأعمدة الناقصة: <b>${w.missing.join("، ")}</b>. من غيرهم أي رقم هدر هيبقى تخمين.</div></div>`;
      return;
    }
    const t = w.totals;
    const units = t.unitList || [];
    const worstNaive = w.byLine.slice().filter(l => l.naiveValuePct !== null && l.naiveValuePct !== undefined)
      .sort((a, b) => Math.abs(b.naiveValuePct - b.valuePct) - Math.abs(a.naiveValuePct - a.valuePct))[0];
    const demo = !!S.isDemo;

    let html = `<div class="waste-card">
      <div class="att-head"><h2>هدر القماش</h2><span class="hint">(المصروف − المنتج × القياسي المعدّل للعرض − المرتجع) ÷ المصروف</span></div>`;
    if (demo) {
      html += `<div class="banner info" style="margin:0 0 12px"><div><b>أرقام تجريبية.</b> ده شيت العينة اللي بنيناه للشرح — مش قراءة من مصنعك. ارفع شيتك عشان الأرقام تبقى أرقامك.</div></div>`;
    }
    html += `<div class="fab-sum">
        <div><span>قيمة الهدر</span><b>${KP.egp(t.money)}</b></div>
        <div><span>نسبة الهدر من قيمة القماش</span><b>${KP.pct(t.valuePct)}</b></div>
        <div><span>قيمة القماش المصروف</span><b>${KP.egp(t.issuedValue)}</b></div>
      </div>
      <div class="fab-sum">
        ${units.map(u => `<div><span>هدر (${u.unit}) — فيزيائي</span><b>${KP.fmt(u.waste)} ${u.unit}</b><span style="font-size:11px">من ${KP.fmt(u.issued)} ${u.unit} مصروفة · ${KP.pct(u.pct)}</span></div>`).join("")}
      </div>`;

    if (w.widthMixed && worstNaive) {
      html += `<div class="banner info" style="margin:0 0 12px"><div>${demo ? "<b>مثال من الشيت التجريبي:</b> " : "<b>تصحيح عرض القماش شغّال:</b> "}${escapeHtml(worstNaive.key)} لو حسبناه على أساس عرض 150 سم بس كان الهدر هيكلّف <b>${KP.egp(worstNaive.naiveMoney)}</b>؛ بعد تصحيح العرض الفعلي للرولات بقى <b>${KP.egp(worstNaive.money)}</b>. من غير عمود العرض كنا هنحاسب الخط على غلطة المخزن.</div></div>`;
    }

    html += `<div class="tablewrap"><table><thead><tr><th>الخط</th><th>قيمة المصروف</th>${units.map(u => `<th>هدر (${u.unit})</th>`).join("")}<th>الفلوس</th><th>% من قيمة القماش</th><th>لو حسبت بعرض 150 بس</th></tr></thead><tbody>`;
    w.byLine.forEach(l => {
      const tone = l.valuePct > 0.05 ? "bad" : l.valuePct > 0.025 ? "warn" : "ok";
      const perUnit = (l.unitList || []).map(u => `<td class="num">${KP.fmt(u.waste)} ${unitShort(u.unit)} <span style="color:var(--muted)">(${KP.pct(u.pct)})</span></td>`).join("");
      html += `<tr><td>${escapeHtml(l.key)}</td><td class="num">${KP.egp(l.issuedValue)}</td>${perUnit}<td class="num">${KP.egp(l.money)}</td><td><span class="pill ${tone}">${KP.pct(l.valuePct)}</span></td><td class="num" style="color:var(--muted)">${KP.egp(l.naiveMoney)}</td></tr>`;
    });
    html += `</tbody></table></div>`;

    html += `<div class="tablewrap" style="margin-top:12px"><table><thead><tr><th>القماش</th><th>الوحدة</th><th>المصروف</th><th>القياسي المعدّل</th><th>المرتجع</th><th>الهدر</th><th>النسبة</th><th>الفلوس</th></tr></thead><tbody>`;
    w.byFabric.forEach(f => {
      const tone = f.valuePct > 0.05 ? "bad" : f.valuePct > 0.025 ? "warn" : "ok";
      const u = (f.unitList || [])[0] || { unit: "—" };
      html += `<tr><td>${escapeHtml(f.key)}</td><td>${u.unit}</td><td class="num">${KP.fmt(f.issued)}</td><td class="num">${KP.fmt(f.stdUnits)}</td><td class="num">${KP.fmt(f.returned)}</td><td class="num">${KP.fmt(f.wasteUnits)}</td><td><span class="pill ${tone}">${KP.pct(f.wastePct)}</span></td><td class="num">${KP.egp(f.money)}</td></tr>`;
    });
    html += `</tbody></table></div>`;

    html += `<div class="tablewrap" style="margin-top:12px"><table><thead><tr><th>الموديل</th><th>المصروف</th><th>المنتج</th><th>استهلاك القطعة</th><th>القياسي</th><th>الهدر (لكل وحدة)</th><th>الفلوس</th></tr></thead><tbody>`;
    w.byStyle.slice(0, 6).forEach(st => {
      html += `<tr><td>${escapeHtml(st.key)}</td><td class="num">${KP.fmt(st.issued)}</td><td class="num">${KP.fmt(st.produced)}</td><td class="num">${st.perPiece !== null ? st.perPiece.toFixed(2) : "—"}</td><td class="num">${st.stdPerPiece !== null ? st.stdPerPiece.toFixed(2) : "—"}</td><td>${physList(st.unitList)}</td><td class="num">${KP.egp(st.money)}</td></tr>`;
    });
    html += `</tbody></table></div>`;
    html += `</div>`;
    box.innerHTML = html;
  }

  function renderFabrics() {
    const box = $("#fabrics");
    if (!box) return;
    const inv = S.inv || [];
    if (!inv.length) {
      box.innerHTML = `<div class="rec-none">مفيش عمود «نوع القماش» في الشيت، فمفيش بيانات أقمشة.</div>`;
      return;
    }
    const withStock = inv.filter(f => f.received !== null);
    const shorts = inv.filter(f => f.short);
    let html = `<div class="fab-note">المستخدم محسوب على <b>كل الشيت</b> مش على الفلتر — المخزون سؤال حال، مش سؤال فترة.${S.stockSheetName ? ` المخزون اتقرأ من ورقة «${escapeHtml(S.stockSheetName)}».` : ""}</div>`;

    if (!withStock.length) {
      html += `<div class="banner warn" style="margin-bottom:12px"><div><b>مفيش ورقة مخزون.</b> عندي المستخدم من الشيت بس. عشان أعرف الفاضل والناقص، ضيف ورقة فيها أعمدة: نوع القماش، الوحدة، الكمية المستلمة، المطلوب للأوردرات المفتوحة.</div></div>`;
    } else {
      html += `<div class="fab-sum">
        <div><span>أقمشة ناقصة</span><b>${shorts.length}</b></div>
        <div><span>أقمشة مكفية</span><b>${withStock.length - shorts.length}</b></div>
        <div><span>أكثر قماش شغلًا</span><b>${escapeHtml(inv[0].name)}</b></div>
      </div>`;
    }

    html += `<div class="fab-list">` + inv.map(f => {
      const state = f.short
        ? `<span class="fab-state bad">ناقص ${KP.fmt(Math.abs(f.gap))} ${f.unit || ""}</span>`
        : (f.remaining === null ? `<span class="fab-state">مفيش مخزون</span>` :
          (f.tight ? `<span class="fab-state warn">مكفي بفرق بسيط (${KP.fmt(f.gap)} ${f.unit || ""})</span>` : `<span class="fab-state ok">فاضل ${KP.fmt(f.gap)} ${f.unit || ""}</span>`));
      const cover = (f.remaining !== null && f.required) ? Math.max(0, Math.min(1, f.remaining / f.required)) : null;
      return `<div class="fab-card ${f.short ? "is-short" : ""}">
        <div class="fab-top"><span class="fab-name">${escapeHtml(f.name)} ${f.unit ? `<small>${escapeHtml(f.unit)}</small>` : ""}</span>${state}</div>
        <div class="fab-rows">
          ${f.received !== null ? `<span>المستلم <b>${KP.fmt(f.received)}</b></span>` : ""}
          <span>المستخدم <b>${KP.fmt(f.used)}</b></span>
          ${f.remaining !== null ? `<span>الفاضل <b>${KP.fmt(f.remaining)}</b></span>` : ""}
          ${f.required !== null ? `<span>مطلوب للأوردرات <b>${KP.fmt(f.required)}</b></span>` : ""}
          ${f.cons ? `<span>استهلاك القطعة <b>${f.cons.toFixed(2)}</b></span>` : ""}
        </div>
        ${cover !== null ? `<div class="fab-bar"><i style="width:${(cover * 100).toFixed(0)}%;background:${f.short ? "#FF5C7A" : f.tight ? "#FFB020" : "#37D67A"}"></i></div>
        <div class="fab-cover">الفاضل يغطي <b>${KP.pct(cover)}</b> من الأوردرات المفتوحة${f.short ? ` — النقص يكفي حوالي <b>${KP.fmt(f.piecesAtRisk)}</b> قطعة` : ""}</div>` : ""}
      </div>`;
    }).join("") + `</div>`;
    box.innerHTML = html;
  }

  function targetColumnName() {
    const i = S.mapping && S.mapping.target;
    return (i === undefined || i === null) ? null : S.headers[i];
  }

  function renderCompareNote() {
    const el = $("#compareNote");
    if (!el) return;
    if (S.prevK && S.prevRange) {
      el.innerHTML = `مقارنة بالفترة اللي فاتت: <b>${KP.arDate(S.prevRange.from)} → ${KP.arDate(S.prevRange.to)}</b> (نفس المدة، ${S.prevRange.days} يوم)`;
    } else if (S.range) {
      el.textContent = "مفيش بيانات قبل الفترة دي، فمفيش مقارنة بالفترة اللي فاتت.";
    } else {
      el.textContent = "الشيت مفيهوش عمود تاريخ، فمفيش مقارنة بالفترة اللي فاتت.";
    }
  }

  function renderAttention() {
    const box = $("#attention");
    if (!box) return;
    const att = S.att || { items: [], healthy: "" };
    let html = `<div class="att-head"><h2>محتاج تركيزك النهاردة</h2><span class="hint">مرتبة حسب تأثيرها على الإنتاج</span></div>`;
    if (!att.items.length) {
      html += `<div class="att-none"><b>مفيش حاجة مستعجلة النهاردة.</b><span>${att.healthy || "الأرقام كلها في نطاقها الطبيعي."}</span></div>`;
    } else {
      html += `<ol class="att-list">` + att.items.map((it, i) => `
        <li class="att ${it.sev}">
          <span class="att-num">${i + 1}</span>
          <div class="att-body">
            <span class="att-tag">${it.tag}</span>
            <p>${it.text}</p>
            <span class="att-action">${it.action}</span>
          </div>
        </li>`).join("") + `</ol>`;
    }
    box.innerHTML = html;
  }

  function renderBanner() {
    const box = $("#detectBanner");
    const dt = S.typeScores || { prod: 0, sales: 0 };
    const unknown = (S.manualType === null) && dt.type === "unknown";
    let html = "";
    if (S.isDemo) {
      html += `<div class="banner info" id="demoBanner"><div><b>أرقام تجريبية.</b> ده شيت عينة بنيناه للشرح — مش قراءة من مصنعك. ارفع شيتك من زرار <b>«ارفع ملفك»</b> فوق، وأول ما يترفع الأرقام دي تتشال وتبقى أرقامك.</div></div>`;
    }
    if (unknown) {
      html += `<div class="banner warn"><div><b>مش متأكد نوع الشيت.</b> الأعمدة اللي لقيتها أقرب لـ${dt.prod >= dt.sales ? "الإنتاج" : "المبيعات"}، واخترت التحليل على كده. لو غلط بدّله:</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
          <button class="btn btn-sm ${S.type === "production" ? "btn-soft" : "btn-ghost"}" data-type="production" type="button">شيت إنتاج</button>
          <button class="btn btn-sm ${S.type === "sales" ? "btn-soft" : "btn-ghost"}" data-type="sales" type="button">شيت مبيعات</button>
        </div></div>`;
    }
    if (S.k && S.k.targetRepeated && S.k.achievement !== null && S.k.achievement < 0.6) {
      html += `<div class="banner warn"><div><b>عمود الهدف فيه نفس الرقم متكرر على أكتر من سطر في نفس اليوم.</b> حسبت المستهدف بجمع العمود زي ما هو، فلو ده هدف يومي واحد للخط، نسبة الإنجاز هتطلع أقل من الحقيقة. شيل عمود الهدف أو حط الهدف مرة واحدة في اليوم.</div></div>`;
    }
    if (S.noHeader) {
      html += `<div class="banner warn"><div><b>الشيت مفيهوش صف عناوين.</b> البرنامج خمّن الأعمدة من نوع البيانات. افتح تبويب «البيانات» وحدد كل عمود بنفسك مرة واحدة.</div></div>`;
    }
    if (S.mapping && S.mapping.qtySizeCols && S.mapping.qtySizeCols.length) {
      html += `<div class="banner info"><div><b>مفيش عمود كمية واحد، فيه أعمدة مقاسات.</b> بجمع أعمدة المقاسات مع بعض كإجمالي إنتاج (${S.mapping.qtySizeCols.length} عمود). لو فيه عمود كمية أصلي، حدده من تبويب «البيانات».</div></div>`;
    }
    if (S.missing && S.missing.length) {
      html += `<div class="banner info"><div><b>عمود الكمية مش واضح.</b> من غير عمود كمية مفيش مؤشرات. افتح تبويب «البيانات» وحدد العمود الصح.</div></div>`;
    }
    if (S.sheetNames.length > 1) {
      html += `<div class="banner info" style="display:block"><b>الملف فيه ${S.sheetNames.length} شيت.</b> بتحلل دلوقتي: <b>${escapeHtml(S.sheetNames[S.sheetIndex])}</b>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">` +
        S.sheetNames.map((n, i) => `<button class="btn btn-sm ${i === S.sheetIndex ? "btn-soft" : "btn-ghost"}" data-sheet="${i}" type="button">${escapeHtml(n)}</button>`).join("") +
        `</div></div>`;
    }
    if (!html) { box.innerHTML = ""; return; }
    box.innerHTML = html;
    box.querySelectorAll("[data-type]").forEach(b => b.addEventListener("click", () => {
      S.manualType = b.dataset.type;
      S.type = S.manualType;
      populateFilters();
      renderAll();
    }));
    box.querySelectorAll("[data-sheet]").forEach(b => b.addEventListener("click", () => {
      if (!S._wb) return;
      showLoading(true, "بيقرأ الشيت…");
      setTimeout(() => { try { loadSheet(S._wb, parseInt(b.dataset.sheet, 10)); } finally { showLoading(false); } }, 30);
    }));
  }

  function kpiCard(label, value, unit, sub, tone, note) {
    return `<div class="kpi ${tone || ""}"><span class="k-label">${label}</span>
      <div class="k-value">${value}${unit ? `<span class="k-unit">${unit}</span>` : ""}</div>
      ${sub ? `<div class="k-sub ${sub.tone || ""}">${sub.text}</div>` : ""}
      ${note ? `<div class="k-note">${note}</div>` : ""}</div>`;
  }

  function pctDelta(cur, prev, higherBetter) {
    if (cur === null || cur === undefined || prev === null || prev === undefined) return null;
    if (!isFinite(prev) || prev === 0) return { text: "مفيش مقارنة — الفترة اللي فاتت فاضية", tone: "" };
    const diff = cur - prev;
    if (Math.abs(diff) < 1e-9) return { text: "= زي الفترة اللي فاتت", tone: "" };
    const change = Math.abs(diff / Math.abs(prev)) * 100;
    const good = higherBetter ? diff > 0 : diff < 0;
    return { text: `${diff > 0 ? "▲" : "▼"} ${change.toFixed(1)}% ${diff > 0 ? "أعلى" : "أقل"} من الفترة اللي فاتت`, tone: good ? "up" : "down" };
  }

  function ptsDelta(cur, prev, higherBetter) {
    if (cur === null || cur === undefined || prev === null || prev === undefined || !isFinite(prev)) return null;
    const diff = cur - prev;
    if (Math.abs(diff) < 0.0005) return { text: "= زي الفترة اللي فاتت", tone: "" };
    const good = higherBetter ? diff > 0 : diff < 0;
    return { text: `${diff > 0 ? "▲" : "▼"} ${(Math.abs(diff) * 100).toFixed(1)} نقطة ${diff > 0 ? "أعلى" : "أقل"} من الفترة اللي فاتت`, tone: good ? "up" : "down" };
  }

  function renderKPIs() {
    const k = S.k, p = S.prevK;
    const unit = S.type === "sales" ? "" : "قطعة";
    const cards = [];

    if (S.type === "sales" && k.sales !== null) {
      cards.push(kpiCard("إجمالي المبيعات", KP.fmt(k.sales), "ج.م",
        p ? pctDelta(k.sales, p.sales, true) : null, "ok",
        p && p.sales ? `الفترة اللي فاتت: ${KP.egp(p.sales)}` : ""));
      cards.push(kpiCard("عدد العمليات", KP.fmt(k.rows), "",
        p ? pctDelta(k.rows, p.rows, true) : null, "", `${KP.fmt(k.activeDays)} يوم`));
      cards.push(kpiCard("متوسط الفاتورة", KP.egp(k.rows ? k.sales / k.rows : 0), "",
        p && p.rows ? pctDelta(k.sales / k.rows, p.sales / p.rows, true) : null, "", ""));
      cards.push(kpiCard("الهامش", k.margin !== null ? KP.pct(k.margin) : "مش محسوب", "",
        p && p.margin !== null ? ptsDelta(k.margin, p.margin, true) : null,
        k.margin === null ? "" : k.margin < 0.2 ? "warn" : "ok",
        k.margin === null ? "محتاج عمود التكلفة" : `ربح ${KP.egp(k.grossProfit)}`));
      if (k.branches.length > 1) {
        const best = k.branches[0], worst = k.branches[k.branches.length - 1];
        cards.push(kpiCard("أقوى فرع", escapeHtml(best.key), "", null, "ok", `${KP.fmt(best.sales || best.qty)} · ${KP.pct((best.sales || best.qty) / (k.sales || k.qty))}`));
        cards.push(kpiCard("أضعف فرع", escapeHtml(worst.key), "", null, "warn", `${KP.fmt(worst.sales || worst.qty)} · ${KP.pct((worst.sales || worst.qty) / (k.sales || k.qty))}`));
      }
    } else {
      cards.push(kpiCard("إجمالي الإنتاج", KP.fmt(k.qty), unit,
        p ? pctDelta(k.qty, p.qty, true) : null, "ok",
        p ? `الفترة اللي فاتت: ${KP.fmt(p.qty)} ${unit}` : ""));
      cards.push(kpiCard("متوسط اليوم", k.avgPerDay ? KP.fmt(k.avgPerDay) : "—", unit,
        p ? pctDelta(k.avgPerDay, p.avgPerDay, true) : null, "",
        `${KP.fmt(k.activeDays)} يوم عمل`));
      cards.push(kpiCard("نسبة العيوب", k.defectRate !== null ? KP.pct(k.defectRate) : "مش محسوبة", "",
        p ? ptsDelta(k.defectRate, p.defectRate, false) : null,
        k.defectRate === null ? "" : k.defectRate > 0.05 ? "danger" : k.defectRate > 0.03 ? "warn" : "ok",
        k.defectRate === null ? "مفيش عمود عيوب في الشيت" : `${KP.fmt(k.defects)} ${unit} مرفوضة`));
      const targetNote = k.achievement === null
        ? "مفيش عمود هدف في الشيت"
        : `الهدف ${KP.fmt(k.target)} ${unit} من عمود «${escapeHtml(targetColumnName() || "الهدف")}»${k.targetRepeated ? " · الرقم متكرر على أكتر من سطر في نفس اليوم" : ""}`;
      cards.push(kpiCard("نسبة الإنجاز",
        k.achievement !== null ? KP.pct(k.achievement) : "مفيش هدف محدد", "",
        p ? ptsDelta(k.achievement, p.achievement, true) : null,
        k.achievement === null ? "" : k.achievement < 0.9 ? "warn" : "ok",
        targetNote));
      if (k.lines.length > 1) {
        const best = k.lines[0], worst = k.lines[k.lines.length - 1];
        cards.push(kpiCard("أفضل خط", escapeHtml(best.key), "", null, "ok", `${KP.fmt(best.qty)} ${unit} · ${KP.pct(best.qty / k.qty)}`));
        cards.push(kpiCard("أقل خط", escapeHtml(worst.key), "", null, "warn", `${KP.fmt(worst.qty)} ${unit} · ${KP.pct(worst.qty / k.qty)}`));
      }
      if (k.downtime !== null) {
        cards.push(kpiCard("وقت التوقف", KP.fmt1(k.downtime), "ساعة",
          p ? pctDelta(k.downtime, p.downtime, false) : null,
          k.downtime / Math.max(1, k.activeDays) > 1 ? "warn" : "",
          `${KP.fmt1(k.downtime / Math.max(1, k.activeDays))} ساعة/يوم`));
      }
      if (k.styles.length > 1) {
        cards.push(kpiCard("عدد الموديلات", KP.fmt(k.styles.length), "", null, "", `أعلى: ${escapeHtml(k.styles[0].key)}`));
      }
    }
    $("#kpis").innerHTML = cards.join("");
  }

  function renderCharts() {
    const k = S.k;
    if (!k) return;
    const unit = S.type === "sales" ? "" : "قطعة";

    /* trend */
    if (k.daily.length) {
      const labels = k.daily.map(d => KP.shortDate(d.date));
      const values = k.daily.map(d => d.qty);
      const series = [{ name: S.type === "sales" ? "المبيعات" : "الإنتاج", color: "#22D3B8", values }];
      // 7-day moving average
      if (values.length >= 7) {
        const ma = values.map((_, i) => {
          const from = Math.max(0, i - 6);
          const slice = values.slice(from, i + 1);
          return slice.reduce((a, b) => a + b, 0) / slice.length;
        });
        series.push({ name: "متوسط متحرك 7 أيام", color: "#4CC9F0", values: ma, area: false, dash: "5 4" });
      }
      if (k.has.target && k.daily.some(d => d.target)) {
        series.push({ name: "المستهدف", color: "#FFB020", values: k.daily.map(d => d.target), area: false, dash: "2 3" });
      }
      CH.lineChart($("#chartTrend"), { labels, series, height: 220 });
      $("#trendHint").textContent = `${labels.length} يوم · من ${KP.arDate(k.firstDate)} إلى ${KP.arDate(k.lastDate)}`;
    } else {
      CH.empty($("#chartTrend"), "الشيت مفيهوش عمود تاريخ، فمفيش رسم زمني. ضيف عمود التاريخ للتحليل الزمني.");
      $("#trendHint").textContent = "";
    }

    /* lines / branches */
    const groups = S.type === "sales" ? k.branches : k.lines;
    if (groups.length) {
      CH.hbars($("#chartLines"), {
        items: groups.slice(0, 8).map((g, i) => ({ label: g.key, value: g.qty, color: CH.PALETTE[i % CH.PALETTE.length], sub: `${KP.fmt(g.qty)} ${unit}` })),
        format: v => KP.fmt(v),
        onClick: it => { const sel = S.type === "sales" ? "#fLine" : "#fLine"; $("#fLine").value = it.label; S.filters.line = it.label; renderAll(); }
      });
    } else {
      CH.empty($("#chartLines"), "مفيش عمود خط/قسم في الشيت");
    }

    /* quality */
    if (k.has.defects && k.lines.length) {
      const items = k.lines.filter(l => l.defectRate !== null && l.qty > 0)
        .sort((a, b) => b.defectRate - a.defectRate)
        .map(l => ({ label: l.key, value: l.defectRate * 100, color: l.defectRate > 0.05 ? "#FF5C7A" : l.defectRate > 0.03 ? "#FFB020" : "#37D67A", sub: `${KP.fmt(l.defects)} عيب` }));
      CH.hbars($("#chartQuality"), { items, format: v => (Math.round(v * 10) / 10) + "%" });
      $("#qualityHint").textContent = "نسبة العيوب لكل خط — الأحمر فوق 5%";
    } else if (k.has.defects) {
      const items = k.defectTypes.slice(0, 6).map((d, i) => ({ label: d.key, value: d.defects, color: CH.PALETTE[i % CH.PALETTE.length] }));
      CH.hbars($("#chartQuality"), { items, format: v => KP.fmt(v) + " عيب" });
      $("#qualityHint").textContent = "أكبر مصادر العيوب";
    } else {
      CH.empty($("#chartQuality"), "الشيت مفيهوش عمود عيوب، فنسبة الجودة مش محسوبة");
      $("#qualityHint").textContent = "";
    }

    /* styles */
    if (k.styles.length) {
      const top = k.styles.slice(0, 6).map((s, i) => ({ label: s.key, value: s.qty, color: CH.PALETTE[i % CH.PALETTE.length] }));
      CH.hbars($("#chartStyles"), { items: top, format: v => KP.fmt(v), onClick: it => { $("#fStyle").value = it.label; S.filters.style = it.label; renderAll(); } });
    } else if (k.products.length) {
      const top = k.products.slice(0, 6).map((s, i) => ({ label: s.key, value: s.sales || s.qty, color: CH.PALETTE[i % CH.PALETTE.length] }));
      CH.hbars($("#chartStyles"), { items: top, format: v => KP.fmt(v) });
    } else {
      CH.empty($("#chartStyles"), "مفيش عمود موديل/منتج");
    }

    /* colors */
    if (k.colors.length) {
      const items = k.colors.slice(0, 6).map((c, i) => ({ label: c.key, value: c.qty, color: CH.PALETTE[i % CH.PALETTE.length] }));
      CH.donut($("#chartColors"), { items, centerLabel: "إجمالي القطع" });
    } else {
      CH.empty($("#chartColors"), "مفيش عمود لون");
    }

    /* weekly */
    if (k.weekly.length) {
      const labels = k.weekly.map(w => KP.shortDate(w.date));
      const series = [{ name: "الإنتاج", color: "#22C7AE", values: k.weekly.map(w => w.qty) }];
      if (k.has.target && k.weekly.some(w => w.target)) series.push({ name: "المستهدف", color: "#FFB020", values: k.weekly.map(w => w.target), soft: true });
      CH.barsChart($("#chartWeekly"), { labels, series, height: 230 });
      $("#weeklyTitle").textContent = S.type === "sales" ? "المبيعات الأسبوعية" : "الإنتاج الأسبوعي مقابل الهدف";
      const first = k.weekly[0], last = k.weekly[k.weekly.length - 1];
      $("#weeklyHint").textContent = k.weekly.length > 1 && first.qty > 0
        ? `آخر أسبوع ${last.qty >= first.qty ? "أعلى" : "أقل"} من أول أسبوع بـ${KP.pct(Math.abs((last.qty - first.qty) / first.qty))}`
        : "";
    } else {
      CH.empty($("#chartWeekly"), "محتاج عمود تاريخ لعرض التحليل الأسبوعي");
    }

    /* defect types */
    if (k.defectTypes.length) {
      const items = k.defectTypes.slice(0, 7).map((d, i) => ({ label: d.key, value: d.defects, color: CH.PALETTE[i % CH.PALETTE.length] }));
      CH.hbars($("#chartDefects"), { items, format: v => KP.fmt(v) });
    } else {
      CH.empty($("#chartDefects"), "مفيش عمود نوع العيب");
    }

    /* downtime */
    if (k.has.downtime && k.lines.length) {
      const items = k.lines.slice().sort((a, b) => (b.downtime || 0) - (a.downtime || 0))
        .map((l, i) => ({ label: l.key, value: l.downtime || 0, color: CH.PALETTE[i % CH.PALETTE.length] }));
      CH.hbars($("#chartDowntime"), { items, format: v => KP.fmt1(v) + " س" });
    } else {
      CH.empty($("#chartDowntime"), "مفيش عمود وقت توقف");
    }
  }

  function renderTables() {
    const k = S.k;
    const unit = S.type === "sales" ? "" : "قطعة";

    if (k.lines.length) {
      let html = `<table><thead><tr><th>الخط</th><th>الإنتاج</th><th>الحصة</th><th>نسبة العيوب</th><th>التوقف</th><th>الإنجاز</th><th>أيام</th></tr></thead><tbody>`;
      k.lines.forEach(l => {
        const rate = l.defectRate;
        const pill = rate === null ? "—" : `<span class="pill ${rate > 0.05 ? "bad" : rate > 0.03 ? "warn" : "ok"}">${KP.pct(rate)}</span>`;
        html += `<tr class="clickable" data-line="${escapeAttr(l.key)}"><td>${escapeHtml(l.key)}</td><td class="num">${KP.fmt(l.qty)}</td><td class="num">${KP.pct(l.qty / k.qty)}</td><td>${pill}</td><td class="num">${l.downtime ? KP.fmt1(l.downtime) + " س" : "—"}</td><td class="num">${l.achievement !== null ? KP.pct(l.achievement) : "—"}</td><td class="num">${l.days}</td></tr>`;
      });
      html += `</tbody></table>`;
      $("#tableLines").innerHTML = html;
      $("#tableLines").querySelectorAll("tr.clickable").forEach(tr => tr.addEventListener("click", () => {
        const v = tr.dataset.line;
        S.filters.line = v; $("#fLine").value = v; renderAll();
      }));
    } else {
      $("#tableLines").innerHTML = `<div class="empty">مفيش عمود خط/قسم</div>`;
    }

    if (k.styles.length) {
      let html = `<table><thead><tr><th>الموديل</th><th>الإنتاج</th><th>الحصة</th><th>العيوب</th><th>نسبة العيوب</th><th>الإنجاز</th></tr></thead><tbody>`;
      k.styles.slice(0, 12).forEach(s => {
        const pill = s.defectRate === null ? "—" : `<span class="pill ${s.defectRate > 0.05 ? "bad" : s.defectRate > 0.03 ? "warn" : "ok"}">${KP.pct(s.defectRate)}</span>`;
        html += `<tr class="clickable" data-style="${escapeAttr(s.key)}"><td>${escapeHtml(s.key)}</td><td class="num">${KP.fmt(s.qty)}</td><td class="num">${KP.pct(s.qty / k.qty)}</td><td class="num">${s.defects ? KP.fmt(s.defects) : "—"}</td><td>${pill}</td><td class="num">${s.achievement !== null ? KP.pct(s.achievement) : "—"}</td></tr>`;
      });
      html += `</tbody></table>`;
      $("#tableStyles").innerHTML = html;
      $("#tableStyles").querySelectorAll("tr.clickable").forEach(tr => tr.addEventListener("click", () => {
        const v = tr.dataset.style;
        S.filters.style = v; $("#fStyle").value = v; renderAll();
      }));
    } else {
      $("#tableStyles").innerHTML = `<div class="empty">مفيش عمود موديل/منتج</div>`;
    }
  }

  function renderReport() {
    $("#reportBody").innerHTML = S.rep.html;
    $("#reportStamp").textContent = `تم إنشاء التقرير ${KP.arDate(new Date())} · ${KP.fmt(S.k.rows)} سطر`;
  }

  /* ---------------- mapping UI ---------------- */
  function renderMapping() {
    const keys = ["date", "line", "style", "order", "size", "color", "batch", "qty", "unit", "defects", "defectType", "downtime", "target", "shift", "supervisor", "notes", "price", "cost", "sales", "branch", "product", "customer", "invoice", "returns"];
    let html = "";
    keys.forEach(k => {
      const f = DA.FIELD_BY_KEY[k];
      const cur = S.mapping[k];
      const conf = S.confidence[k] || 0;
      const badge = cur === undefined ? "" : conf < 0.45 ? ` <span class="pill warn">تخمين</span>` : "";
      html += `<div class="maprow"><span class="name">${f.label}${badge}</span><select data-field="${k}">
        <option value="">— مش موجود —</option>` +
        S.headers.map((h, i) => `<option value="${i}" ${cur === i ? "selected" : ""}>${escapeHtml(h)}</option>`).join("") +
        `</select></div>`;
    });
    $("#mapGrid").innerHTML = html;
  }

  function renderDataTable() {
    const cols = [];
    Object.keys(S.mapping).forEach(k => {
      if (["date", "shift", "line", "order", "style", "color", "size", "qty", "defects", "defectType", "downtime", "target", "sales", "branch", "product", "price", "cost"].includes(k)) cols.push(k);
    });
    if (!cols.length) { $("#tableRows").innerHTML = `<div class="empty">مفيش أعمدة اتقرأت</div>`; return; }
    const recs = filtered().slice(0, 40);
    let html = `<table><thead><tr>${cols.map(k => `<th>${DA.FIELD_BY_KEY[k].label}</th>`).join("")}</tr></thead><tbody>`;
    recs.forEach(r => {
      html += `<tr>${cols.map(k => {
        let v = r[k];
        if (k === "date") v = v ? KP.arDate(v) : "—";
        else if (typeof v === "number") v = KP.fmt1(v);
        else v = v === null || v === undefined ? "—" : escapeHtml(String(v));
        return `<td class="${typeof r[k] === "number" ? "num" : ""}">${v}</td>`;
      }).join("")}</tr>`;
    });
    html += `</tbody></table>`;
    $("#tableRows").innerHTML = html;
    $("#rowsHint").textContent = `أول ${recs.length} سطر من ${KP.fmt(filtered().length)} بعد الفلاتر`;
  }

  /* ---------------- misc ---------------- */
  function copyReport() {
    if (!S.rep) return;
    const text = S.rep.text;
    const done = () => toast("نص التقرير اتنسخ ✓");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else fallbackCopy(text, done);
  }

  function fallbackCopy(text, cb) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); cb(); } catch (e) { toast("النسخ مش متاح — حدد النص وانسخه يدوي"); }
    document.body.removeChild(ta);
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function showLoading(on, text) {
    const l = $("#loading");
    if (text) $("#loadingText").textContent = text;
    l.hidden = !on;
  }

  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function escapeAttr(s) { return escapeHtml(s); }
})();
