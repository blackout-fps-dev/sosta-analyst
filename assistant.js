/* ============================================================
   محلل البيانات — المساعد
   كل إجابة محسوبة من الشيت. مفيش تخمين: لو العمود مش موجود، بيقول.
   ============================================================ */
(function (global) {
  "use strict";
  const DA = global.DA, KP = global.KP;
  const fmt = KP.fmt, fmt1 = KP.fmt1, pct = KP.pct, egp = KP.egp;
  const esc = KP.escapeHtml;

  function norm(s) { return " " + DA.normalize(s) + " "; }
  function any(n, words) { return words.some(w => n.indexOf(" " + w + " ") !== -1 || n.indexOf(w) !== -1); }

  function unitOf(ctx) { return ctx.type === "sales" ? "وحدة" : "قطعة"; }

  function lineByName(k, name) { return k.lines.find(l => l.key === name) || null; }
  function styleByName(k, name) { return k.styles.find(s => s.key === name) || null; }

  function rowsOf(ctx, pred) { return ctx.records.filter(pred); }

  /* ---------- individual answers ---------- */
  function answerBestLine(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    if (!k.lines.length) return cannot(ctx, "عمود الخط/القسم");
    const best = k.lines[0];
    const rate = best.defectRate === null ? "" : ` ونسبة عيوبه <b>${pct(best.defectRate)}</b>`;
    return {
      html: `أفضل خط في الفترة دي <b>${esc(best.key)}</b>: <b>${fmt(best.qty)} ${u}</b>، يعني <b>${pct(best.qty / k.qty)}</b> من إجمالي <b>${fmt(k.qty)}</b>. متوسطه <b>${fmt(best.qty / Math.max(1, best.days))} ${u} في اليوم</b>${rate}.`,
      calc: `${fmt(best.qty)} ÷ ${fmt(k.qty)} = ${pct(best.qty / k.qty)} · ${best.days} يوم عمل`,
      chart: (box) => global.CH.hbars(box, {
        items: k.lines.slice(0, 6).map((l, i) => ({ label: l.key, value: l.qty, color: i === 0 ? "#37D67A" : global.CH.PALETTE[i % global.CH.PALETTE.length] })),
        format: v => fmt(v)
      }),
      subject: { kind: "line", key: best.key },
      next: "لو عايز تعرف ليه الخط ده أحسن، اسأل: «وليه؟»",
      chips: ["وليه هو الأفضل؟", "مين أضعف خط؟", "مين متأخر عن هدفه؟"]
    };
  }

  function answerWorstLine(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    if (!k.lines.length) return cannot(ctx, "عمود الخط/القسم");
    const worst = k.lines[k.lines.length - 1];
    const avg = k.qty / k.lines.length;
    return {
      html: `أضعف خط إنتاجًا <b>${esc(worst.key)}</b>: <b>${fmt(worst.qty)} ${u}</b> (${pct(worst.qty / k.qty)} من الإجمالي)، ومتوسط الخطوط <b>${fmt(avg)} ${u}</b> — يعني أقل من المتوسط بـ<b>${pct(1 - worst.qty / avg)}</b>.`,
      calc: `${fmt(worst.qty)} مقابل متوسط ${fmt(avg)} = فرق ${fmt(avg - worst.qty)} ${u}`,
      chart: (box) => global.CH.hbars(box, {
        items: k.lines.slice().sort((a, b) => a.qty - b.qty).slice(0, 6).map((l, i) => ({ label: l.key, value: l.qty, color: i === 0 ? "#FF5C7A" : global.CH.PALETTE[i % global.CH.PALETTE.length] })),
        format: v => fmt(v)
      }),
      subject: { kind: "line", key: worst.key },
      next: "أول حاجة تشوفها: نسبة عيوبه ووقت توقفه — اسأل «وليه؟»",
      chips: ["وليه؟", "مين أكتر خط عيوبه؟", "مين متأخر عن هدفه؟"]
    };
  }

  function answerLineDefects(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    const rows = k.lines.filter(l => l.defectRate !== null && l.qty > 0).sort((a, b) => b.defectRate - a.defectRate);
    if (!rows.length) return cannot(ctx, "عمود العيوب");
    const top = rows[0];
    const med = rows.length > 1 ? rows[rows.length - 1].defectRate : null;
    return {
      html: `أعلى نسبة عيوب على <b>${esc(top.key)}</b>: <b>${pct(top.defectRate)}</b> (${fmt(top.defects)} ${u} مرفوضة)${med !== null ? `، وأقلها على <b>${esc(rows[rows.length - 1].key)}</b> بـ<b>${pct(med)}</b>` : ""}. متوسط الشيت <b>${pct(k.defectRate)}</b>.`,
      calc: `${fmt(top.defects)} عيب ÷ ${fmt(top.qty)} ${u} = ${pct(top.defectRate)}`,
      chart: (box) => global.CH.hbars(box, {
        items: rows.slice(0, 6).map(l => ({ label: l.key, value: l.defectRate * 100, color: l.defectRate > 0.05 ? "#FF5C7A" : l.defectRate > 0.03 ? "#FFB020" : "#37D67A" })),
        format: v => (Math.round(v * 10) / 10) + "%"
      }),
      subject: { kind: "line", key: top.key },
      next: "اسأل «وليه؟» عشان تشوف أكتر نوع عيب على الخط ده",
      chips: ["وليه؟", "إيه أكتر نوع عيب؟", "مين متأخر عن هدفه؟"]
    };
  }

  function answerDefectTypes(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    if (!k.defectTypes.length) return cannot(ctx, "عمود نوع العيب");
    const top = k.defectTypes[0];
    const share = k.defects ? top.defects / k.defects : null;
    return {
      html: `أكتر نوع عيب <b>${esc(top.key)}</b> بـ<b>${fmt(top.defects)} ${u}</b>${share !== null ? ` — ${pct(share)} من إجمالي العيوب (${fmt(k.defects)})` : ""}.`,
      calc: `${fmt(top.defects)} ÷ ${fmt(k.defects)} = ${pct(share)}`,
      chart: (box) => global.CH.hbars(box, {
        items: k.defectTypes.slice(0, 7).map((d, i) => ({ label: d.key, value: d.defects, color: global.CH.PALETTE[i % global.CH.PALETTE.length] })),
        format: v => fmt(v)
      }),
      subject: { kind: "defect", key: top.key },
      next: "لو عايز تعرف النوع ده جاي من أنهي خط، اسأل: «فين بيتعمل؟»",
      chips: ["فين بيتعمل؟", "مين أكتر خط عيوبه؟", "أي موديل بيعمل عيوب أكتر؟"]
    };
  }

  function answerWhereDefect(ctx, subject) {
    const k = ctx.k, u = unitOf(ctx);
    const type = subject && subject.kind === "defect" ? subject.key : (k.defectTypes[0] && k.defectTypes[0].key);
    if (!type) return cannot(ctx, "عمود نوع العيب");
    const rows = ctx.records.filter(r => r.defectType === type);
    const byLine = DA.groupBy(rows, r => r.line, {}).filter(g => g.defects > 0).sort((a, b) => b.defects - a.defects);
    const byStyle = DA.groupBy(rows, r => r.style, {}).filter(g => g.defects > 0).sort((a, b) => b.defects - a.defects);
    if (!byLine.length) return cannot(ctx, "عمود الخط/القسم");
    return {
      html: `نوع العيب <b>${esc(type)}</b> أكتر ما بيتعمل على <b>${esc(byLine[0].key)}</b> (${fmt(byLine[0].defects)} ${u})${byStyle.length ? `، وأكتر موديل فيه <b>${esc(byStyle[0].key)}</b> (${fmt(byStyle[0].defects)} ${u})` : ""}.`,
      calc: `عدد العيوب المسجلة من النوع ده على كل خط، من ${fmt(rows.length)} سطر`,
      chart: (box) => global.CH.hbars(box, {
        items: byLine.slice(0, 6).map((l, i) => ({ label: l.key, value: l.defects, color: global.CH.PALETTE[i % global.CH.PALETTE.length] })),
        format: v => fmt(v)
      }),
      subject: { kind: "line", key: byLine[0].key },
      next: "دوّر على السبب في نفس الخط: القماش، الباتش، أو الماكينة — اسأل «وليه؟»",
      chips: ["وليه؟", "إيه أكتر نوع عيب؟", "مين أكتر خط عيوبه؟"]
    };
  }

  function answerModelDefects(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    const rows = k.styles.filter(s => s.defectRate !== null && s.qty > k.qty * 0.03).sort((a, b) => b.defectRate - a.defectRate);
    if (!rows.length) return cannot(ctx, k.has.defects ? "موديلات فيها عيوب" : "عمود العيوب");
    const top = rows[0];
    return {
      html: `أكتر موديل بيعمل عيوب <b>${esc(top.key)}</b>: <b>${pct(top.defectRate)}</b> من إنتاجه (${fmt(top.defects)} ${u} من ${fmt(top.qty)})، ومتوسط الشيت <b>${pct(k.defectRate)}</b>.`,
      calc: `${fmt(top.defects)} ÷ ${fmt(top.qty)} = ${pct(top.defectRate)}`,
      chart: (box) => global.CH.hbars(box, {
        items: rows.slice(0, 6).map(s => ({ label: s.key, value: s.defectRate * 100, color: s.defectRate > k.defectRate * 1.3 ? "#FF5C7A" : "#FFB020" })),
        format: v => (Math.round(v * 10) / 10) + "%"
      }),
      subject: { kind: "style", key: top.key },
      next: "افتح سجل عيوب الموديل ده: نوع العيب هو اللي هيقولك السبب",
      chips: ["وليه؟", "إيه أكتر نوع عيب؟", "مين أفضل موديل؟"]
    };
  }

  function answerBestModel(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    if (!k.styles.length) return cannot(ctx, "عمود الموديل");
    const best = k.styles[0];
    return {
      html: `أكتر موديل إنتاجًا <b>${esc(best.key)}</b> بـ<b>${fmt(best.qty)} ${u}</b> (${pct(best.qty / k.qty)} من الإجمالي)، من إجمالي <b>${k.styles.length}</b> موديل في الفترة.`,
      calc: `${fmt(best.qty)} ÷ ${fmt(k.qty)} = ${pct(best.qty / k.qty)}`,
      chart: (box) => global.CH.hbars(box, {
        items: k.styles.slice(0, 6).map((s, i) => ({ label: s.key, value: s.qty, color: i === 0 ? "#37D67A" : global.CH.PALETTE[i % global.CH.PALETTE.length] })),
        format: v => fmt(v)
      }),
      subject: { kind: "style", key: best.key },
      next: "قارن مكسبه بعيوبه — اسأل: «أي موديل بيعمل عيوب أكتر؟»",
      chips: ["أي موديل بيعمل عيوب أكتر؟", "مين أفضل خط؟", "إيه أكتر لون؟"]
    };
  }

  function answerBehindTarget(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    if (!k.has.target) return cannot(ctx, "عمود المستهدف/الهدف");
    const rows = k.lines.filter(l => l.achievement !== null && l.achievement < 1)
      .map(l => ({ l, gap: l.target - l.qty })).sort((a, b) => b.gap - a.gap);
    if (!rows.length) {
      return {
        html: `كل الخطوط وصلت لهدفها أو عدّته في الفترة دي. أقل إنجاز هو <b>${esc(k.lines.slice().sort((a, b) => (a.achievement || 0) - (b.achievement || 0))[0].key)}</b> بـ<b>${pct(Math.min(...k.lines.map(l => l.achievement || 1)))}</b>.`,
        calc: `إجمالي المنتج ${fmt(k.qty)} مقابل مستهدف ${fmt(k.target)}`,
        chart: (box) => global.CH.hbars(box, { items: k.lines.map(l => ({ label: l.key, value: (l.achievement || 0) * 100, color: "#37D67A" })), format: v => Math.round(v) + "%" }),
        subject: { kind: "period" },
        next: "لو الهدف نفسه مش واقعي، راجعه مع الإدارة — الأرقام جوه الشيت",
        chips: ["إيه إجمالي الإنتاج؟", "مين أفضل خط؟", "قارن بالفترة اللي فاتت"]
      };
    }
    const top = rows[0];
    const totalGap = rows.reduce((s, x) => s + x.gap, 0);
    return {
      html: `أكتر خط متأخر عن هدفه <b>${esc(top.l.key)}</b>: ناقص <b>${fmt(top.gap)} ${u}</b> — عمل <b>${fmt(top.l.qty)}</b> من <b>${fmt(top.l.target)}</b> (${pct(top.l.achievement)}).<br>إجمالي الفجوة على كل الخطوط <b>${fmt(totalGap)} ${u}</b>.`,
      calc: `${fmt(top.l.target)} − ${fmt(top.l.qty)} = ${fmt(top.gap)} ${u}`,
      chart: (box) => global.CH.hbars(box, {
        items: rows.slice(0, 6).map(x => ({ label: x.l.key, value: x.l.achievement * 100, color: x.l.achievement < 0.85 ? "#FF5C7A" : "#FFB020" })),
        format: v => Math.round(v) + "%"
      }),
      subject: { kind: "line", key: top.l.key },
      next: "سبب التأخر غالبًا في الوردية: توقف أو نقص أفراد — اسأل «وليه؟»",
      chips: ["وليه؟", "مين أكتر خط بيقف؟", "إيه إجمالي الإنتاج؟"]
    };
  }

  function answerDowntime(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    if (!k.has.downtime) return cannot(ctx, "عمود وقت التوقف");
    const rows = k.lines.filter(l => l.downtime).sort((a, b) => b.downtime - a.downtime);
    if (!rows.length) return { html: "مفيش ساعات توقف مسجّلة في الفترة دي.", calc: "مجموع عمود التوقف = 0", subject: { kind: "period" }, next: "لو التوقف بيحصل ومش مسجّل، ضيفه للشيت", chips: ["مين أفضل خط؟", "إيه إجمالي الإنتاج؟"] };
    const top = rows[0];
    const perDay = top.days ? top.downtime / top.days : 0;
    return {
      html: `أكتر خط بيقف <b>${esc(top.key)}</b>: <b>${fmt1(top.downtime)} ساعة</b> في الفترة (${fmt1(perDay)} ساعة/يوم). إجمالي التوقف على كل الخطوط <b>${fmt1(k.downtime)} ساعة</b>.`,
      calc: `${fmt1(top.downtime)} ÷ ${top.days} يوم = ${fmt1(perDay)} ساعة/يوم`,
      chart: (box) => global.CH.hbars(box, {
        items: rows.slice(0, 6).map((l, i) => ({ label: l.key, value: l.downtime, color: global.CH.PALETTE[i % global.CH.PALETTE.length] })),
        format: v => fmt1(v) + " س"
      }),
      subject: { kind: "line", key: top.key },
      next: "سجّل سبب كل توقف في عمود لوحده — التصنيف هو اللي يوريك التكرار",
      chips: ["وليه؟", "مين متأخر عن هدفه؟", "مين أكتر خط عيوبه؟"]
    };
  }

  function answerWhy(ctx, subject) {
    const k = ctx.k, u = unitOf(ctx);

    /* a specific line */
    if (subject && subject.kind === "line") {
      const l = lineByName(k, subject.key);
      if (!l) return cannot(ctx, "الخط المطلوب");
      const lineRows = rowsOf(ctx, r => r.line === subject.key);
      const types = DA.groupBy(lineRows.filter(r => r.defectType), r => r.defectType, {}).sort((a, b) => b.defects - a.defects);
      const daily = DA.dailySeries(lineRows);
      let trend = "";
      if (daily.length >= 4) {
        const half = Math.floor(daily.length / 2);
        const a = daily.slice(0, half).reduce((s, d) => s + d.qty, 0);
        const b = daily.slice(daily.length - half).reduce((s, d) => s + d.qty, 0);
        if (a > 0) {
          const g = (b - a) / a;
          trend = ` وإنتاجه ${g >= 0 ? "زاد" : "قل"} <b>${pct(Math.abs(g))}</b> في نص الفترة الأخير.`;
        }
      }
      const bits = [];
      if (l.defectRate !== null) bits.push(`نسبة عيوبه <b>${pct(l.defectRate)}</b>${k.defectRate !== null ? ` مقابل <b>${pct(k.defectRate)}</b> للشيت` : ""}`);
      if (types.length) bits.push(`أكتر عيب عليه <b>${esc(types[0].key)}</b> (${fmt(types[0].defects)} ${u})`);
      if (l.downtime) bits.push(`توقفه <b>${fmt1(l.downtime)} ساعة</b>${l.days ? ` (${fmt1(l.downtime / l.days)} ساعة/يوم)` : ""}`);
      if (l.achievement !== null) bits.push(`إنجازه <b>${pct(l.achievement)}</b> من هدفه`);
      return {
        html: `<b>${esc(l.key)}</b>: ${bits.join("، ")}.${trend}`,
        calc: `من ${fmt(lineRows.length)} سطر مسجّل على الخط ده في الفترة`,
        chart: (box) => {
          if (daily.length) {
            global.CH.lineChart(box, { labels: daily.map(d => KP.shortDate(d.date)), series: [{ name: "الإنتاج اليومي", color: "#22D3B8", values: daily.map(d => d.qty) }], height: 180 });
          } else if (types.length) {
            global.CH.hbars(box, { items: types.slice(0, 5).map((t, i) => ({ label: t.key, value: t.defects, color: global.CH.PALETTE[i] })), format: v => fmt(v) });
          }
        },
        subject: { kind: "line", key: l.key },
        next: "أول إجراء: راجع نوع العيب الأغلب على الخط ده قبل أي حاجة تانية",
        chips: ["فين بيتعمل؟", "مين أكتر خط بيقف؟", "مين أفضل خط؟"]
      };
    }

    /* a model */
    if (subject && subject.kind === "style") {
      const st = styleByName(k, subject.key);
      if (!st) return cannot(ctx, "الموديل المطلوب");
      const rows = rowsOf(ctx, r => r.style === subject.key);
      const types = DA.groupBy(rows.filter(r => r.defectType), r => r.defectType, {}).sort((a, b) => b.defects - a.defects);
      const byLine = DA.groupBy(rows, r => r.line, {}).sort((a, b) => b.qty - a.qty);
      return {
        html: `الموديل <b>${esc(st.key)}</b>: إنتاجه <b>${fmt(st.qty)} ${u}</b>${st.defectRate !== null ? `، وعيوبه <b>${pct(st.defectRate)}</b>` : ""}${types.length ? `، وأكتر عيب فيه <b>${esc(types[0].key)}</b>` : ""}${byLine.length ? `، وأكتر خط بيعمله <b>${esc(byLine[0].key)}</b>` : ""}.`,
        calc: `من ${fmt(rows.length)} سطر للموديل ده`,
        chart: (box) => global.CH.hbars(box, { items: byLine.slice(0, 5).map((l, i) => ({ label: l.key, value: l.qty, color: global.CH.PALETTE[i] })), format: v => fmt(v) }),
        subject: { kind: "style", key: st.key },
        next: "قارن الباتش والقماش المستخدم مع موديلات أقل عيوبًا",
        chips: ["أي موديل بيعمل عيوب أكتر؟", "مين أكتر خط عيوبه؟", "إيه إجمالي الإنتاج؟"]
      };
    }

    /* a defect type */
    if (subject && subject.kind === "defect") return answerWhereDefect(ctx, subject);

    /* general: why did output move */
    return answerWhyMoved(ctx);
  }

  function answerWhyMoved(ctx) {
    const k = ctx.k, u = unitOf(ctx), p = ctx.prevK;
    if (!p || !p.qty) {
      if (!k.daily.length) return cannot(ctx, "عمود التاريخ");
      return {
        html: `مفيش فترة سابقة أقارن بيها، فمش هقدر أقولك الإنتاج نزل ولا طلع. اللي عندي: <b>${fmt(k.qty)} ${u}</b> على <b>${fmt(k.activeDays)} يوم</b>.`,
        calc: `مفيش سطور قبل ${KP.arDate(k.firstDate)}`,
        chart: (box) => global.CH.lineChart(box, { labels: k.daily.map(d => KP.shortDate(d.date)), series: [{ name: "الإنتاج اليومي", color: "#22D3B8", values: k.daily.map(d => d.qty) }], height: 180 }),
        subject: { kind: "period" },
        next: "اختار فترة أطول أو ارفع شيت فيه شهرين عشان المقارنة تبقى ممكنة",
        chips: ["إيه إجمالي الإنتاج؟", "مين أفضل خط؟", "إيه أكتر نوع عيب؟"]
      };
    }
    const g = (k.qty - p.qty) / p.qty;
    const diffs = k.lines.map(l => {
      const pl = (p.lines || []).find(x => x.key === l.key);
      return { key: l.key, diff: l.qty - (pl ? pl.qty : 0) };
    }).sort((a, b) => a.diff - b.diff);
    const worst = diffs[0], best = diffs[diffs.length - 1];
    const bits = [];
    if (worst && worst.diff < 0) bits.push(`أكتر خط نزل <b>${esc(worst.key)}</b> بـ<b>${fmt(Math.abs(worst.diff))} ${u}</b>`);
    if (best && best.diff > 0) bits.push(`وأكتر خط زاد <b>${esc(best.key)}</b> بـ<b>${fmt(best.diff)} ${u}</b>`);
    if (k.defectRate !== null && p.defectRate !== null) bits.push(`نسبة العيوب ${k.defectRate >= p.defectRate ? "زادت" : "قلت"} من <b>${pct(p.defectRate)}</b> لـ<b>${pct(k.defectRate)}</b>`);
    if (k.downtime !== null && p.downtime !== null) bits.push(`التوقف ${k.downtime >= p.downtime ? "زاد" : "قل"} من <b>${fmt1(p.downtime)}</b> لـ<b>${fmt1(k.downtime)}</b> ساعة`);
    return {
      html: `${g >= 0 ? `الإنتاج <b>ما نزلش</b> — زاد <b>${pct(Math.abs(g))}</b> عن الفترة اللي فاتت` : `الإنتاج قل <b>${pct(Math.abs(g))}</b> عن الفترة اللي فاتت`} (${fmt(p.qty)} → ${fmt(k.qty)} ${u}). ${bits.join("، ")}.`,
      calc: `(${fmt(k.qty)} − ${fmt(p.qty)}) ÷ ${fmt(p.qty)} = ${pct(g)}`,
      chart: (box) => global.CH.hbars(box, {
        items: diffs.slice(0, 5).map(d => ({ label: d.key, value: Math.abs(d.diff), color: d.diff < 0 ? "#FF5C7A" : "#37D67A" })),
        format: v => fmt(v) + " " + u
      }),
      subject: worst && worst.diff < 0 ? { kind: "line", key: worst.key } : { kind: "period" },
      next: worst && worst.diff < 0 ? `ابدأ بـ${worst.key}: اسأل «وليه؟»` : "الأرقام مستقرة — راجع أسبوعيًا",
      chips: ["وليه؟", "مين متأخر عن هدفه؟", "قارن بالفترة اللي فاتت"]
    };
  }

  function answerSummary(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    const bits = [];
    bits.push(`إجمالي ${ctx.type === "sales" ? "المبيعات" : "الإنتاج"} <b>${k.sales !== null && ctx.type === "sales" ? egp(k.sales) : fmt(k.qty) + " " + u}</b>`);
    if (k.activeDays) bits.push(`على <b>${fmt(k.activeDays)} يوم</b>`);
    if (k.avgPerDay) bits.push(`بمتوسط <b>${fmt(k.avgPerDay)} ${u}/يوم</b>`);
    if (k.defectRate !== null) bits.push(`نسبة العيوب <b>${pct(k.defectRate)}</b>`);
    if (k.achievement !== null) bits.push(`الإنجاز <b>${pct(k.achievement)}</b> من المستهدف`);
    if (k.downtime !== null) bits.push(`توقف <b>${fmt1(k.downtime)} ساعة</b>`);
    if (k.lines.length) bits.push(`أفضل خط <b>${esc(k.lines[0].key)}</b> وأضعف خط <b>${esc(k.lines[k.lines.length - 1].key)}</b>`);
    return {
      html: bits.join("، ") + ".",
      calc: `${fmt(k.rows)} سطر في الفترة المختارة${k.firstDate ? ` (${KP.arDate(k.firstDate)} → ${KP.arDate(k.lastDate)})` : ""}`,
      chart: (box) => {
        if (k.daily.length) global.CH.lineChart(box, { labels: k.daily.map(d => KP.shortDate(d.date)), series: [{ name: "الإنتاج اليومي", color: "#22D3B8", values: k.daily.map(d => d.qty) }], height: 180 });
        else global.CH.hbars(box, { items: k.lines.slice(0, 5).map((l, i) => ({ label: l.key, value: l.qty, color: global.CH.PALETTE[i] })), format: v => fmt(v) });
      },
      subject: { kind: "period" },
      next: "أول حاجة تستحق نظرة: «مين متأخر عن هدفه؟»",
      chips: ["مين متأخر عن هدفه؟", "مين أكتر خط عيوبه؟", "إيه أكتر نوع عيب؟"]
    };
  }

  function answerComparison(ctx) {
    const k = ctx.k, p = ctx.prevK, u = unitOf(ctx);
    if (!p) return cannot(ctx, "فترة سابقة للمقارنة");
    const rows = [];
    if (k.qty !== null && p.qty) rows.push({ label: "الإنتاج", cur: fmt(k.qty) + " " + u, prev: fmt(p.qty) + " " + u, g: (k.qty - p.qty) / p.qty });
    if (k.defectRate !== null && p.defectRate !== null) rows.push({ label: "نسبة العيوب", cur: pct(k.defectRate), prev: pct(p.defectRate), g: (k.defectRate - p.defectRate) / (p.defectRate || 1) });
    if (k.achievement !== null && p.achievement !== null) rows.push({ label: "الإنجاز", cur: pct(k.achievement), prev: pct(p.achievement), g: (k.achievement - p.achievement) / (p.achievement || 1) });
    if (k.downtime !== null && p.downtime !== null) rows.push({ label: "التوقف", cur: fmt1(k.downtime) + " س", prev: fmt1(p.downtime) + " س", g: (k.downtime - p.downtime) / (p.downtime || 1) });
    return {
      html: rows.map(r => `${r.label}: <b>${r.cur}</b> مقابل <b>${r.prev}</b> (${r.g >= 0 ? "▲" : "▼"} ${pct(Math.abs(r.g))})`).join("<br>"),
      calc: `مقارنة بنفس المدة: ${KP.arDate(ctx.prevRange ? ctx.prevRange.from : k.firstDate)} → ${KP.arDate(ctx.prevRange ? ctx.prevRange.to : k.lastDate)}`,
      chart: (box) => global.CH.barsChart(box, {
        labels: ["الإنتاج", "العيوب %", "الإنجاز %"],
        series: [
          { name: "الفترة الحالية", color: "#22D3B8", values: [k.qty, (k.defectRate || 0) * 100, (k.achievement || 0) * 100] },
          { name: "الفترة السابقة", color: "#4CC9F0", values: [p.qty, (p.defectRate || 0) * 100, (p.achievement || 0) * 100], soft: true }
        ], height: 200
      }),
      subject: { kind: "period" },
      next: "لو الإنتاج نزل، اسأل «ليه الإنتاج نزل؟» — هيقولك أنهي خط نزل",
      chips: ["ليه الإنتاج نزل؟", "مين أفضل خط؟", "مين متأخر عن هدفه؟"]
    };
  }

  function answerColors(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    if (!k.colors.length) return cannot(ctx, "عمود اللون");
    const top = k.colors[0];
    return {
      html: `أكتر لون إنتاجًا <b>${esc(top.key)}</b> بـ<b>${fmt(top.qty)} ${u}</b> (${pct(top.qty / k.qty)})، وفيه <b>${k.colors.length}</b> لون في الفترة دي.`,
      calc: `${fmt(top.qty)} ÷ ${fmt(k.qty)} = ${pct(top.qty / k.qty)}`,
      chart: (box) => global.CH.donut(box, { items: k.colors.slice(0, 6).map((c, i) => ({ label: c.key, value: c.qty, color: global.CH.PALETTE[i] })), centerLabel: "إجمالي" }),
      subject: { kind: "color", key: top.key },
      next: "قارن عيوب اللون ده بمتوسط الشيت — اسأل «أي لون فيه عيوب أكتر؟»",
      chips: ["أي لون فيه عيوب أكتر؟", "مين أفضل خط؟", "إيه أكتر نوع عيب؟"]
    };
  }

  function answerColorDefects(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    if (!k.has.defects) return cannot(ctx, "عمود العيوب");
    const rows = k.colors.filter(c => c.defectRate !== null && c.qty > 0).sort((a, b) => b.defectRate - a.defectRate);
    if (!rows.length) return cannot(ctx, "عمود العيوب");
    return {
      html: `أعلى نسبة عيوب على اللون <b>${esc(rows[0].key)}</b>: <b>${pct(rows[0].defectRate)}</b> (${fmt(rows[0].defects)} ${u})، ومتوسط الشيت <b>${pct(k.defectRate)}</b>.`,
      calc: `${fmt(rows[0].defects)} ÷ ${fmt(rows[0].qty)} = ${pct(rows[0].defectRate)}`,
      chart: (box) => global.CH.hbars(box, { items: rows.slice(0, 6).map(c => ({ label: c.key, value: c.defectRate * 100, color: c.defectRate > k.defectRate * 1.3 ? "#FF5C7A" : "#FFB020" })), format: v => (Math.round(v * 10) / 10) + "%" }),
      subject: { kind: "color", key: rows[0].key },
      next: "لو اللون ده مربوط بباتش قماش واحد، راجع الباتش قبل الوردية",
      chips: ["إيه أكتر نوع عيب؟", "مين أكتر خط عيوبه؟", "مين متأخر عن هدفه؟"]
    };
  }

  function answerShift(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    if (!k.shifts.length) return cannot(ctx, "عمود الوردية");
    const s = k.shifts;
    return {
      html: s.length === 1 ? `الشيت فيه وردية واحدة بس: <b>${esc(s[0].key)}</b> بـ<b>${fmt(s[0].qty)} ${u}</b>.` :
        `أعلى وردية إنتاجًا <b>${esc(s[0].key)}</b> بـ<b>${fmt(s[0].qty)} ${u}</b>، وأقلها <b>${esc(s[s.length - 1].key)}</b> بـ<b>${fmt(s[s.length - 1].qty)} ${u}</b> — فرق <b>${fmt(s[0].qty - s[s.length - 1].qty)} ${u}</b>.`,
      calc: `مجموع الإنتاج لكل وردية من ${fmt(k.rows)} سطر`,
      chart: (box) => global.CH.hbars(box, { items: s.map((x, i) => ({ label: x.key, value: x.qty, color: global.CH.PALETTE[i] })), format: v => fmt(v) }),
      subject: { kind: "shift", key: s[0].key },
      next: "لو الفرق كبير، قارن عدد الأفراد وتوقف الماكينات بين الورديتين",
      chips: ["مين أكتر خط بيقف؟", "مين أفضل خط؟", "إيه إجمالي الإنتاج؟"]
    };
  }

  function answerDay(ctx, best) {
    const k = ctx.k, u = unitOf(ctx);
    if (!k.daily.length) return cannot(ctx, "عمود التاريخ");
    const sorted = k.daily.slice().sort((a, b) => best ? b.qty - a.qty : a.qty - b.qty);
    const d = sorted[0];
    return {
      html: `${best ? "أفضل" : "أضعف"} يوم كان <b>${KP.arDate(d.date)}</b> بـ<b>${fmt(d.qty)} ${u}</b>${k.avgPerDay ? `، ومتوسط اليوم <b>${fmt(k.avgPerDay)} ${u}</b>` : ""}.`,
      calc: `من ${k.daily.length} يوم مسجّل في الفترة`,
      chart: (box) => global.CH.lineChart(box, { labels: k.daily.map(x => KP.shortDate(x.date)), series: [{ name: "الإنتاج اليومي", color: "#22D3B8", values: k.daily.map(x => x.qty) }], height: 180 }),
      subject: { kind: "period" },
      next: "قارن اليوم ده بأيام الأسبوع نفسه — التوقف أو غياب الأفراد بيبانوا كده",
      chips: ["ليه الإنتاج نزل؟", "مين أكتر خط بيقف؟", "إيه إجمالي الإنتاج؟"]
    };
  }

  function answerTargetSource(ctx) {
    const k = ctx.k;
    if (!k.has.target) {
      return {
        html: `مفيش عمود مستهدف في الشيت، فمفيش نسبة إنجاز. لو ضفت عمود «المستهدف» أو «الهدف» هحسبها فورًا — ومش بحسبها من الأرقام نفسها عشان متبقاش رقم مخترع.`,
        calc: `الأعمدة اللي شفتها: ${(ctx.headers || []).slice(0, 12).map(esc).join("، ")}`,
        subject: { kind: "period" },
        next: "ضيف عمود الهدف للشيت وارفعه تاني، أو حدد العمود يدويًا من تبويب «البيانات»",
        chips: ["إيه الناقص في الشيت؟", "إيه إجمالي الإنتاج؟", "مين أفضل خط؟"]
      };
    }
    return {
      html: `نسبة الإنجاز محسوبة من عمود <b>«${esc(ctx.targetCol || "المستهدف")}»</b> في شيتك: مجموع الهدف <b>${fmt(k.target)}</b> مقابل المنتج <b>${fmt(k.qty)}</b> = <b>${pct(k.achievement)}</b>. مش محسوبة من البيانات نفسها.`,
      calc: `${fmt(k.qty)} ÷ ${fmt(k.target)} = ${pct(k.achievement)}`,
      subject: { kind: "period" },
      next: "لو العمود ده مش هدف حقيقي، شيله من التبويب «البيانات» وهختفي الرقم بدل ما يضلل",
      chips: ["مين متأخر عن هدفه؟", "إيه إجمالي الإنتاج؟", "إيه الناقص في الشيت؟"]
    };
  }

  function answerMissing(ctx) {
    const k = ctx.k;
    const missing = [];
    if (!k.has.dates) missing.push("التاريخ");
    if (!k.has.defects) missing.push("العيوب / المرفوض");
    if (!k.has.defectType) missing.push("نوع العيب");
    if (!k.has.target) missing.push("المستهدف");
    if (!k.has.downtime) missing.push("وقت التوقف");
    if (!k.has.line) missing.push("الخط / القسم");
    if (!k.has.style) missing.push("الموديل");
    if (!missing.length) {
      return {
        html: `كل الأعمدة المهمة موجودة: تاريخ، خط، موديل، لون، كمية، عيوب، نوع عيب، توقف، مستهدف.`,
        calc: `اتقرأ ${Object.keys(ctx.mapping || {}).length} عمود من الشيت`,
        subject: { kind: "period" },
        next: "لو عندك عمود مش متقرأ، غيّره من تبويب «البيانات»",
        chips: ["إيه إجمالي الإنتاج؟", "مين أفضل خط؟", "مين متأخر عن هدفه؟"]
      };
    }
    return {
      html: `الأعمدة الناقصة: <b>${missing.map(esc).join("، ")}</b>. المؤشرات المرتبطة بيها مش محسوبة، ومش بحطها صفر.`,
      calc: `الأعمدة المتقرأة: ${Object.keys(ctx.mapping || {}).length}`,
      subject: { kind: "period" },
      next: "أهم واحد فيهم هو اللي بيفتح تحليل كامل: العيوب، أو المستهدف، أو التوقف",
      chips: ["مين أفضل خط؟", "إيه إجمالي الإنتاج؟", "إيه أكتر نوع عيب؟"]
    };
  }

  function answerSalesBranch(ctx) {
    const k = ctx.k;
    if (!k.branches.length) return cannot(ctx, "عمود الفرع");
    const b = k.branches;
    return {
      html: `أقوى فرع <b>${esc(b[0].key)}</b>${b[0].sales ? ` بـ<b>${egp(b[0].sales)}</b>` : ` بـ<b>${fmt(b[0].qty)}</b>`}، وأضعف فرع <b>${esc(b[b.length - 1].key)}</b>${b[b.length - 1].sales ? ` بـ<b>${egp(b[b.length - 1].sales)}</b>` : ""}.`,
      calc: `مجموع المبيعات لكل فرع`,
      chart: (box) => global.CH.hbars(box, { items: b.map((x, i) => ({ label: x.key, value: x.sales || x.qty, color: global.CH.PALETTE[i] })), format: v => fmt(v) }),
      subject: { kind: "branch", key: b[0].key },
      next: "قارن التشكيلة والأسعار بين أقوى وأضعف فرع",
      chips: ["إيه إجمالي المبيعات؟", "إيه أعلى منتج؟", "إيه الهامش؟"]
    };
  }

  function answerSalesProduct(ctx) {
    const k = ctx.k;
    if (!k.products.length) return cannot(ctx, "عمود المنتج");
    const p = k.products;
    return {
      html: `أعلى منتج <b>${esc(p[0].key)}</b>${p[0].sales ? ` بـ<b>${egp(p[0].sales)}</b>` : ""}، وبعده <b>${esc(p[1] ? p[1].key : "—")}</b>.`,
      calc: `مجموع المبيعات لكل منتج`,
      chart: (box) => global.CH.hbars(box, { items: p.slice(0, 6).map((x, i) => ({ label: x.key, value: x.sales || x.qty, color: global.CH.PALETTE[i] })), format: v => fmt(v) }),
      subject: { kind: "product", key: p[0].key },
      next: "راجع هامش المنتج الأعلى قبل ما تزوّد مخزونه",
      chips: ["إيه الهامش؟", "إيه إجمالي المبيعات؟", "مين أفضل فرع؟"]
    };
  }

  function answerMargin(ctx) {
    const k = ctx.k;
    if (k.margin === null) return cannot(ctx, "عمود التكلفة");
    return {
      html: `الهامش <b>${pct(k.margin)}</b> — مبيعات <b>${egp(k.sales)}</b> وتكلفة <b>${egp(k.cost)}</b>، يعني ربح <b>${egp(k.grossProfit)}</b>.`,
      calc: `(${fmt(k.sales)} − ${fmt(k.cost)}) ÷ ${fmt(k.sales)} = ${pct(k.margin)}`,
      chart: (box) => global.CH.donut(box, { items: [{ label: "تكلفة", value: k.cost, color: "#FF5C7A" }, { label: "ربح", value: k.grossProfit, color: "#37D67A" }], centerLabel: "المبيعات" }),
      subject: { kind: "period" },
      next: "راجع الأصناف اللي هامشها تحت ١٥٪ — هي اللي بتسحب المتوسط لتحت",
      chips: ["إيه أعلى منتج؟", "إيه إجمالي المبيعات؟", "مين أفضل فرع؟"]
    };
  }

  function cannot(ctx, missingColumn) {
    return {
      html: `الإجابة دي محتاجة <b>${esc(missingColumn)}</b> في الشيت، والعمود ده مش موجود. مش هخمّن رقم من غير عمود.`,
      calc: "الأعمدة المتقرأة: " + Object.keys(ctx.mapping || {}).map(k2 => DA.FIELD_BY_KEY[k2] ? DA.FIELD_BY_KEY[k2].label : k2).join("، "),
      subject: { kind: "period" },
      next: "ضيف العمود للشيت وارفعه تاني — أو حدده من تبويب «البيانات» لو موجود باسم تاني",
      chips: ["إيه الناقص في الشيت؟", "إيه إجمالي الإنتاج؟", "مين أفضل خط؟"]
    };
  }

  function unknown(ctx) {
    const k = ctx.k;
    return {
      html: `السؤال ده مش من الأعمدة اللي في الشيت، فمش هجاوب عليه بتخمين. اللي أقدر أجاوبه من بياناتك: أفضل وأضعف خط، أعلى عيوب، أنواع العيوب، الموديلات، التوقف، المتأخر عن الهدف، الألوان، الورديات، والمقارنة بالفترة اللي فاتت.`,
      calc: `الأعمدة المتاحة: ${Object.keys(ctx.mapping || {}).map(x => DA.FIELD_BY_KEY[x] ? DA.FIELD_BY_KEY[x].label : x).slice(0, 10).join("، ")}`,
      subject: { kind: "period" },
      next: "اسأل مثلًا: «مين أكتر خط عيوبه؟» أو «ليه الإنتاج نزل؟»",
      chips: ["مين أكتر خط عيوبه؟", "مين متأخر عن هدفه؟", "ليه الإنتاج نزل؟"]
    };
  }


  /* ---------- busiest line & fabric ---------- */
  function runHours(l) { return Math.max(0, (l.days || 0) * 8 - (l.downtime || 0)); }

  function answerBusiestLine(ctx) {
    const k = ctx.k, u = unitOf(ctx);
    if (!k.lines.length) return cannot(ctx, "عمود الخط/القسم");
    const byQty = k.lines.slice().sort((a, b) => b.qty - a.qty);
    const byHours = k.lines.slice().sort((a, b) => runHours(b) - runHours(a));
    const q1 = byQty[0], h1 = byHours[0];
    const same = q1.key === h1.key;
    let html = `بالقطع أكتر خط شغّال <b>${esc(q1.key)}</b>: <b>${fmt(q1.qty)} ${u}</b> (${pct(q1.qty / k.qty)} من الإنتاج). `;
    html += `بساعات التشغيل <b>${esc(h1.key)}</b>: <b>${fmt1(runHours(h1))} ساعة</b> على ${h1.days} يوم. `;
    if (!same) {
      html += `الخطان مختلفان لأن <b>${esc(q1.key)}</b> بيعمل قطع أكتر في وقت أقل، و<b>${esc(h1.key)}</b> ساعاته أطول${h1.downtime ? ` رغم توقفه ${fmt1(h1.downtime)} ساعة` : ""}. `;
    }
    html += `<span style="color:var(--muted)">ساعات التشغيل محسوبة كـ${h1.days} يوم × ٨ ساعات − وقت التوقف، لأن الشيت مفيهوش عمود ساعات تشغيل.</span>`;
    return {
      html,
      calc: byQty.slice(0, 4).map(l => `${l.key}: ${fmt(l.qty)} ${u} · ${fmt1(runHours(l))} س`).join(" — "),
      chart: (box) => global.CH.hbars(box, {
        items: byHours.slice(0, 6).map((l, i) => ({ label: l.key, value: runHours(l), color: i === 0 ? "#4CC9F0" : global.CH.PALETTE[i % global.CH.PALETTE.length] })),
        format: v => fmt1(v) + " س"
      }),
      subject: { kind: "line", key: q1.key },
      next: `لو عايز تعرف ${esc(q1.key)} بيعمل إيه في الوقت ده، اسأل «وليه؟»`,
      chips: ["وليه؟", "مين أكتر قماش شغال؟", "مين متأخر عن هدفه؟"]
    };
  }

  function answerFabric(ctx) {
    const k = ctx.k;
    if (!k.has.fabric) return cannot(ctx, "عمود نوع القماش");
    const usesMeters = k.has.fabricUsed && k.totalMeters > 0;
    const sorted = k.fabrics.slice().sort((a, b) => (usesMeters ? b.meters - a.meters : b.qty - a.qty));
    const top = sorted[0];
    if (!top) return cannot(ctx, "عمود نوع القماش");
    const total = usesMeters ? k.totalMeters : k.qty;
    const val = usesMeters ? top.meters : top.qty;
    let html;
    if (usesMeters) {
      html = `أكتر قماش مستخدم <b>${esc(top.key)}</b>: <b>${fmt(val)} متر</b> من إجمالي <b>${fmt(total)} متر</b> مصروفة (${pct(val / total)}). `;
      if (top.actualPerPiece && top.stdPerPiece) {
        const d = (top.actualPerPiece - top.stdPerPiece) / top.stdPerPiece;
        html += `الاستهلاك الفعلي <b>${top.actualPerPiece.toFixed(2)} متر/قطعة</b> مقابل قياسي <b>${top.stdPerPiece.toFixed(2)}</b> — ${d >= 0 ? "زيادة" : "توفير"} <b>${pct(Math.abs(d))}</b>.`;
      }
    } else {
      html = `أكتر قماش <b>${esc(top.key)}</b>: <b>${fmt(val)} قطعة</b> من إجمالي <b>${fmt(total)}</b>. `;
      html += `<span style="color:var(--warn)">الشيت فيه عمود نوع القماش بس مفيهوش متر قماش مصروف، فالأرقام دي <b>قطع</b> مش أمتار — مش استهلاك قماش حقيقي.</span>`;
    }
    return {
      html,
      calc: sorted.slice(0, 4).map(f => `${f.key}: ${usesMeters ? fmt(f.meters) + " م" : fmt(f.qty) + " قطعة"}`).join(" — "),
      chart: (box) => global.CH.hbars(box, {
        items: sorted.slice(0, 6).map((f, i) => ({ label: f.key, value: usesMeters ? f.meters : f.qty, color: global.CH.PALETTE[i % global.CH.PALETTE.length] })),
        format: v => usesMeters ? fmt(v) + " م" : fmt(v)
      }),
      subject: { kind: "fabric", key: top.key },
      next: usesMeters && k.fabricWaste !== null
        ? `إجمالي الفاقد على كل الأقمشة ${pct(k.fabricWaste)} — اسأل «القماش بيضيع قد إيه؟»`
        : "ضيف عمود «متر القماش المصروف» للشيت وأقدر أجاوب بالأمتار وبالفاقد",
      chips: ["القماش بيضيع قد إيه؟", "مين أكتر خط شغال؟", "أي موديل بيعمل عيوب أكتر؟"]
    };
  }


  function answerFabricStock(ctx) {
    const inv = (ctx.inventory || []).filter(f => f.received !== null);
    if (!inv.length) return cannot(ctx, "ورقة مخزون الأقمشة (نوع القماش، الوحدة، الكمية المستلمة، المطلوب للأوردرات المفتوحة)");
    const q = norm(ctx.q || "");
    const named = inv.find(f => q.indexOf(DA.normalize(f.name)) !== -1 && DA.normalize(f.name).length > 2);
    if (named) {
      const unit = named.unit || "";
      if (named.short) {
        return {
          html: `<b>${esc(named.name)}</b>: الفاضل <b>${fmt(named.remaining)} ${unit}</b> من المستلم <b>${fmt(named.received)} ${unit}</b>، والأوردرات المفتوحة محتاجة <b>${fmt(named.required)} ${unit}</b> — <b style="color:#FF9AAE">ناقص ${fmt(Math.abs(named.gap))} ${unit}</b>${named.piecesAtRisk ? `، يعني حوالي <b>${fmt(named.piecesAtRisk)} قطعة</b> مش هتتعمل` : ""}.`,
          calc: `${fmt(named.received)} − ${fmt(named.used)} = ${fmt(named.remaining)} فاضل · ${fmt(named.remaining)} − ${fmt(named.required)} = ${fmt(Math.round(named.remaining) - Math.round(named.required))}`,
          chart: (box) => global.CH.hbars(box, {
            items: [
              { label: "المستلم", value: named.received, color: "#4CC9F0" },
              { label: "المستخدم", value: named.used, color: "#8FA1B3" },
              { label: "الفاضل", value: Math.max(0, named.remaining), color: "#FFB020" },
              { label: "مطلوب للأوردرات", value: named.required, color: "#FF5C7A" }
            ], format: v => fmt(v) + " " + unit
          }),
          subject: { kind: "fabric", key: named.name },
          next: "كلّم المورد النهاردة — النقص ده بيوقف خط " + named.name + " قبل ما الشهر يخلص",
          chips: ["إيه الأقمشة الناقصة؟", "مين أكتر قماش شغال؟", "مين متأخر عن هدفه؟"]
        };
      }
      return {
        html: `<b>${esc(named.name)}</b>: الفاضل <b>${fmt(named.remaining)} ${unit}</b>، والأوردرات المفتوحة محتاجة <b>${fmt(named.required)} ${unit}</b> — <b style="color:#7BE8AB">مكفي وفاضل ${fmt(named.gap)} ${unit}</b>.`,
        calc: `${fmt(named.received)} − ${fmt(named.used)} = ${fmt(named.remaining)} · ${fmt(named.remaining)} − ${fmt(named.required)} = ${fmt(Math.round(named.remaining) - Math.round(named.required))}`,
        chart: (box) => global.CH.hbars(box, {
          items: [
            { label: "المستلم", value: named.received, color: "#4CC9F0" },
            { label: "المستخدم", value: named.used, color: "#8FA1B3" },
            { label: "الفاضل", value: Math.max(0, named.remaining), color: "#37D67A" },
            { label: "مطلوب للأوردرات", value: named.required, color: "#FFB020" }
          ], format: v => fmt(v) + " " + unit
        }),
        subject: { kind: "fabric", key: named.name },
        next: "الفاضل ده ممكن يغطي أوردر جديد — راجعه مع التخطيط قبل ما تحجز قماش تاني",
        chips: ["إيه الأقمشة الناقصة؟", "مين أكتر قماش شغال؟", "القماش بيضيع قد إيه؟"]
      };
    }
    const shorts = inv.filter(f => f.short).sort((a, b) => a.gap - b.gap);
    const spares = inv.filter(f => !f.short);
    let html = "";
    if (shorts.length) {
      html += `<b style="color:#FF9AAE">أقمشة ناقصة عن الأوردرات المفتوحة:</b><br>` + shorts.map(f => `${esc(f.name)}: ناقص <b>${fmt(Math.abs(f.gap))} ${f.unit || ""}</b> (فاضل ${fmt(f.remaining)} من ${fmt(f.required)})`).join("<br>");
    } else {
      html += `كل الأقمشة مكفية أوردراتها المفتوحة.`;
    }
    if (spares.length) html += `<br><br><b style="color:#7BE8AB">مكفي وفاضل:</b> ` + spares.map(f => `${esc(f.name)} (${fmt(f.gap)} ${f.unit || ""})`).join("، ");
    return {
      html,
      calc: `المستخدم من الشيت كله · المخزون والمطلوب من ورقة المخزون`,
      chart: (box) => global.CH.hbars(box, {
        items: inv.slice().sort((a, b) => a.gap - b.gap).slice(0, 7).map(f => ({ label: f.name, value: Math.abs(f.gap), color: f.short ? "#FF5C7A" : "#37D67A" })),
        format: v => fmt(v)
      }),
      subject: { kind: "fabric", key: shorts.length ? shorts[0].name : null },
      next: shorts.length ? `ابدأ بـ${esc(shorts[0].name)}: كلّم المورد قبل ما الخط يقف` : "راجع الاستهلاك لكل قطعة — الفاقد بيبان من الفرق بين المصروف والقياسي",
      chips: ["القماش بيضيع قد إيه؟", "مين أكتر قماش شغال؟", "مين متأخر عن هدفه؟"]
    };
  }

  function answerFabricWaste(ctx) {
    const w = ctx.waste;
    if (!w) return cannot(ctx, "أعمدة هدر القماش");
    if (!w.available) return cannot(ctx, w.missing && w.missing.length ? w.missing.join("، ") : "أعمدة هدر القماش");
    const t = w.totals;
    const us = t.unitList || [];
    const lines = w.byLine.filter(l => l.valuePct !== null && l.issuedValue > 0);
    const best = lines.slice().sort((a, b) => a.valuePct - b.valuePct)[0];
    const worst = lines.slice().sort((a, b) => b.money - a.money)[0];
    const demo = !!ctx.isDemo;
    const phys = us.map(u => `<b>${fmt(u.waste)} ${u.unit}</b> من ${fmt(u.issued)} ${u.unit} (${pct(u.pct)})`).join(" + ");
    let html = `هدر القماش ${phys} — يعني <b>${egp(t.money)}</b>، نسبة <b>${pct(t.valuePct)}</b> من قيمة القماش المصروف. `;
    if (worst) html += `أكبر خسارة على <b>${esc(worst.key)}</b>: <b>${egp(worst.money)}</b> (${pct(worst.valuePct)} من قيمة قماشه)`;
    if (best && best !== worst) html += `، وأقل خط <b>${esc(best.key)}</b> بـ${pct(best.valuePct)}.`;
    const mixed = w.byLine.filter(l => l.naiveValuePct !== null && l.naiveValuePct !== undefined).sort((a, b) => Math.abs(b.naiveValuePct - b.valuePct) - Math.abs(a.naiveValuePct - a.valuePct))[0];
    if (w.widthMixed && mixed) {
      html += `<br><br>${demo ? "<b>مثال من الشيت التجريبي:</b> " : "<b>تصحيح العرض:</b> "}${esc(mixed.key)} لو حسبناه على عرض 150 سم بس كان الهدر هيكلّف <b>${egp(mixed.naiveMoney)}</b>؛ بعد تصحيح عرض الرولات الفعلي بقى <b>${egp(mixed.money)}</b>.`;
    }
    if (demo) html += `<br><br><span style="color:#0E8C79">الأرقام دي من شيت العينة التجريبي، مش من مصنعك.</span>`;
    const calcParts = us.map(u => `${egp(u.money)} (هدر ${u.unit})`).join(" + ");
    return {
      html,
      calc: `${calcParts} = ${egp(t.money)} · ÷ ${egp(t.issuedValue)} قيمة القماش المصروف = ${pct(t.valuePct)}`,
      chart: (box) => global.CH.hbars(box, {
        items: lines.slice().sort((a, b) => b.money - a.money).slice(0, 6).map(l => ({ label: l.key, value: Math.round(l.money), color: l.valuePct > 0.05 ? "#FF5C7A" : "#FFB020" })),
        format: v => fmt(v) + " ج.م"
      }),
      subject: { kind: "line", key: worst ? worst.key : null },
      next: worst ? `ابدأ بـ${esc(worst.key)}: عرض الرول والماركر قبل القص` : "راجع الاستهلاك القياسي لكل مقاس — الماركر بيفرق",
      chips: ["مين أكتر قماش شغال؟", "إيه الأقمشة الناقصة؟", "مين أكتر خط عيوبه؟"]
    };
  }

  /* ---------- router ---------- */
  function ask(question, ctx) {
    const n = norm(question);
    ctx.q = question;
    const isSales = ctx.type === "sales";
    const prevSubject = ctx.lastSubject || null;
    const has = w => any(n, w);

    /* follow-ups that lean on the previous answer */
    if ((has(["وليه", "ليه", "ليش", "السبب", "سبب ايه"]) && n.trim().split(" ").length <= 4) || has(["وكمان", "وبعدين", "طب ليه"])) {
      return answerWhy(ctx, prevSubject);
    }
    if (has(["فين بيتعمل", "فين بيحصل", "بيتعمل فين"])) return answerWhereDefect(ctx, prevSubject);

    /* explicit questions */
    if (has(["افضل خط", "احسن خط", "اقوي خط", "افضل قسم", "افضل خط انتاج"])) return answerBestLine(ctx);
    if (has(["اضعف خط", "اسوا خط", "اقل خط", "اوحش خط"])) return answerWorstLine(ctx);
    if (has(["اكتر خط عيوب", "خط عيوبه", "عيوب الخطوط", "مين عيوبه"])) return answerLineDefects(ctx);
    if (has(["نوع العيب", "انواع العيوب", "اكتر عيب", "اكتر نوع عيب", "عيوب اكتر"])) return answerDefectTypes(ctx);
    if (has(["موديل", "ستايل"]) && has(["عيوب", "مرفوض", "هالك"])) return answerModelDefects(ctx);
    if (has(["افضل موديل", "اكتر موديل", "احسن موديل", "اعلي موديل"])) return answerBestModel(ctx);
    if (has(["متاخر", "مين مش واصل", "فجوه"])) return answerBehindTarget(ctx);
    if (has(["هدف", "مستهدف", "تارجت"])) {
      if (has(["منين", "فين", "ازاي", "مصدر", "جاي"])) return answerTargetSource(ctx);
      return answerBehindTarget(ctx);
    }
    if (has(["توقف", "داون تايم", "بيوقف"])) return answerDowntime(ctx);

    const asksFabric = has(["قماش", "خامه", "الخامه", "فابريك", "اقمشه"]);
    const asksWaste = has(["ضيع", "بيضيع", "فاقد", "هالك القماش", "استهلاك القماش", "هدر", "الهدر"]);
    const asksBusiest = has(["اكتر خط شغال", "اكتر لاين", "اكتر خط بيشتغل", "اكتر خط شغل", "مين شغال اكتر", "اكتر خط انتاج", "اكتر خط انتاجا", "اكتر خط بشتغل"]);
    const asksStock = has(["ناقص قماش", "الاقمشه الناقصه", "اقمشه ناقصه", "فاضل منه كام", "فاضل قماش", "الجيرسي فاضل", "مخزون", "الاوردرات الجايه", "الاوردرات المفتوحه", "كام فاضل"]);
    if (asksStock) return answerFabricStock(ctx);
    if (asksWaste) return answerFabricWaste(ctx);
    if (asksFabric && asksWaste) return answerFabricWaste(ctx);
    if (asksFabric && asksBusiest) {
      const a = answerBusiestLine(ctx), b = answerFabric(ctx);
      return {
        html: a.html + "<br><br>" + b.html,
        calc: a.calc + " · " + b.calc,
        chart: b.chart,
        subject: b.subject,
        next: a.next,
        chips: ["القماش بيضيع قد إيه؟", "مين متأخر عن هدفه؟", "مين أكتر خط عيوبه؟"]
      };
    }
    if (asksFabric) return answerFabric(ctx);
    if (asksBusiest) return answerBusiestLine(ctx);
    if (has(["ليه الانتاج نزل", "ليه نزل", "ليه قل", "الانتاج نزل", "الانتاج قل", "سبب النزول", "ليه بيقل"])) return answerWhyMoved(ctx);
    if (has(["قارن", "مقارنه", "الفتره اللي فاتت", "الفتره السابقه"])) return answerComparison(ctx);
    if (has(["ناقص", "مش موجود", "مفقود", "مش متقرا"])) return answerMissing(ctx);
    if (has(["ورديه", "شيفت"])) return answerShift(ctx);
    if (has(["لون", "الوان"])) {
      if (has(["عيوب", "مرفوض"])) return answerColorDefects(ctx);
      return answerColors(ctx);
    }
    if (has(["افضل يوم", "احسن يوم", "اعلي يوم"])) return answerDay(ctx, true);
    if (has(["اسوا يوم", "اضعف يوم", "اقل يوم"])) return answerDay(ctx, false);

    if (isSales) {
      if (has(["فرع", "محل", "متجر"])) return answerSalesBranch(ctx);
      if (has(["منتج", "صنف"])) return answerSalesProduct(ctx);
      if (has(["هامش", "ربح"])) return answerMargin(ctx);
      if (has(["مبيعات", "اجمالي", "ملخص", "الوضع"])) return answerSummary(ctx);
    } else {
      if (has(["اجمالي", "ملخص", "الوضع", "الانتاج كله", "كل الانتاج", "احصائيات"])) return answerSummary(ctx);
    }

    /* a bare name of a line or model in the question */
    const k = ctx.k;
    const lineHit = k.lines.find(l => n.indexOf(DA.normalize(l.key)) !== -1 && DA.normalize(l.key).length > 2);
    if (lineHit) return answerWhy(ctx, { kind: "line", key: lineHit.key });
    const styleHit = k.styles.find(s => n.indexOf(DA.normalize(s.key)) !== -1 && DA.normalize(s.key).length > 2);
    if (styleHit) return answerWhy(ctx, { kind: "style", key: styleHit.key });

    /* reuse the last subject when the question is about "it" */
    if (prevSubject && has(["هو", "ده", "بتاعه", "عنه"]) && n.trim().split(" ").length <= 5) return answerWhy(ctx, prevSubject);

    return unknown(ctx);
  }

  function starters(ctx) {
    const k = ctx.k;
    const qs = [];
    if (ctx.type === "sales") {
      qs.push("مين أفضل فرع؟", "إيه أعلى منتج؟", "إيه الهامش؟");
      if (k.has.dates) qs.push("ليه المبيعات نزلت؟");
      return qs;
    }
    qs.push("مين أفضل خط؟", "مين متأخر عن هدفه؟", "مين أكتر خط شغال؟");
    if (k.has.fabric) qs.push("مين أكتر قماش شغال؟");
    if (k.has.fabric) qs.push("إيه الأقمشة الناقصة؟");
    qs.push("هدر القماش قد إيه؟");
    if (k.has.defects) qs.push("مين أكتر خط عيوبه؟");
    if (k.has.defectType) qs.push("إيه أكتر نوع عيب؟");
    if (k.has.dates) qs.push("ليه الإنتاج نزل؟");
    if (k.has.downtime) qs.push("مين أكتر خط بيقف؟");
    return qs.slice(0, 8);
  }

  global.AS = { ask, starters };
})(window);
