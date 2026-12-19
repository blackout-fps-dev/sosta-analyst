/* ============================================================
   محلل البيانات — charts (hand-rolled SVG, no dependencies)
   ============================================================ */
(function (global) {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const PALETTE = ["#22D3B8", "#4CC9F0", "#FFB020", "#FF5C7A", "#A78BFA", "#37D67A", "#F472B6", "#60A5FA"];

  function el(tag, attrs, children) {
    const n = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    (children || []).forEach(c => n.appendChild(c));
    return n;
  }
  function txt(x, y, s, cls, anchor) {
    const t = el("text", { x, y, class: cls || "axis", "text-anchor": anchor || "middle" });
    t.textContent = s;
    return t;
  }
  function fmtNum(v) {
    if (v === null || v === undefined || !isFinite(v)) return "—";
    const a = Math.abs(v);
    if (a >= 1000000) return (v / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
    if (a >= 10000) return Math.round(v / 1000) + "K";
    if (a >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, "") + "K";
    return (Math.round(v * 10) / 10).toString();
  }
  function fmtInt(v) {
    if (v === null || v === undefined || !isFinite(v)) return "—";
    return Math.round(v).toLocaleString("en-US");
  }

  let tipEl = null;
  function showTip(evt, html) {
    if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "tooltip"; document.body.appendChild(tipEl); }
    tipEl.innerHTML = html;
    tipEl.hidden = false;
    const x = (evt.touches ? evt.touches[0].clientX : evt.clientX) || 0;
    const y = (evt.touches ? evt.touches[0].clientY : evt.clientY) || 0;
    const r = tipEl.getBoundingClientRect();
    let left = x - r.width / 2;
    left = Math.max(8, Math.min(window.innerWidth - r.width - 8, left));
    tipEl.style.left = left + "px";
    tipEl.style.top = Math.max(8, y - r.height - 14) + "px";
  }
  function hideTip() { if (tipEl) tipEl.hidden = true; }

  function widthOf(node) {
    const w = node.clientWidth || node.getBoundingClientRect().width;
    return Math.max(260, Math.round(w));
  }

  function clear(node) { node.innerHTML = ""; }
  function empty(node, msg) { clear(node); const d = document.createElement("div"); d.className = "empty"; d.textContent = msg; node.appendChild(d); }

  /* ---------------- line / area chart ---------------- */
  function lineChart(node, opt) {
    clear(node);
    const labels = opt.labels || [];
    const series = (opt.series || []).filter(s => s.values && s.values.length);
    if (!labels.length || !series.length) { empty(node, opt.emptyText || "مفيش بيانات كافية للرسم"); return; }
    const W = widthOf(node), H = opt.height || 210;
    const padR = 8, padL = 42, padT = 14, padB = 24;
    const iw = W - padL - padR, ih = H - padT - padB;
    let max = 0;
    series.forEach(s => s.values.forEach(v => { if (v > max) max = v; }));
    max = max || 1;
    const niceMax = niceCeil(max);
    const n = labels.length;
    const X = i => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
    const Y = v => padT + ih - (v / niceMax) * ih;

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });

    // grid + y labels
    for (let g = 0; g <= 4; g++) {
      const v = (niceMax / 4) * g, y = Y(v);
      svg.appendChild(el("line", { x1: padL, x2: W - padR, y1: y, y2: y, class: "grid-line" }));
      svg.appendChild(txt(padL - 7, y + 3.5, fmtNum(v), "axis", "end"));
    }

    series.forEach((s, si) => {
      const color = s.color || PALETTE[si % PALETTE.length];
      const pts = s.values.map((v, i) => [X(i), Y(v)]);
      if (s.area !== false) {
        const d = `M${pts[0][0]},${padT + ih} ` + pts.map(p => `L${p[0]},${p[1]}`).join(" ") + ` L${pts[pts.length - 1][0]},${padT + ih} Z`;
        const grad = el("linearGradient", { id: "g" + si + "-" + Math.random().toString(36).slice(2, 7), x1: 0, y1: 0, x2: 0, y2: 1 });
        grad.appendChild(el("stop", { offset: "0%", "stop-color": color, "stop-opacity": ".30" }));
        grad.appendChild(el("stop", { offset: "100%", "stop-color": color, "stop-opacity": "0" }));
        const defs = el("defs", {}, [grad]);
        svg.appendChild(defs);
        svg.appendChild(el("path", { d, fill: `url(#${grad.id})`, stroke: "none" }));
      }
      const d2 = pts.map((p, i) => (i ? "L" : "M") + p[0] + "," + p[1]).join(" ");
      svg.appendChild(el("path", { d: d2, fill: "none", stroke: color, "stroke-width": s.dash ? 1.8 : 2.4, "stroke-dasharray": s.dash || "none", "stroke-linejoin": "round", "stroke-linecap": "round", opacity: s.dash ? .75 : 1 }));
      if (n <= 40) {
        pts.forEach(p => svg.appendChild(el("circle", { cx: p[0], cy: p[1], r: 2.4, fill: color, opacity: .9 })));
      }
    });

    // x labels (sparse)
    const step = Math.max(1, Math.ceil(n / (W < 420 ? 5 : 8)));
    labels.forEach((lb, i) => {
      if (i % step !== 0 && i !== n - 1) return;
      svg.appendChild(txt(X(i), H - 7, lb, "axis", "middle"));
    });

    // hover columns
    labels.forEach((lb, i) => {
      const rect = el("rect", { x: X(i) - (iw / Math.max(1, n)) / 2, y: padT, width: Math.max(6, iw / Math.max(1, n)), height: ih, fill: "transparent", style: "cursor:pointer" });
      const html = `<b>${lb}</b><br>` + series.map((s, si) =>
        `<span style="color:${s.color || PALETTE[si % PALETTE.length]}">●</span> ${s.name}: ${fmtInt(s.values[i])}`
      ).join("<br>");
      rect.addEventListener("mousemove", e => showTip(e, html));
      rect.addEventListener("mouseleave", hideTip);
      rect.addEventListener("touchstart", e => showTip(e, html), { passive: true });
      rect.addEventListener("touchend", hideTip);
      svg.appendChild(rect);
    });

    node.appendChild(svg);
    if (series.length > 1) node.appendChild(legend(series));
  }

  function niceCeil(v) {
    if (v <= 0) return 1;
    const mag = Math.pow(10, Math.floor(Math.log10(v)));
    const norm = v / mag;
    const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    return step * mag;
  }

  /* ---------------- horizontal bars ---------------- */
  function hbars(node, opt) {
    clear(node);
    const items = (opt.items || []).filter(i => i.value !== null && i.value !== undefined);
    if (!items.length) { empty(node, opt.emptyText || "مفيش بيانات"); return; }
    const max = Math.max(...items.map(i => Math.abs(i.value))) || 1;
    const W = widthOf(node);
    const rowH = 34, padB = 6;
    const labelW = Math.min(150, Math.max(76, W * 0.32));
    const valueW = 58;
    const barRight = W - labelW - 6;
    const barMax = Math.max(24, barRight - valueW - 10);
    const H = items.length * rowH + padB;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` });
    items.forEach((it, i) => {
      const y = i * rowH;
      const color = it.color || PALETTE[i % PALETTE.length];
      const bw = Math.max(3, (Math.abs(it.value) / max) * barMax);
      const x = barRight - bw;
      const rect = el("rect", { x, y: y + 8, width: bw, height: rowH - 16, rx: 6, fill: color, opacity: .88, class: "bar" });
      const html = `<b>${it.label}</b><br>${opt.format ? opt.format(it.value) : fmtInt(it.value)}${it.sub ? "<br>" + it.sub : ""}`;
      rect.addEventListener("mousemove", e => showTip(e, html));
      rect.addEventListener("mouseleave", hideTip);
      rect.addEventListener("touchstart", e => showTip(e, html), { passive: true });
      rect.addEventListener("touchend", hideTip);
      if (opt.onClick) rect.addEventListener("click", () => opt.onClick(it));
      svg.appendChild(rect);

      let lbl = String(it.label);
      const maxChars = Math.floor(labelW / 6.4);
      if (lbl.length > maxChars) lbl = lbl.slice(0, Math.max(4, maxChars - 1)) + "…";
      const lt = txt(W - 4, y + rowH / 2 + 4, lbl, "lbl", "end");
      svg.appendChild(lt);
      svg.appendChild(txt(2, y + rowH / 2 + 4, opt.format ? opt.format(it.value) : fmtInt(it.value), "val", "start"));
    });
    node.appendChild(svg);
  }

  /* ---------------- vertical grouped bars ---------------- */
  function barsChart(node, opt) {
    clear(node);
    const labels = opt.labels || [];
    const series = (opt.series || []).filter(s => s.values && s.values.length);
    if (!labels.length || !series.length) { empty(node, opt.emptyText || "مفيش بيانات"); return; }
    const W = widthOf(node), H = opt.height || 220;
    const padL = 42, padR = 8, padT = 14, padB = 26;
    const iw = W - padL - padR, ih = H - padT - padB;
    let max = 0;
    series.forEach(s => s.values.forEach(v => { if (v > max) max = v; }));
    const niceMax = niceCeil(max || 1);
    const n = labels.length;
    const groupW = iw / n;
    const barW = Math.min(26, (groupW - 8) / series.length);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` });
    for (let g = 0; g <= 4; g++) {
      const v = (niceMax / 4) * g, y = padT + ih - (v / niceMax) * ih;
      svg.appendChild(el("line", { x1: padL, x2: W - padR, y1: y, y2: y, class: "grid-line" }));
      svg.appendChild(txt(padL - 7, y + 3.5, fmtNum(v), "axis", "end"));
    }
    labels.forEach((lb, i) => {
      const gx = padL + i * groupW + groupW / 2;
      series.forEach((s, si) => {
        const v = s.values[i] || 0;
        const h = (v / niceMax) * ih;
        const x = gx - (series.length * barW + (series.length - 1) * 3) / 2 + si * (barW + 3);
        const color = s.color || PALETTE[si % PALETTE.length];
        const r = el("rect", { x, y: padT + ih - h, width: barW, height: Math.max(1, h), rx: 4, fill: color, opacity: s.soft ? .45 : .9 });
        const html = `<b>${lb}</b><br>` + series.map((ss, ssi) => `<span style="color:${ss.color || PALETTE[ssi % PALETTE.length]}">●</span> ${ss.name}: ${fmtInt(ss.values[i] || 0)}`).join("<br>");
        r.addEventListener("mousemove", e => showTip(e, html));
        r.addEventListener("mouseleave", hideTip);
        r.addEventListener("touchstart", e => showTip(e, html), { passive: true });
        r.addEventListener("touchend", hideTip);
        svg.appendChild(r);
      });
      svg.appendChild(txt(gx, H - 8, lb, "axis", "middle"));
    });
    node.appendChild(svg);
    if (series.length > 1) node.appendChild(legend(series));
  }

  /* ---------------- donut ---------------- */
  function donut(node, opt) {
    clear(node);
    const items = (opt.items || []).filter(i => i.value > 0);
    if (!items.length) { empty(node, opt.emptyText || "مفيش بيانات"); return; }
    const total = items.reduce((s, i) => s + i.value, 0);
    const size = Math.min(190, widthOf(node));
    const R = size / 2, r = R * 0.62, cx = R, cy = R;
    const svg = el("svg", { viewBox: `0 0 ${size} ${size}`, style: `width:${size}px;max-width:100%` });
    let a0 = -Math.PI / 2;
    items.forEach((it, i) => {
      const a1 = a0 + (it.value / total) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (rad, ang) => [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)];
      const [x0, y0] = p(R, a0), [x1, y1] = p(R, a1), [x2, y2] = p(r, a1), [x3, y3] = p(r, a0);
      const color = it.color || PALETTE[i % PALETTE.length];
      const path = el("path", {
        d: `M${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${r},${r} 0 ${large} 0 ${x3},${y3} Z`,
        fill: color, opacity: .9, class: "bar"
      });
      const pct = ((it.value / total) * 100).toFixed(1);
      const html = `<b>${it.label}</b><br>${fmtInt(it.value)} · ${pct}%`;
      path.addEventListener("mousemove", e => showTip(e, html));
      path.addEventListener("mouseleave", hideTip);
      path.addEventListener("touchstart", e => showTip(e, html), { passive: true });
      path.addEventListener("touchend", hideTip);
      if (opt.onClick) path.addEventListener("click", () => opt.onClick(it));
      svg.appendChild(path);
      a0 = a1;
    });
    const t1 = el("text", { x: cx, y: cy - 2, "text-anchor": "middle", fill: "#E9F0F7", "font-size": 15, "font-weight": 800 });
    t1.textContent = fmtNum(total);
    const t2 = el("text", { x: cx, y: cy + 14, "text-anchor": "middle", fill: "#8FA1B3", "font-size": 9.5 });
    t2.textContent = opt.centerLabel || "الإجمالي";
    svg.appendChild(t1); svg.appendChild(t2);
    const wrap = document.createElement("div");
    wrap.style.display = "flex"; wrap.style.alignItems = "center"; wrap.style.gap = "14px"; wrap.style.flexWrap = "wrap";
    wrap.appendChild(svg);
    const lg = document.createElement("div");
    lg.style.flex = "1"; lg.style.minWidth = "130px";
    items.forEach((it, i) => {
      const row = document.createElement("div");
      row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;padding:3px 0;color:var(--muted)";
      const pct = ((it.value / total) * 100).toFixed(1);
      row.innerHTML = `<span style="display:flex;align-items:center;gap:6px"><i style="width:9px;height:9px;border-radius:3px;background:${it.color || PALETTE[i % PALETTE.length]};display:inline-block"></i>${it.label}</span><span style="color:var(--text);font-weight:700">${pct}%</span>`;
      lg.appendChild(row);
    });
    wrap.appendChild(lg);
    node.appendChild(wrap);
  }

  function legend(series) {
    const d = document.createElement("div");
    d.className = "legend";
    d.innerHTML = series.map((s, i) => `<span><i style="background:${s.color || PALETTE[i % PALETTE.length]}"></i>${s.name}</span>`).join("");
    return d;
  }

  global.CH = { lineChart, hbars, barsChart, donut, empty, fmtNum, fmtInt, PALETTE };
})(window);
