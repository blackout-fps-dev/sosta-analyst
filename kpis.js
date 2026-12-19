/* ============================================================
   محلل البيانات — KPIs + written report
   ============================================================ */
(function (global) {
  "use strict";
  const DA = global.DA;

  const fmt = n => (n === null || n === undefined || !isFinite(n)) ? "—" : Math.round(n).toLocaleString("en-US");
  const fmt1 = n => (n === null || n === undefined || !isFinite(n)) ? "—" : (Math.round(n * 10) / 10).toLocaleString("en-US");
  const pct = n => (n === null || n === undefined || !isFinite(n)) ? "—" : (n * 100).toFixed(1) + "%";
  const egp = n => fmt(n) + " ج.م";

  function arDate(d) {
    if (!d) return "—";
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return dd + "/" + mm + "/" + d.getFullYear();
  }
  function shortDate(d) {
    if (!d) return "";
    return String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0");
  }

  /* ---------------- compute ---------------- */
  /* A target repeated on every row of the same line/day (one number for the whole day)
     must not be summed once per row. Effective target = value / repeats within its group. */
  function normalizeTargets(records) {
    const g = new Map();
    records.forEach(r => {
      if (r.target === null || r.target === undefined) return;
      const k = (r.date ? DA.dayKey(r.date) : "") + "|" + (r.line || "");
      let o = g.get(k);
      if (!o) { o = { n: 0, vals: new Set() }; g.set(k, o); }
      o.n++; o.vals.add(r.target);
    });
    let deduped = false;
    records.forEach(r => {
      if (r.target === null || r.target === undefined) { r._target = null; return; }
      const k = (r.date ? DA.dayKey(r.date) : "") + "|" + (r.line || "");
      const o = g.get(k);
      if (o && o.vals.size === 1 && o.n > 1) { r._target = r.target / o.n; deduped = true; }
      else r._target = r.target;
    });
    return deduped;
  }

  function compute(records, type) {
    const has = {
      dates: records.some(r => r.date),
      defects: records.some(r => r.defects !== null && r.defects !== undefined),
      defectType: records.some(r => r.defectType),
      target: records.some(r => r.target),
      downtime: records.some(r => r.downtime !== null && r.downtime !== undefined),
      line: records.some(r => r.line),
      style: records.some(r => r.style),
      color: records.some(r => r.color),
      shift: records.some(r => r.shift),
      sales: records.some(r => r.sales !== null && r.sales !== undefined),
      price: records.some(r => r.price !== null && r.price !== undefined),
      cost: records.some(r => r.cost !== null && r.cost !== undefined),
      fabric: records.some(r => r.fabric),
      fabricUsed: records.some(r => r.fabricUsed),
      cons: records.some(r => r.consPerPiece),
      branch: records.some(r => r.branch),
      product: records.some(r => r.product),
      qty: records.some(r => r.qty)
    };

    const qty = DA.sum(records, r => r.qty);
    const defects = has.defects ? DA.sum(records, r => r.defects) : null;
    const downtime = has.downtime ? DA.sum(records, r => r.downtime) : null;
    const targetRepeated = has.target ? normalizeTargets(records) : false;
    const target = has.target ? DA.sum(records, r => r.target) : null;
    const sales = has.sales ? DA.sum(records, r => r.sales) : null;
    const cost = has.cost ? DA.sum(records, r => r.cost) : null;

    const daily = has.dates ? DA.dailySeries(records) : [];
    const weekly = has.dates ? DA.weeklySeries(records) : [];
    const activeDays = daily.length;

    // growth: last 7 days vs previous 7 (or halves when shorter)
    let growth = null, growthLabel = "";
    if (daily.length >= 4) {
      const half = Math.floor(daily.length / 2);
      const first = daily.slice(0, half).reduce((s, d) => s + d.qty, 0);
      const last = daily.slice(daily.length - half).reduce((s, d) => s + d.qty, 0);
      if (first > 0) { growth = (last - first) / first; growthLabel = "مقارنة بأول نصف الفترة"; }
    }

    const groupKey = k => (has[k] ? k : null);
    const lines = has.line ? DA.groupBy(records, r => r.line, {}).sort((a, b) => b.qty - a.qty) : [];
    const styles = has.style ? DA.groupBy(records, r => r.style, {}).sort((a, b) => b.qty - a.qty) : [];
    const colors = has.color ? DA.groupBy(records, r => r.color, {}).sort((a, b) => b.qty - a.qty) : [];
    const shifts = has.shift ? DA.groupBy(records, r => r.shift, {}).sort((a, b) => b.qty - a.qty) : [];
    const branches = has.branch ? DA.groupBy(records, r => r.branch, {}).sort((a, b) => (b.sales || b.qty) - (a.sales || a.qty)) : [];
    const fabrics = has.fabric ? DA.groupBy(records, r => r.fabric, {}).sort((a, b) => (b.meters || b.qty) - (a.meters || a.qty)) : [];
    const totalMeters = DA.sum(records, r => r.fabricUsed);
    const stdMeters = DA.sum(records, r => (r.consPerPiece && r.qty ? r.consPerPiece * r.qty : 0));
    const products = has.product ? DA.groupBy(records, r => r.product, {}).sort((a, b) => (b.sales || b.qty) - (a.sales || a.qty)) : [];
    const defectTypes = has.defectType ? DA.groupBy(records.filter(r => r.defectType), r => r.defectType, {}).sort((a, b) => b.defects - a.defects) : [];

    const dates = records.filter(r => r.date).map(r => r.date).sort((a, b) => a - b);

    return {
      type, has, qty, defects, downtime, target, sales, cost,
      defectRate: (defects !== null && qty > 0) ? defects / qty : null,
      achievement: (target && qty > 0) ? qty / target : null,
      avgPerDay: activeDays ? qty / activeDays : null,
      grossProfit: (sales !== null && cost !== null) ? sales - cost : null,
      margin: (sales && cost !== null && sales > 0) ? (sales - cost) / sales : null,
      daily, weekly, activeDays, growth, growthLabel, targetRepeated,
      firstDate: dates[0] || null, lastDate: dates[dates.length - 1] || null,
      lines, styles, colors, shifts, branches, products, defectTypes, fabrics,
      totalMeters, stdMeters,
      fabricWaste: (totalMeters > 0 && stdMeters > 0) ? (totalMeters - stdMeters) / stdMeters : null,
      rows: records.length
    };
  }



  /* ---------------- fabric inventory ---------------- */
  function fabricInventory(records, stock) {
    const used = new Map();
    const consBy = new Map();
    records.forEach(r => {
      if (!r.fabric) return;
      if (r.fabricUsed) used.set(r.fabric, (used.get(r.fabric) || 0) + r.fabricUsed);
      if (r.consPerPiece && r.qty) {
        const c = consBy.get(r.fabric) || { cons: 0, qty: 0 };
        c.cons += r.consPerPiece * r.qty; c.qty += r.qty;
        consBy.set(r.fabric, c);
      }
    });
    const names = new Set([...used.keys(), ...((stock || []).map(s => s.fabric))]);
    const list = Array.from(names).filter(Boolean).map(name => {
      const st = (stock || []).find(s => s.fabric === name) || null;
      const usedQ = used.get(name) || 0;
      const received = st ? st.received : null;
      const required = st ? st.required : null;
      const remaining = received !== null ? received - usedQ : null;
      const gap = (remaining !== null && required !== null) ? remaining - required : null;
      const c = consBy.get(name);
      const cons = c && c.qty ? c.cons / c.qty : null;
      return {
        name, unit: st ? st.unit : null, received, used: usedQ, remaining, required, gap,
        short: gap !== null && gap < 0,
        tight: gap !== null && gap >= 0 && required > 0 && gap / required < 0.15,
        cons,
        piecesAtRisk: (gap !== null && gap < 0 && cons) ? Math.abs(gap) / cons : null
      };
    });
    list.sort((a, b) => b.used - a.used);
    return list;
  }


  /* ---------------- fabric waste (width-aware) ---------------- */
  /* الهدر الفيزيائي بيتحسب ويتراكم لكل وحدة لوحدها (متر لوحده، كجم لوحده).
     الفلوس بس هي اللي بتتجمع، بعد ما كل قماش يتسعّر بوحدته. */
  function waste(records, stock) {
    const unitOf = {};
    (stock || []).forEach(f => {
      const n = f.fabric || f.name;
      if (n) unitOf[n] = f.unit || "وحدة";
    });
    const has = {
      issued: records.some(r => r.fabricUsed > 0),
      cons: records.some(r => r.consPerPiece > 0),
      width: records.some(r => r.width > 0),
      returned: records.some(r => r.fabricReturned !== null && r.fabricReturned !== undefined),
      price: records.some(r => r.fabricPrice > 0)
    };
    const missing = [];
    if (!has.issued) missing.push("القماش المصروف");
    if (!has.cons) missing.push("استهلاك القطعة (القياسي)");
    if (!has.price) missing.push("سعر المتر/الكيلو");
    if (!has.width) missing.push("عرض القماش");
    if (!has.returned) missing.push("المرتجع للمخزن");

    const rows = records.filter(r => r.fabricUsed > 0 && r.consPerPiece > 0 && r.qty > 0).map(r => {
      const widthFactor = r.width ? (150 / r.width) : 1;
      const stdAdj = r.consPerPiece * widthFactor;
      const stdUnits = stdAdj * r.qty;
      const returned = r.fabricReturned || 0;
      const wasteUnits = r.fabricUsed - stdUnits - returned;
      const price = r.fabricPrice || 0;
      return {
        fabric: r.fabric, line: r.line, style: r.style, unit: unitOf[r.fabric] || r.unit || "وحدة",
        issued: r.fabricUsed, produced: r.qty, stdUnits, returned, wasteUnits,
        wastePct: r.fabricUsed > 0 ? wasteUnits / r.fabricUsed : null,
        wasteNaive: r.fabricUsed - (r.consPerPiece * r.qty) - returned,
        price, money: wasteUnits * price, naiveMoney: (r.fabricUsed - (r.consPerPiece * r.qty) - returned) * price,
        issuedValue: r.fabricUsed * price
      };
    });
    if (!rows.length) return { available: false, missing, has, rows: [], totals: null, byFabric: [], byLine: [], byStyle: [], units: [] };

    const agg = keyFn => {
      const m = new Map();
      rows.forEach(r => {
        const k = keyFn(r);
        if (k === null || k === undefined || k === "") return;
        let g = m.get(k);
        if (!g) { g = { key: k, issued: 0, produced: 0, stdUnits: 0, returned: 0, wasteUnits: 0, money: 0, issuedValue: 0, wasteNaive: 0, naiveMoney: 0, rows: 0, byUnit: {} }; m.set(k, g); }
        g.issued += r.issued; g.produced += r.produced; g.stdUnits += r.stdUnits;
        g.returned += r.returned; g.wasteUnits += r.wasteUnits; g.money += r.money;
        g.issuedValue += r.issuedValue; g.wasteNaive += r.wasteNaive; g.naiveMoney += r.naiveMoney; g.rows++;
        const u = g.byUnit[r.unit] || (g.byUnit[r.unit] = { unit: r.unit, issued: 0, waste: 0, money: 0, naive: 0, naiveMoney: 0, issuedValue: 0 });
        u.issued += r.issued; u.waste += r.wasteUnits; u.money += r.money; u.naive += r.wasteNaive; u.naiveMoney += r.naiveMoney; u.issuedValue += r.issuedValue;
      });
      return Array.from(m.values()).map(g => {
        g.wastePct = g.issued > 0 ? g.wasteUnits / g.issued : null;
        g.valuePct = g.issuedValue > 0 ? g.money / g.issuedValue : null;
        g.naivePct = g.issued > 0 ? g.wasteNaive / g.issued : null;
        g.naiveValuePct = g.issuedValue > 0 ? g.naiveMoney / g.issuedValue : null;
        g.perPiece = g.produced > 0 ? g.issued / g.produced : null;
        g.stdPerPiece = g.produced > 0 ? g.stdUnits / g.produced : null;
        g.unitList = Object.keys(g.byUnit).map(k => g.byUnit[k]).map(u => {
          u.pct = u.issued > 0 ? u.waste / u.issued : null;
          u.naivePct = u.issued > 0 ? u.naive / u.issued : null;
          return u;
        }).sort((a, b) => b.issued - a.issued);
        return g;
      });
    };

    const byFabric = agg(r => r.fabric).sort((a, b) => b.money - a.money);
    const byLine = agg(r => r.line).sort((a, b) => b.money - a.money);
    const byStyle = agg(r => r.style).sort((a, b) => b.money - a.money);
    const total = agg(() => "all")[0];
    return {
      available: true, missing, has, rows, totals: total,
      byFabric, byLine, byStyle,
      units: total.unitList.map(u => u.unit),
      widthMixed: new Set(records.filter(r => r.width).map(r => r.width)).size > 1
    };
  }

  /* ---------------- quantified recommendations ---------------- */
  function recommendations(k, wasteData) {
    const out = [];
    const isProd = k.type !== "sales";
    const unit = isProd ? "قطعة" : "وحدة";
    const qty = k.qty || 0;
    const push = (o, base) => {
      const b = base || qty;
      if (o.gain !== null && o.gain !== undefined && b > 0 && o.gain < b * 0.005) return; // لا نضيف توصية مكسبها لا يُذكر
      out.push(o);
    };

    if (isProd) {
      /* 1 — quality gap on a line */
      const withRate = k.lines.filter(l => l.defectRate !== null && l.qty > 0);
      if (withRate.length >= 2) {
        const med = medianOf(withRate.map(l => l.defectRate));
        withRate.forEach(l => {
          if (l.defectRate > Math.max(0.03, med * 2)) {
            const gain = (l.defectRate - med) * l.qty;
            push({
              tag: "جودة",
              title: `رجّع ${l.key} لمعدل باقي الخطوط (${pct(med)})`,
              gain,
              owner: "مشرف الخط",
              check: `تشغيلة القماش والباتش على ${l.key}، وأول ١٠ قطع في الوردية الجاية`,
              calc: `(${pct(l.defectRate)} − ${pct(med)}) × ${fmt(l.qty)} ${unit} = ${fmt(gain)} ${unit}`
            });
          }
        });
      }
      /* 2 — quality gap on a model */
      if (k.defectRate !== null && k.styles.length > 1) {
        k.styles.filter(st => st.defectRate !== null && st.qty > qty * 0.05)
          .sort((a, b) => b.defectRate - a.defectRate)
          .slice(0, 2).forEach(st => {
            if (st.defectRate > Math.max(0.03, k.defectRate * 1.3)) {
              const gain = (st.defectRate - k.defectRate) * st.qty;
              push({
                tag: "موديل",
                title: `نزّل عيوب ${st.key} لمتوسط الشيت (${pct(k.defectRate)})`,
                gain,
                owner: "مسؤول الجودة",
                check: `نوع العيب الأغلب على ${st.key}، والباتش المستخدم فيه`,
                calc: `(${pct(st.defectRate)} − ${pct(k.defectRate)}) × ${fmt(st.qty)} ${unit} = ${fmt(gain)} ${unit}`
              });
            }
          });
      }
      /* 3 — closing the target gap */
      k.lines.filter(l => l.achievement !== null && l.achievement < 0.97)
        .map(l => ({ l, gap: l.target - l.qty }))
        .sort((a, b) => b.gap - a.gap).slice(0, 2).forEach(x => {
          push({
            tag: "هدف",
            title: `اقفل فجوة ${x.l.key} البالغة ${fmt(x.gap)} ${unit}`,
            gain: x.gap,
            owner: "مشرف الخط",
            check: "توزيع الأفراد على الماكينات، والوقت الضائع في الوردية",
            calc: `الهدف ${fmt(x.l.target)} − المنتج ${fmt(x.l.qty)} = ${fmt(x.gap)} ${unit}`
          });
        });
      /* 4 — downtime */
      if (k.downtime !== null && k.lines.length) {
        const worst = k.lines.slice().sort((a, b) => (b.downtime || 0) - (a.downtime || 0))[0];
        if (worst && worst.downtime > 0 && worst.days > 0) {
          const perDay = worst.downtime / worst.days;
          if (perDay > 1.2) {
            const hourly = worst.qty / (worst.days * 8);
            const gain = (perDay - 1) * worst.days * hourly;
            push({
              tag: "توقف",
              title: `قلّل توقف ${worst.key} من ${fmt1(perDay)} لساعة واحدة في اليوم`,
              gain,
              owner: "الصيانة",
              check: "سبب التوقف المتكرر على الماكينة الأكثر توقفًا، وصيانة قبل الوردية",
              calc: `${fmt1(perDay - 1)} ساعة × ${fmt(hourly)} ${unit}/ساعة × ${worst.days} يوم = ${fmt(gain)} ${unit}`
            });
          }
        }
      }
      /* 5 — recover the previous period's level */
      if (k.prevQty && k.prevQty > k.qty) {
        const gain = k.prevQty - k.qty;
        if ((k.qty - k.prevQty) / k.prevQty < -0.05) {
          push({
            tag: "اتجاه",
            title: `رجّع الإنتاج لمستوى الفترة اللي فاتت (${fmt(k.prevQty)} ${unit})`,
            gain,
            owner: "مدير الإنتاج",
            check: "الأسبوع الأخير خط بخط، وابدأ بالخط اللي نزل أكتر",
            calc: `${fmt(k.prevQty)} − ${fmt(k.qty)} = ${fmt(gain)} ${unit}`
          });
        }
      }
      /* 6 — fabric waste: the money version */
      if (wasteData && wasteData.available && wasteData.byLine.length > 1) {
        const lines = wasteData.byLine.filter(l => l.valuePct !== null && l.issuedValue > 0);
        if (lines.length > 1) {
          const best = lines.slice().sort((a, b) => a.valuePct - b.valuePct)[0];
          lines.forEach(l => {
            if (l.valuePct > Math.max(0.02, best.valuePct * 2)) {
              const saved = (l.valuePct - best.valuePct) * l.issuedValue;
              push({
                tag: "قماش", unit: "ج.م",
                title: `نزّل هدر القماش على ${l.key} لمستوى ${best.key} (${pct(best.valuePct)} من قيمة قماشه)`,
                gain: saved,
                owner: "مسؤول القماش",
                check: "عرض الرول والماركر قبل القص، والمرتجع يتسجل مع كل رول",
                calc: `(${pct(l.valuePct)} − ${pct(best.valuePct)}) × ${fmt(l.issuedValue)} ج.م مصروف = ${fmt(saved)} ج.م`
              }, wasteData.totals.issuedValue);
            }
          });
        }
      }
    } else {
      if (k.branches.length > 1) {
        const b0 = k.branches[0], bn = k.branches[k.branches.length - 1];
        const gain = (b0.sales || b0.qty) - (bn.sales || bn.qty);
        push({
          tag: "فرع", title: `ارفع ${bn.key} لمستوى ${b0.key}`, gain,
          owner: "إدارة الفروع", check: "التشكيلة والأسعار وساعات العمل",
          calc: `${egp(b0.sales || b0.qty)} − ${egp(bn.sales || bn.qty)} = ${egp(gain)}`
        });
      }
      if (k.margin !== null && k.margin < 0.2 && k.sales) {
        const gain = k.sales * (0.2 - k.margin);
        push({
          tag: "هامش", title: "ارفع الهامش لـ٢٠٪", gain,
          owner: "المدير المالي", check: "الأصناف اللي هامشها تحت ١٥٪",
          calc: `(${pct(0.2)} − ${pct(k.margin)}) × ${egp(k.sales)} = ${egp(gain)}`
        });
      }
    }

    out.sort((a, b) => (b.gain || 0) - (a.gain || 0));
    return out.slice(0, 5);
  }

  /* ---------------- report ---------------- */
  function report(k, meta) {
    const t = k.type;
    const isProd = t === "production";
    const unit = isProd ? "قطعة" : "وحدة";
    const findings = [];
    const recs = [];
    const prevK = meta.prev || null;

    const periodTxt = k.firstDate ? `من ${arDate(k.firstDate)} إلى ${arDate(k.lastDate)}` : "بدون تواريخ في الشيت";

    /* --- headline summary --- */
    let summary = "";
    if (isProd) {
      summary = `الشيت يحتوي على <b>${fmt(k.qty)}</b> ${unit} إنتاج مسجّلة على <b>${fmt(k.rows)}</b> سطر خلال <b>${fmt(k.activeDays)}</b> يوم عمل (${periodTxt}).`;
      if (k.avgPerDay) summary += ` متوسط الإنتاج اليومي <b>${fmt(k.avgPerDay)}</b> ${unit}.`;
      if (k.achievement !== null) summary += ` نسبة الإنجاز مقابل المستهدف <b>${pct(k.achievement)}</b>.`;
      if (k.defectRate !== null) summary += ` نسبة العيوب <b>${pct(k.defectRate)}</b>.`;
      if (prevK && prevK.qty > 0) {
        const g = (k.qty - prevK.qty) / prevK.qty;
        summary += ` الفترة اللي فاتت (نفس المدة) كانت <b>${fmt(prevK.qty)}</b> ${unit}، يعني ${g >= 0 ? "زيادة" : "انخفاض"} <b>${pct(Math.abs(g))}</b>.`;
      }
    } else {
      summary = `الشيت يحتوي على <b>${fmt(k.sales !== null ? k.sales : k.qty)}</b> ${k.sales !== null ? "ج.م مبيعات" : unit} خلال <b>${fmt(k.activeDays)}</b> يوم (${periodTxt})، بعدد <b>${fmt(k.rows)}</b> عملية.`;
      if (k.grossProfit !== null) summary += ` إجمالي الربح <b>${egp(k.grossProfit)}</b> بهامش <b>${pct(k.margin)}</b>.`;
    }

    /* --- growth: same-length previous period when there is one --- */
    let growth = k.growth, growthLabel = k.growthLabel;
    if (prevK && prevK.qty > 0 && isProd) { growth = (k.qty - prevK.qty) / prevK.qty; growthLabel = "مقارنة بالفترة اللي فاتت (نفس المدة)"; }
    if (growth !== null) {
      findings.push(`الإنتاج ${growth >= 0 ? "زاد" : "قل"} بنسبة <b>${pct(Math.abs(growth))}</b> ${growthLabel}.`);
      if (growth < -0.05) recs.push({
        title: "وقف الانخفاض قبل ما يكبر",
        body: `الإنتاج قل ${pct(Math.abs(growth))} عن الفترة اللي فاتت. راجع الأسبوع الأخير خط بخط: هل السبب نقص عمالة، توقف ماكينات، أم تغيّر موديل؟ وحدد إجراء واحد لكل خط متأثر قبل نهاية الأسبوع.`,
        owner: "مدير الإنتاج"
      });
    }

    /* --- lines --- */
    if (k.lines.length > 1) {
      const best = k.lines[0], worst = k.lines[k.lines.length - 1];
      const avg = k.qty / k.lines.length;
      findings.push(`أعلى خط إنتاجًا <b>${best.key}</b> بـ<b>${fmt(best.qty)}</b> ${unit} (${pct(best.qty / k.qty)} من الإجمالي)، وأقل خط <b>${worst.key}</b> بـ<b>${fmt(worst.qty)}</b> ${unit}.`);
      if (avg > 0 && worst.qty < avg * 0.8) {
        const gap = avg - worst.qty;
        findings.push(`الفجوة بين <b>${worst.key}</b> ومتوسط باقي الخطوط <b>${fmt(gap)}</b> ${unit} — لو اتقفلت نصها بس، الإنتاج يزيد حوالي <b>${fmt(gap * 0.5 * k.activeDays)}</b> ${unit} في نفس المدة.`);
        recs.push({
          title: `رفع كفاءة ${worst.key}`,
          body: `الخط أقل من متوسط الخطوط بـ${pct(1 - worst.qty / avg)}. اعمل مراجعة توازن للخط: توزيع الأفراد على الماكينات، زمن القطعة، والمهام اللي بتوقف الخط. انقل تجربة ${best.key} كمرجع.`,
          owner: "مشرف الخط"
        });
      }
    }

    /* --- quality --- */
    if (k.defectRate !== null) {
      const band = k.defectRate > 0.05 ? "مرتفعة" : k.defectRate > 0.03 ? "أعلى من المستوى الآمن" : "تحت السيطرة";
      findings.push(`نسبة العيوب <b>${pct(k.defectRate)}</b> (${fmt(k.defects)} ${unit} مرفوضة) — ${band}.`);
      if (k.lines.length > 1) {
        const worstQ = k.lines.filter(l => l.defectRate !== null).sort((a, b) => b.defectRate - a.defectRate)[0];
        if (worstQ && worstQ.defectRate !== null) {
          const bestQ = k.lines.filter(l => l.defectRate !== null).sort((a, b) => a.defectRate - b.defectRate)[0];
          findings.push(`أعلى نسبة عيوب على <b>${worstQ.key}</b> بـ<b>${pct(worstQ.defectRate)}</b>${bestQ && bestQ !== worstQ ? `، وأقلها على <b>${bestQ.key}</b> بـ<b>${pct(bestQ.defectRate)}</b>` : ""}.`);
        }
      }
      if (k.defectRate > 0.03) {
        recs.push({
          title: "خطة جودة للعيوب",
          body: `كل 1% تخفيض في نسبة العيوب معناها <b>${fmt(k.qty * 0.01)}</b> ${unit} راجعة للإنتاج في نفس المدة. ابدأ بأكبر نوع عيب${k.defectTypes.length ? ` (<b>${k.defectTypes[0].key}</b>)` : ""}: فحص أول 10 قطع في كل وردية، وتسجيل سبب العيب مش عدده بس.`,
          owner: "الجودة"
        });
      }
    }

    /* --- defect types --- */
    if (k.defectTypes.length) {
      const top = k.defectTypes[0];
      const share = k.defects ? top.defects / k.defects : null;
      findings.push(`أكبر مصدر للعيوب <b>${top.key}</b> بـ<b>${fmt(top.defects)}</b> ${unit}${share !== null ? ` (${pct(share)} من إجمالي العيوب)` : ""}.`);
      if (share !== null && share > 0.4) {
        recs.push({
          title: `معالجة ${top.key} كأولوية أولى`,
          body: `نوع العيب <b>${top.key}</b> لوحده ${pct(share)} من العيوب. حل جذري لنوع واحد بيحرك المؤشر أكتر من أي إجراء عام — كوّن فريق صغير يتابع السبب أسبوع واحد ويكتب النتيجة.`,
          owner: "الجودة"
        });
      }
    }

    /* --- target --- */
    if (k.achievement !== null) {
      findings.push(`الإنتاج مقابل المستهدف <b>${pct(k.achievement)}</b> (${fmt(k.qty)} من ${fmt(k.target)} ${unit})${meta.targetCol ? ` — والمستهدف جاي من عمود «<b>${escapeHtml(meta.targetCol)}</b>» في الشيت` : ""}.`);
      if (k.targetRepeated && k.achievement !== null && k.achievement < 0.6) {
        findings.push(`<b>تنبيه على عمود الهدف:</b> نفس رقم الهدف متكرر على أكتر من سطر في نفس اليوم. لو الرقم ده هدف يومي واحد للخط، فنسبة الإنجاز فوق أقل من الحقيقة — الأفضل تحط الهدف مرة واحدة في كل يوم/خط، أو تشيل العمود.`);
      }
      if (k.achievement < 0.95) {
        const gapPerDay = k.activeDays ? (k.target - k.qty) / k.activeDays : null;
        recs.push({
          title: "سد فجوة المستهدف",
          body: `الفجوة ${fmt(k.target - k.qty)} ${unit}${gapPerDay ? ` أي حوالي <b>${fmt(gapPerDay)}</b> ${unit} إضافية كل يوم` : ""}. راجع هدف كل خط على حدة؛ الخط اللي بعيد عن هدفه هو أول مكان تتحرك فيه.`,
          owner: "مدير الإنتاج"
        });
      } else if (k.achievement > 1.05) {
        recs.push({
          title: "رفع المستهدف",
          body: `الإنتاج تعدّى المستهدف بنسبة ${pct(k.achievement - 1)}. المستهدف الحالي بقى أرضية مش سقف — ارفعه 5–10% على الخطوط اللي بتتعداه باستمرار عشان الأرقام تفضل معبّرة عن الحقيقة.`,
          owner: "مدير الإنتاج"
        });
      }
    }

    /* --- downtime --- */
    if (k.downtime !== null) {
      const perDay = k.activeDays ? k.downtime / k.activeDays : null;
      findings.push(`إجمالي وقت التوقف <b>${fmt1(k.downtime)}</b> ساعة${perDay ? ` (متوسط <b>${fmt1(perDay)}</b> ساعة/يوم)` : ""}.`);
      if (k.lines.length > 1) {
        const worstD = k.lines.slice().sort((a, b) => (b.downtime || 0) - (a.downtime || 0))[0];
        if (worstD && worstD.downtime) findings.push(`أكثر خط توقفًا <b>${worstD.key}</b> بـ<b>${fmt1(worstD.downtime)}</b> ساعة.`);
      }
      if (perDay && perDay > 1) {
        recs.push({
          title: "تقليل وقت التوقف",
          body: `${fmt1(perDay)} ساعة توقف في اليوم متوسط. اعمل جدول صيانة وقائية قبل بداية الوردية، وسجّل سبب كل توقف في عمود منفصل — التصنيف هو اللي هيوريك التوقف المتكرر.`,
          owner: "الصيانة"
        });
      }
    }

    /* --- styles / concentration --- */
    if (k.styles.length > 1) {
      const top = k.styles[0];
      const share = k.qty ? top.qty / k.qty : null;
      findings.push(`أكثر موديل إنتاجًا <b>${top.key}</b> بـ<b>${fmt(top.qty)}</b> ${unit}${share ? ` (${pct(share)})` : ""}، وعدد الموديلات في الشيت <b>${k.styles.length}</b>.`);
      const worstStyleQ = k.styles.filter(s => s.defectRate !== null && s.qty > 0).sort((a, b) => b.defectRate - a.defectRate)[0];
      if (worstStyleQ && worstStyleQ.defectRate !== null && k.defectRate !== null && worstStyleQ.defectRate > k.defectRate * 1.4) {
        findings.push(`الموديل <b>${worstStyleQ.key}</b> عيوبه ${pct(worstStyleQ.defectRate)} — أعلى من متوسط الشيت (${pct(k.defectRate)}).`);
        recs.push({
          title: `فحص موديل ${worstStyleQ.key}`,
          body: `عيوب الموديل ده ${pct(worstStyleQ.defectRate)} مقابل ${pct(k.defectRate)} متوسط. راجع التشغيلة والقماش والباتش المستخدم مع الموديل ده تحديدًا، وافتح سجل عيوب منفصل له لحد ما ينزل تحت المتوسط.`,
          owner: "الجودة"
        });
      }
      if (share !== null && share > 0.4) {
        recs.push({
          title: "تقليل الاعتماد على موديل واحد",
          body: `موديل واحد بياخد ${pct(share)} من الإنتاج — ده مخاطرة لو الأوردر اتأجل أو القماش اتأخر. جهّز خط تاني جاهز للموديل ده، أو وزّع الأوردر على أكتر من خط.`,
          owner: "التخطيط"
        });
      }
    }

    /* --- weekly trend --- */
    if (k.weekly.length >= 2) {
      const bestW = k.weekly.slice().sort((a, b) => b.qty - a.qty)[0];
      const worstW = k.weekly.slice().sort((a, b) => a.qty - b.qty)[0];
      findings.push(`أفضل أسبوع بدأ ${arDate(bestW.date)} بـ<b>${fmt(bestW.qty)}</b> ${unit}، وأضعف أسبوع بدأ ${arDate(worstW.date)} بـ<b>${fmt(worstW.qty)}</b> ${unit}.`);
    }

    /* --- anomalies --- */
    if (k.daily.length >= 5 && k.avgPerDay) {
      const low = k.daily.filter(d => d.qty < k.avgPerDay * 0.5);
      if (low.length) {
        findings.push(`فيه <b>${low.length}</b> يوم إنتاجهم أقل من نص المتوسط (أولها ${arDate(low[0].date)} بـ${fmt(low[0].qty)} ${unit}) — يستحق مراجعة أسباب.`);
      }
    }

    /* --- colors / shifts --- */
    if (k.colors.length > 1) findings.push(`أكثر لون إنتاجًا <b>${k.colors[0].key}</b> بـ<b>${fmt(k.colors[0].qty)}</b> ${unit}، وعدد الألوان في الشيت <b>${k.colors.length}</b>.`);
    if (k.shifts.length > 1) findings.push(`الوردية <b>${k.shifts[0].key}</b> أعلى إنتاجًا من <b>${k.shifts[k.shifts.length - 1].key}</b> بفارق <b>${fmt(k.shifts[0].qty - k.shifts[k.shifts.length - 1].qty)}</b> ${unit}.`);

    /* --- sales side --- */
    if (!isProd) {
      if (k.products.length) {
        findings.push(`أعلى منتج مبيعًا <b>${k.products[0].key}</b>${k.sales ? ` بـ<b>${egp(k.products[0].sales || k.products[0].qty)}</b>` : ""}.`);
      }
      if (k.branches.length > 1) {
        const b0 = k.branches[0], bn = k.branches[k.branches.length - 1];
        findings.push(`أقوى فرع <b>${b0.key}</b> وأضعف فرع <b>${bn.key}</b>${k.sales ? ` بفارق <b>${egp((b0.sales || 0) - (bn.sales || 0))}</b>` : ""}.`);
        recs.push({
          title: `مراجعة ${bn.key}`,
          body: `الفرع الأضعف. قارن تشكيلة المنتجات والأسعار وساعات العمل مع ${b0.key}، وحدد سبب واحد واضح للفرق قبل أي قرار.`,
          owner: "إدارة الفروع"
        });
      }
      if (k.margin !== null && k.margin < 0.2) {
        recs.push({
          title: "رفع الهامش",
          body: `الهامش الحالي ${pct(k.margin)} — منخفض. راجع سعر البيع والتكلفة للمنتجات الأقل ربحية، وارفع سعر أو غيّر المورد للأصناف اللي هامشها أقل من 15%.`,
          owner: "المدير المالي"
        });
      }
    }

    /* --- missing columns --- */
    const missing = [];
    if (!k.has.target) missing.push("الهدف/المستهدف");
    if (!k.has.defects) missing.push("عدد العيوب");
    if (!k.has.downtime) missing.push("وقت التوقف");
    if (!k.has.dates) missing.push("التاريخ");
    if (missing.length) {
      findings.push(`مؤشرات لم تُحسب لأن العمود غير موجود في الشيت: <b>${missing.join("، ")}</b> — ضيف العمود ده للشيت وارفع الملف تاني.`);
      recs.push({
        title: "إكمال أعمدة الشيت",
        body: `أضف ${missing.join("، ")} لشيت الإنتاج. الأرقام دي هي اللي بتحوّل التسجيل لمتابعة حقيقية، ومن غيرها التحليل بيبقى ناقص.`,
        owner: "مسؤول الإنتاج"
      });
    }

    if (!recs.length) {
      recs.push({
        title: "الأداء مستقر — ثبّت اللي بتعمله",
        body: "مفيش مؤشر خارج الحدود في الفترة دي. سجّل الإجراءات اللي بتعملها دلوقتي كإجراء قياسي، وراجع الأرقام أسبوعيًا عشان تلاحظ أي تغيّر بدري.",
        owner: "مدير الإنتاج"
      });
    }

    const plan = recs.slice(0, 4);

    /* --- html --- */
    const kpiCards = isProd ? [
      { l: "إجمالي الإنتاج", v: fmt(k.qty) + " " + unit },
      { l: "متوسط اليوم", v: k.avgPerDay ? fmt(k.avgPerDay) + " " + unit : "—" },
      { l: "نسبة العيوب", v: k.defectRate !== null ? pct(k.defectRate) : "غير متاح" },
      { l: "نسبة الإنجاز", v: k.achievement !== null ? pct(k.achievement) : "غير متاح" }
    ] : [
      { l: k.sales !== null ? "إجمالي المبيعات" : "إجمالي الكمية", v: k.sales !== null ? egp(k.sales) : fmt(k.qty) },
      { l: "عدد العمليات", v: fmt(k.rows) },
      { l: "متوسط العملية", v: k.sales !== null && k.rows ? egp(k.sales / k.rows) : "—" },
      { l: "الهامش", v: k.margin !== null ? pct(k.margin) : "غير متاح" }
    ];

    const rowsForTable = isProd
      ? k.lines.map(l => [l.key, fmt(l.qty), l.defectRate !== null ? pct(l.defectRate) : "—", l.downtime ? fmt1(l.downtime) + " س" : "—", l.achievement !== null ? pct(l.achievement) : "—"])
      : k.branches.map(b => [b.key, fmt(b.sales || b.qty), fmt(b.qty), b.days || "—"]);

    const tableHead = isProd
      ? ["الخط / القسم", "الإنتاج", "نسبة العيوب", "وقت التوقف", "الإنجاز"]
      : ["الفرع", "المبيعات", "الكمية", "أيام البيع"];

    let html = "";
    html += `<h2>تقرير تحليل ${isProd ? "الإنتاج" : "المبيعات"}</h2>`;
    html += `<div class="rep-sub">${meta.fileName ? "الملف: " + escapeHtml(meta.fileName) + " · " : ""}الفترة: ${periodTxt} · عدد السطور: ${fmt(k.rows)} · تم إنشاء التقرير ${arDate(new Date())}</div>`;

    html += `<h3>الملخص التنفيذي</h3><p>${summary}</p>`;
    html += `<div class="rep-kpis">` + kpiCards.map(c => `<div class="rep-kpi"><span>${c.l}</span><b>${c.v}</b></div>`).join("") + `</div>`;

    const att = meta.attention;
    if (att && att.items && att.items.length) {
      html += `<h3>محتاج تركيزك</h3><ol>` + att.items.map(it => `<li>${it.text}<br><span style="color:#0E8C79">${it.action}</span></li>`).join("") + `</ol>`;
    }

    html += `<h3>الأرقام الأساسية</h3>`;
    html += `<div class="tablewrap"><table><thead><tr>${tableHead.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>` +
      (rowsForTable.length ? rowsForTable.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${tableHead.length}">لا توجد أعمدة كافية للتقسيم</td></tr>`) +
      `</tbody></table></div>`;

    html += `<h3>الملاحظات والنتائج</h3><ul>` + findings.map(f => `<li>${f}</li>`).join("") + `</ul>`;

    const inv = meta.inventory;

    /* هدر القماش — قسم في التقرير (الفيزيائي لكل وحدة، والفلوس بس هي المجموع) */
    const wd = meta.waste;
    if (wd && wd.available) {
      const t = wd.totals;
      const us = t.unitList || [];
      const uShort = u => (u === "متر" ? "م" : u === "كجم" ? "كجم" : u || "وحدة");
      const demo = !!meta.isDemo;
      html += `<h3>هدر القماش</h3>`;
      if (demo) html += `<p style="color:#0E8C79"><b>أرقام تجريبية:</b> القسم ده من شيت العينة اللي بنيناه للشرح، مش قراءة من مصنع العميل.</p>`;
      html += `<p>القماش المصروف: ` + us.map(u => `<b>${fmt(u.issued)} ${u.unit}</b> بقيمة <b>${egp(u.issuedValue)}</b>`).join("، و") + `.</p>`;
      html += `<p>الهدر: ` + us.map(u => `<b>${fmt(u.waste)} ${u.unit}</b> (${pct(u.pct)} من المصروف)`).join("، و") + ` — يعني <b>${egp(t.money)}</b>، نسبة <b>${pct(t.valuePct)}</b> من قيمة القماش المصروف.</p>`;
      html += `<div class="tablewrap"><table><thead><tr><th>الخط</th><th>قيمة المصروف</th>${us.map(u => `<th>هدر (${u.unit})</th>`).join("")}<th>الفلوس</th><th>% من قيمة القماش</th></tr></thead><tbody>`;
      wd.byLine.forEach(l => {
        const perUnit = (l.unitList || []).map(u => `<td>${fmt(u.waste)} ${uShort(u.unit)} (${pct(u.pct)})</td>`).join("");
        html += `<tr><td>${escapeHtml(l.key)}</td><td>${egp(l.issuedValue)}</td>${perUnit}<td><b>${egp(l.money)}</b></td><td>${pct(l.valuePct)}</td></tr>`;
      });
      html += `</tbody></table></div>`;
      const mixed = wd.byLine.filter(l => l.naiveValuePct !== null && l.naiveValuePct !== undefined).sort((a, b) => Math.abs(b.naiveValuePct - b.valuePct) - Math.abs(a.naiveValuePct - a.valuePct))[0];
      if (wd.widthMixed && mixed) {
        html += `<p>${demo ? "<b>مثال من الشيت التجريبي:</b> " : "<b>تصحيح عرض القماش:</b> "}${escapeHtml(mixed.key)} لو حسبناه على عرض 150 سم بس كان الهدر هيكلّف ${egp(mixed.naiveMoney)}؛ بعد تصحيح عرض الرولات الفعلي بقى ${egp(mixed.money)}.</p>`;
      }
    }

    if (inv && inv.length) {
      const withStock = inv.filter(f => f.received !== null);
      if (withStock.length) {
        html += `<h3>الأقمشة — فاضل ولا ناقص</h3>`;
        html += `<div class="tablewrap"><table><thead><tr><th>القماش</th><th>الوحدة</th><th>المستلم</th><th>المستخدم</th><th>الفاضل</th><th>مطلوب للأوردرات</th><th>الموقف</th></tr></thead><tbody>`;
        withStock.forEach(f => {
          const state = f.short ? `<b style="color:#C0392B">ناقص ${fmt(Math.abs(f.gap))}</b>` : `<b style="color:#1E8449">فاضل ${fmt(f.gap)}</b>`;
          html += `<tr><td>${escapeHtml(f.name)}</td><td>${f.unit || "—"}</td><td>${fmt(f.received)}</td><td>${fmt(f.used)}</td><td>${f.remaining === null ? "—" : fmt(f.remaining)}</td><td>${f.required === null ? "—" : fmt(f.required)}</td><td>${state}</td></tr>`;
        });
        html += `</tbody></table></div>`;
      }
    }

    const quant = recommendations(k);
    html += `<h3>الاقتراحات — مرتبة بالمكسب</h3>`;
    if (quant.length) {
      quant.forEach((r, i) => {
        html += `<div class="rec"><b>${i + 1}. ${r.title}</b>
          <span>${r.tag === "هدف" ? "لو قفلت الفجوة دي" : "المكسب المتوقع"}: <b>+${fmt(r.gain)} ${unit}</b> في نفس المدة.</span>
          <span>المسؤول: ${r.owner} — يبدأ بـ: ${r.check}</span>
          <span style="color:#5A6B7B;font-size:11.5px">الحساب: ${r.calc}</span>
          <span class="owner">${r.tag}</span></div>`;
      });
    } else {
      html += `<p>مفيش اقتراح مكسبه يستحق الذكر في الفترة دي — الأرقام كلها قريبة من معدلاتها.</p>`;
    }
    if (!quant.length) {
      recs.forEach((r, i) => {
        html += `<div class="rec"><b>${i + 1}. ${r.title}</b><span>${r.body}</span><span class="owner">المسؤول: ${r.owner}</span></div>`;
      });
    }

    html += `<h3>خطة الأسبوع القادم</h3><ol>` + plan.map(p => `<li><b>${p.title}</b> — ${stripTags(p.body).split(". ")[0]}.</li>`).join("") + `</ol>`;

    html += `<div class="rep-foot">التقرير اتعمل تلقائيًا من ملف ${meta.fileName ? escapeHtml(meta.fileName) : "الإنتاج"} بواسطة محلل البيانات. الأرقام محسوبة على السطور الظاهرة بعد تطبيق الفلاتر${meta.filterNote ? " (" + escapeHtml(meta.filterNote) + ")" : ""}.</div>`;

    /* --- plain text --- */
    let text = `تقرير تحليل ${isProd ? "الإنتاج" : "المبيعات"}\n`;
    text += `الفترة: ${periodTxt} — عدد السطور: ${fmt(k.rows)}\n\n`;
    text += `الملخص:\n${stripTags(summary)}\n\n`;
    text += `الأرقام الأساسية:\n` + kpiCards.map(c => `- ${c.l}: ${c.v}`).join("\n") + "\n\n";
    text += `الملاحظات:\n` + findings.map((f, i) => `${i + 1}. ${stripTags(f)}`).join("\n") + "\n\n";
    const q2 = recommendations(k);
    text += `الاقتراحات (مرتبة بالمكسب):\n` + (q2.length ? q2.map((r, i) => `${i + 1}. ${r.title} — مكسب ${fmt(r.gain)} ${unit} — ${r.owner} — ${r.calc}`).join("\n") : "لا يوجد اقتراح يستحق الذكر") + "\n\n";
    text += `خطة الأسبوع القادم:\n` + plan.map((p, i) => `${i + 1}. ${p.title}`).join("\n");

    return { html, text, findings, recs, plan };
  }

  function stripTags(s) { return String(s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(); }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }


  /* ---------------- what needs attention today ---------------- */
  function medianOf(arr) {
    if (!arr.length) return 0;
    const a = arr.slice().sort((x, y) => x - y);
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  function attention(k, inv, wasteData) {
    const items = [];
    const isProd = k.type !== "sales";
    const unit = isProd ? "قطعة" : "وحدة";

    if (isProd) {
      /* 1 — a line whose reject rate is far off the others */
      const withRate = k.lines.filter(l => l.defectRate !== null && l.qty > 0);
      if (withRate.length >= 2) {
        const med = medianOf(withRate.map(l => l.defectRate));
        withRate.forEach(l => {
          if (l.defectRate > Math.max(0.03, med * 2)) {
            const excess = (l.defectRate - med) * l.qty;
            items.push({
              sev: l.defectRate > 0.08 ? "high" : "mid", tag: "جودة", cost: excess,
              text: `<b>${escapeHtml(l.key)}</b> نسبة عيوبه <b>${pct(l.defectRate)}</b> مقابل <b>${pct(med)}</b> لباقي الخطوط — يعني حوالي <b>${fmt(excess)}</b> ${unit} مرفوضة زيادة في الفترة دي.`,
              action: "راجع تشغيلة القماش والماكينة على الخط ده، وقف أول ١٠ قطع في الوردية الجاية واتأكد منهم."
            });
          }
        });
      }
      /* 2 — a model that is dragging quality */
      if (k.defectRate !== null && k.styles.length > 1) {
        const st = k.styles.filter(s => s.defectRate !== null && s.qty > k.qty * 0.05)
          .sort((a, b) => b.defectRate - a.defectRate)[0];
        if (st && st.defectRate > Math.max(0.03, k.defectRate * 1.4)) {
          const excess = (st.defectRate - k.defectRate) * st.qty;
          items.push({
            sev: "mid", tag: "موديل", cost: excess,
            text: `الموديل <b>${escapeHtml(st.key)}</b> عيوبه <b>${pct(st.defectRate)}</b> مقابل متوسط <b>${pct(k.defectRate)}</b> — <b>${fmt(excess)}</b> ${unit} زيادة عن المعدل.`,
            action: "افتح سجل عيوب للموديل ده لوحده: نوع العيب هو اللي هيقولك السبب (قماش، باتش، ماكينة، أو مقاس)."
          });
        }
      }
      /* 3 — the line furthest behind its own target */
      const behind = k.lines.filter(l => l.achievement !== null && l.achievement < 0.95)
        .map(l => ({ l, gap: l.target - l.qty }))
        .sort((a, b) => b.gap - a.gap)[0];
      if (behind) {
        items.push({
          sev: behind.l.achievement < 0.85 ? "high" : "mid", tag: "هدف", cost: behind.gap,
          text: `<b>${escapeHtml(behind.l.key)}</b> متأخر عن هدفه <b>${fmt(behind.gap)}</b> ${unit} — عمل <b>${fmt(behind.l.qty)}</b> من <b>${fmt(behind.l.target)}</b> (${pct(behind.l.achievement)}).`,
          action: "حدد سبب واحد للتأخر قبل ما تزوّد ضغط: نقص عمالة، توقف ماكينة، أم تغيير موديل في نص الفترة."
        });
      }
      /* 4 — output falling against the previous period */
      if (k.prevQty && k.prevQty > 0) {
        const g = (k.qty - k.prevQty) / k.prevQty;
        if (g < -0.05) {
          items.push({
            sev: g < -0.12 ? "high" : "mid", tag: "اتجاه", cost: Math.abs(k.qty - k.prevQty),
            text: `الإنتاج قل <b>${pct(Math.abs(g))}</b> عن الفترة اللي فاتت — <b>${fmt(Math.abs(k.qty - k.prevQty))}</b> ${unit} أقل في نفس المدة.`,
            action: "قارن الأسبوع الأخير بالأسبوع اللي قبله خط بخط، وابدأ بالخط اللي نزل أكتر."
          });
        }
      }
      /* 5 — downtime on one line */
      if (k.downtime !== null && k.lines.length) {
        const worstD = k.lines.slice().sort((a, b) => (b.downtime || 0) - (a.downtime || 0))[0];
        if (worstD && worstD.downtime > 0) {
          const perDay = worstD.days ? worstD.downtime / worstD.days : 0;
          if (perDay > 0.8) {
            const lostUnits = perDay * (worstD.days ? worstD.qty / worstD.days / 8 : 0);
            items.push({
              sev: "mid", tag: "توقف", cost: lostUnits,
              text: `<b>${escapeHtml(worstD.key)}</b> بيقف <b>${fmt1(perDay)}</b> ساعة في اليوم في المتوسط (${fmt1(worstD.downtime)} ساعة في الفترة).`,
              action: "ابدأ بصيانة وقائية قبل الوردية، وسجّل سبب كل توقف في عمود لوحده عشان التكرار يبان."
            });
          }
        }
      }
      /* 6 — too much riding on one model */
      if (k.styles.length > 2) {
        const top = k.styles[0];
        const share = top.qty / k.qty;
        if (share > 0.45) {
          items.push({
            sev: "mid", tag: "مخاطرة", cost: top.qty * 0.1,
            text: `الموديل <b>${escapeHtml(top.key)}</b> لوحده <b>${pct(share)}</b> من الإنتاج — لو الأوردر اتأجل أو القماش اتأخر، الشهر كله يتأثر.`,
            action: "جهّز خط تاني جاهز للموديل ده، أو وزّع جزء من الأوردر على خط تاني."
          });
        }
      }
    } else {
      if (k.branches.length > 1) {
        const b0 = k.branches[0], bn = k.branches[k.branches.length - 1];
        const gap = (b0.sales || b0.qty) - (bn.sales || bn.qty);
        items.push({
          sev: "mid", tag: "فرع", cost: gap,
          text: `<b>${escapeHtml(bn.key)}</b> أضعف فرع${k.sales !== null ? ` بفارق <b>${egp(gap)}</b>` : ""} عن <b>${escapeHtml(b0.key)}</b>.`,
          action: "قارن التشكيلة والأسعار وساعات العمل، وحدد سبب واحد واضح للفرق."
        });
      }
      if (k.margin !== null && k.margin < 0.2) {
        items.push({
          sev: "high", tag: "هامش", cost: k.sales ? k.sales * (0.2 - k.margin) : 1,
          text: `الهامش <b>${pct(k.margin)}</b> — أقل من ٢٠٪.`,
          action: "راجع سعر البيع والتكلفة للأصناف الأقل ربحية، وابدأ بالأصناف اللي هامشها تحت ١٥٪."
        });
      }
    }

    if (wasteData && wasteData.available && wasteData.byLine.length > 1) {
      const lines = wasteData.byLine.filter(l => l.valuePct !== null && l.issuedValue > 0);
      if (lines.length > 1) {
        const worst = lines.slice().sort((a, b) => b.money - a.money)[0];
        const best = lines.slice().sort((a, b) => a.valuePct - b.valuePct)[0];
        if (worst.valuePct > Math.max(0.03, best.valuePct * 2)) {
          items.push({
            sev: "high", tag: "قماش",
            cost: worst.money / 20,
            text: `<b>${escapeHtml(worst.key)}</b> بيهدر <b>${pct(worst.valuePct)}</b> من قيمة قماشه مقابل <b>${pct(best.valuePct)}</b> على <b>${escapeHtml(best.key)}</b> — يعني <b>${fmt(worst.money)} ج.م</b> قماش ضايع.`,
            action: "راجع عرض الرول والماركر على الخط ده، وسجّل المرتجع مع كل رول قبل أي قرار."
          });
        }
      }
    }

    if (inv && inv.length) {
      inv.filter(f => f.short).slice(0, 2).forEach(f => {
        const u = f.unit ? " " + f.unit : "";
        items.push({
          sev: "high", tag: "قماش",
          cost: f.piecesAtRisk || Math.abs(f.gap) || 1,
          text: `القماش <b>${escapeHtml(f.name)}</b> ناقص <b>${fmt(Math.abs(f.gap))}${u}</b> عن الأوردرات المفتوحة — الفاضل <b>${fmt(f.remaining)}${u}</b> والمطلوب <b>${fmt(f.required)}${u}</b>.`,
          action: `كلّم مورد ${f.name} النهاردة قبل ما الخط يقف${f.piecesAtRisk ? ` — النقص ده يكفي حوالي ${fmt(f.piecesAtRisk)} قطعة` : ""}.`
        });
      });
    }

    items.sort((a, b) => b.cost - a.cost);
    const top = items.slice(0, 3);

    let healthy = "";
    if (!top.length) {
      const bits = [];
      if (isProd) {
        if (k.lines.length) bits.push(`أفضل خط <b>${escapeHtml(k.lines[0].key)}</b> بـ${pct(k.lines[0].qty / k.qty)} من الإنتاج`);
        if (k.defectRate !== null) bits.push(`نسبة العيوب <b>${pct(k.defectRate)}</b> داخل المعدل`);
        if (k.achievement !== null) bits.push(`الإنجاز <b>${pct(k.achievement)}</b> من المستهدف`);
      } else if (k.sales !== null) {
        bits.push(`المبيعات <b>${egp(k.sales)}</b>`);
        if (k.margin !== null) bits.push(`الهامش <b>${pct(k.margin)}</b>`);
      }
      healthy = bits.join(" · ");
    }
    return { items: top, healthy };
  }

  global.KP = { compute, report, attention, recommendations, fabricInventory, waste, fmt, fmt1, pct, egp, arDate, shortDate, escapeHtml, stripTags };
})(window);
