// Mirage dashboard. Vanilla JS + hand-rolled SVG, no dependencies.
const $ = (id) => document.getElementById(id);
const tooltip = $("tooltip");

const fmtUsd = (n) => {
  if (n === null || n === undefined || Number.isNaN(n)) return "n/a";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(0)}k`;
  return `$${n.toFixed(0)}`;
};
const fmtZ = (z) => (z >= 0 ? "+" : "") + z.toFixed(2);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const showTip = (ev, html) => {
  tooltip.innerHTML = html;
  tooltip.style.display = "block";
  const pad = 12;
  const w = tooltip.offsetWidth, h = tooltip.offsetHeight;
  let x = ev.clientX + pad, y = ev.clientY + pad;
  if (x + w > innerWidth - 8) x = ev.clientX - w - pad;
  if (y + h > innerHeight - 8) y = ev.clientY - h - pad;
  tooltip.style.left = `${x}px`;
  tooltip.style.top = `${y}px`;
};
const hideTip = () => (tooltip.style.display = "none");

const tipHtml = (t) =>
  `<strong>${esc(t.symbol)}</strong> · ${esc(t.name)}<br>` +
  `mirage score ${fmtZ(t.mirageScore)} (${esc(t.class)})<br>` +
  `attention z ${fmtZ(t.attentionZ)} · flow z ${fmtZ(t.flowZ)}<br>` +
  `liquidity ${fmtUsd(t.liquidityUsd)} · 24h vol ${fmtUsd(t.volume24hUsd)}` +
  (t.altRank ? `<br>AltRank ${t.altRank}` + (t.altRank7dAgo ? ` (was ${t.altRank7dAgo})` : "") : "") +
  (t.volumeBaselineDays !== null && t.volumeBaselineDays < 7
    ? `<br>young pool: flow window ${t.volumeBaselineDays}d, not 7d`
    : "");

const attachTips = (el, t) => {
  el.addEventListener("mousemove", (ev) => showTip(ev, tipHtml(t)));
  el.addEventListener("mouseleave", hideTip);
};

const svgEl = (tag, attrs) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

// --- quadrant scatter ------------------------------------------------------
const renderScatter = (tokens) => {
  const W = 1000, H = 520, m = { t: 24, r: 24, b: 40, l: 48 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;

  const span = Math.max(
    2.2,
    ...tokens.map((t) => Math.max(Math.abs(t.attentionZ), Math.abs(t.flowZ))),
  ) * 1.12;
  const sx = (z) => m.l + ((z + span) / (2 * span)) * iw;
  const sy = (z) => m.t + ((span - z) / (2 * span)) * ih;

  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Scatter of attention z-score against flow z-score; the table below holds the same data" });

  // hairline grid at integer z, axes at zero
  for (let z = Math.ceil(-span); z <= span; z++) {
    if (z === 0) continue;
    svg.append(svgEl("line", { x1: sx(z), y1: m.t, x2: sx(z), y2: m.t + ih, stroke: "var(--grid)", "stroke-width": 1 }));
    svg.append(svgEl("line", { x1: m.l, y1: sy(z), x2: m.l + iw, y2: sy(z), stroke: "var(--grid)", "stroke-width": 1 }));
    const tx = svgEl("text", { x: sx(z), y: m.t + ih + 16, "text-anchor": "middle", fill: "var(--text-muted)" });
    tx.textContent = fmtZ(z).replace(".00", "");
    svg.append(tx);
    const ty = svgEl("text", { x: m.l - 8, y: sy(z) + 4, "text-anchor": "end", fill: "var(--text-muted)" });
    ty.textContent = fmtZ(z).replace(".00", "");
    svg.append(ty);
  }
  svg.append(svgEl("line", { x1: sx(0), y1: m.t, x2: sx(0), y2: m.t + ih, stroke: "var(--axis)", "stroke-width": 1.5 }));
  svg.append(svgEl("line", { x1: m.l, y1: sy(0), x2: m.l + iw, y2: sy(0), stroke: "var(--axis)", "stroke-width": 1.5 }));

  // quadrant captions (muted, uppercase)
  const caption = (x, y, anchor, lines) => {
    const g = svgEl("text", { x, y, "text-anchor": anchor, fill: "var(--text-muted)", "font-size": 11, style: "letter-spacing:0.08em" });
    lines.forEach((line, i) => {
      const ts = svgEl("tspan", { x, dy: i === 0 ? 0 : 14 });
      ts.textContent = line;
      g.append(ts);
    });
    svg.append(g);
  };
  caption(m.l + 10, m.t + 16, "start", ["MIRAGE", "hype, no money"]);
  caption(m.l + iw - 10, m.t + 16, "end", ["ALIGNED", "real rally"]);
  caption(m.l + 10, m.t + ih - 22, "start", ["FADING"]);
  caption(m.l + iw - 10, m.t + ih - 22, "end", ["ACCUMULATION", "money, no hype"]);

  // axis titles
  const xt = svgEl("text", { x: m.l + iw / 2, y: H - 8, "text-anchor": "middle", fill: "var(--text-secondary)" });
  xt.textContent = "money flow z (CoinGecko onchain volume + liquidity, 7d)";
  svg.append(xt);
  const yt = svgEl("text", { x: 14, y: m.t + ih / 2, "text-anchor": "middle", fill: "var(--text-secondary)", transform: `rotate(-90 14 ${m.t + ih / 2})` });
  yt.textContent = "attention z (LunarCrush social, 7d)";
  svg.append(yt);

  // points: single series, surface ring so overlaps stay legible
  const labeled = [...tokens].sort((a, b) => Math.abs(b.mirageScore) - Math.abs(a.mirageScore)).slice(0, 6);
  for (const t of tokens) {
    const r = Math.max(5, Math.min(11, 3 + Math.log10(Math.max(10, t.volume24hUsd)) * 1.1));
    const dot = svgEl("circle", {
      cx: sx(t.flowZ), cy: sy(t.attentionZ), r,
      fill: "var(--point)", stroke: "var(--surface-1)", "stroke-width": 2,
    });
    attachTips(dot, t);
    svg.append(dot);
  }
  for (const t of labeled) {
    const anchor = t.flowZ > span * 0.55 ? "end" : "start";
    const dx = anchor === "end" ? -10 : 10;
    const lb = svgEl("text", { x: sx(t.flowZ) + dx, y: sy(t.attentionZ) + 4, "text-anchor": anchor, fill: "var(--text-primary)", "font-weight": 600 });
    lb.textContent = t.symbol;
    svg.append(lb);
  }

  $("scatter-card").append(svg);
};

// --- diverging bars ---------------------------------------------------------
const renderBars = (tokens) => {
  const rows = [...tokens].sort((a, b) => Math.abs(b.mirageScore) - Math.abs(a.mirageScore)).slice(0, 10);
  const W = 1000, rowH = 30, m = { t: 26, r: 70, b: 8, l: 70 };
  const H = m.t + rows.length * rowH + m.b;
  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.mirageScore)));
  const cx = m.l + (W - m.l - m.r) / 2;
  const scale = (W - m.l - m.r) / 2 / (maxAbs * 1.08);

  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Mirage scores as diverging bars; the table below holds the same data" });

  const legend = svgEl("text", { x: cx, y: 14, "text-anchor": "middle", fill: "var(--text-muted)", "font-size": 11, style: "letter-spacing:0.06em" });
  const lSpanA = svgEl("tspan", { fill: "var(--pole-accum)", "font-weight": 600 });
  lSpanA.textContent = "← money, no hype";
  const lSpanMid = svgEl("tspan", {});
  lSpanMid.textContent = "   ·   ";
  const lSpanM = svgEl("tspan", { fill: "var(--pole-mirage)", "font-weight": 600 });
  lSpanM.textContent = "hype, no money →";
  legend.append(lSpanA, lSpanMid, lSpanM);
  svg.append(legend);

  svg.append(svgEl("line", { x1: cx, y1: m.t - 4, x2: cx, y2: H - m.b, stroke: "var(--axis)", "stroke-width": 1.5 }));

  rows.forEach((t, i) => {
    const y = m.t + i * rowH + 5;
    const w = Math.abs(t.mirageScore) * scale;
    const positive = t.mirageScore >= 0;
    const bar = svgEl("rect", {
      x: positive ? cx : cx - w, y, width: Math.max(w, 1), height: rowH - 12,
      rx: 4, fill: positive ? "var(--pole-mirage)" : "var(--pole-accum)",
      stroke: "var(--surface-1)", "stroke-width": 2,
    });
    attachTips(bar, t);
    svg.append(bar);

    const sym = svgEl("text", { x: positive ? cx - 8 : cx + 8, y: y + 13, "text-anchor": positive ? "end" : "start", fill: "var(--text-primary)", "font-weight": 600 });
    sym.textContent = t.symbol;
    svg.append(sym);

    const val = svgEl("text", { x: positive ? cx + w + 8 : cx - w - 8, y: y + 13, "text-anchor": positive ? "start" : "end", fill: "var(--text-secondary)" });
    val.textContent = fmtZ(t.mirageScore);
    svg.append(val);
  });

  $("bars-card").append(svg);
};

// --- weekly note (tiny markdown subset: #, ##, -, **, links, hr) -----------
const renderNote = (md) => {
  const inline = (s) =>
    esc(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>');
  const html = md
    .split("\n")
    .map((line) => {
      if (line.startsWith("# ")) return `<h1>${inline(line.slice(2))}</h1>`;
      if (line.startsWith("## ")) return `<h2>${inline(line.slice(3))}</h2>`;
      if (line.startsWith("- ")) return `<li>${inline(line.slice(2))}</li>`;
      if (line.trim() === "---") return "<hr>";
      if (line.trim() === "") return "";
      return `<p>${inline(line)}</p>`;
    })
    .join("\n")
    .replace(/(<li>[\s\S]*?<\/li>)(?!\n<li>)/g, "<ul>$1</ul>")
    .replace(/<\/li>\n<li>/g, "</li><li>");
  $("note").innerHTML = html;
};

// --- table ------------------------------------------------------------------
const renderTable = (tokens) => {
  const head = `<thead><tr>
    <th>token</th><th>class</th><th>mirage score</th><th>attention z</th><th>flow z</th>
    <th>liquidity</th><th>24h volume</th><th>AltRank</th><th>price</th></tr></thead>`;
  const body = tokens
    .map(
      (t) => `<tr>
      <td class="sym">${esc(t.symbol)}</td><td>${esc(t.class)}</td>
      <td>${t.class === "newborn" ? "n/a" : fmtZ(t.mirageScore)}</td>
      <td>${t.class === "newborn" ? "n/a" : fmtZ(t.attentionZ)}</td>
      <td>${t.class === "newborn" ? "n/a" : fmtZ(t.flowZ)}</td>
      <td>${fmtUsd(t.liquidityUsd)}</td><td>${fmtUsd(t.volume24hUsd)}</td>
      <td>${t.altRank ?? "n/a"}</td><td>$${t.priceUsd < 0.01 ? t.priceUsd.toPrecision(2) : t.priceUsd.toFixed(2)}</td></tr>`,
    )
    .join("");
  $("table").innerHTML = head + `<tbody>${body}</tbody>`;
};

// --- boot -------------------------------------------------------------------
const main = async () => {
  const res = await fetch("./data.json");
  if (!res.ok) {
    $("meta").textContent = "data.json not found: run `npm run refresh` (or refresh:sample) first";
    return;
  }
  const data = await res.json();
  const when = new Date(data.generatedAt);
  $("meta").textContent =
    `${data.tokens.length} of the top ${data.universeSize} Solana tokens by onchain volume have social coverage · ` +
    `${data.dropped.length} dropped in the join · updated ${when.toUTCString()}`;

  const counts = { mirage: 0, accumulation: 0, aligned: 0, fading: 0, neutral: 0, newborn: 0 };
  for (const t of data.tokens) counts[t.class] = (counts[t.class] ?? 0) + 1;
  $("tiles").innerHTML = [
    ["mirage", "hype, no money"],
    ["accumulation", "money, no hype"],
    ["aligned", "moving together"],
    ["fading", "both leaving"],
    ["neutral", "nothing unusual"],
    ["newborn", "too new to score"],
  ]
    .map(([k, l]) => `<div class="tile"><div class="n">${counts[k] ?? 0}</div><div class="l">${k} · ${l}</div></div>`)
    .join("");

  const scoreable = data.tokens.filter((t) => t.class !== "newborn");
  renderScatter(scoreable);
  renderBars(scoreable);
  renderNote(data.weeklyNote);
  renderTable(data.tokens);
};

main().catch((err) => {
  $("meta").textContent = `failed to load: ${err.message}`;
});
