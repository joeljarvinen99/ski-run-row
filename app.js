// Helsinki → Nuorgam -seuranta. Ei build-vaihetta: data luetaan tiedostoista data/config.json ja data/log.json.
(async function () {
  const R = 6371.0;
  const DAY = 86400000;
  const $ = (id) => document.getElementById(id);

  // ---------- apufunktiot ----------
  const fmt = (n, d = 1) => n.toLocaleString("fi-FI", { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtKm = (n, d = 1) => `${fmt(n, d)} km`;
  const parseDate = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const isoDate = (t) => new Date(t).toISOString().slice(0, 10);
  const fiDate = (t, year = false) => {
    const d = new Date(t);
    return `${d.getUTCDate()}.${d.getUTCMonth() + 1}.${year ? d.getUTCFullYear() : ""}`;
  };
  const daysBetween = (a, b) => Math.round((b - a) / DAY);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const helsinkiToday = () => {
    const q = new URLSearchParams(location.search).get("today"); // testausta varten: ?today=2027-01-15
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return parseDate(q);
    const s = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Helsinki" }).format(new Date());
    return parseDate(s);
  };
  const isoWeek = (t) => {
    const d = new Date(t);
    const day = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - day + 3);
    const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    return 1 + Math.round(((d - firstThu) / DAY - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  };
  const mondayOf = (t) => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;

  // Isoympyrä
  const rad = (x) => (x * Math.PI) / 180, deg = (x) => (x * 180) / Math.PI;
  const dist = (a, b) => {
    const [p1, p2] = [rad(a.lat), rad(b.lat)], dl = rad(b.lon - a.lon);
    const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const bearing = (a, b) => {
    const [p1, p2] = [rad(a.lat), rad(b.lat)], dl = rad(b.lon - a.lon);
    return Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl));
  };
  const interp = (a, b, f) => {
    const d = dist(a, b) / R;
    const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
    const [la1, lo1, la2, lo2] = [rad(a.lat), rad(a.lon), rad(b.lat), rad(b.lon)];
    const x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2);
    const y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2);
    const z = A * Math.sin(la1) + B * Math.sin(la2);
    return { lat: deg(Math.atan2(z, Math.hypot(x, y))), lon: deg(Math.atan2(y, x)) };
  };
  // Kuinka pitkälle reitillä (km) piste projisoituu
  const alongTrack = (a, b, p) => {
    const d13 = dist(a, p) / R;
    const xt = Math.asin(Math.sin(d13) * Math.sin(bearing(a, p) - bearing(a, b)));
    return Math.acos(Math.cos(d13) / Math.cos(xt)) * R;
  };

  // ---------- data ----------
  let cfg, log;
  try {
    const bust = `?v=${Date.now()}`;
    [cfg, log] = await Promise.all([
      fetch("data/config.json" + bust).then((r) => r.json()),
      fetch("data/log.json" + bust).then((r) => r.json()),
    ]);
  } catch (e) {
    document.querySelector("main").innerHTML = `<p class="card err">Datan lataus epäonnistui: ${esc(e.message)}</p>`;
    return;
  }

  const sports = Object.keys(cfg.sports);
  const goal = cfg.goalKm;
  const start = parseDate(cfg.startDate), end = parseDate(cfg.endDate);
  const totalDays = daysBetween(start, end) + 1;
  const perDay = goal / totalDays;
  const today = helsinkiToday();
  const dayIdx = Math.max(0, Math.min(totalDays, daysBetween(start, today) + 1)); // monesko päivä (tänään mukaan lukien)

  const entries = log
    .map((e) => ({ ...e, t: parseDate(e.date), km: sports.reduce((s, k) => s + (e[k] || 0), 0) / 1000 }))
    .sort((a, b) => a.t - b.t);
  const done = entries.reduce((s, e) => s + e.km, 0);
  const bySport = Object.fromEntries(sports.map((k) => [k, entries.reduce((s, e) => s + (e[k] || 0), 0) / 1000]));
  // Päivä, jolloin kumulatiivinen matka ylitti km-määrän
  const reachedOn = (km) => { let c = 0; for (const e of entries) { c += e.km; if (c >= km - 1e-9) return e.t; } return null; };
  const doneBy = (t) => entries.filter((e) => e.t <= t).reduce((s, e) => s + e.km, 0);

  // ---------- hero ----------
  const frac = Math.min(done / goal, 1);
  const targetToday = goal * (dayIdx / totalDays);
  $("kmDone").textContent = fmt(done);
  $("kmGoal").textContent = fmt(goal, 0);
  $("barFill").style.width = `${frac * 100}%`;
  $("barTarget").style.left = `${Math.min(targetToday / goal, 1) * 100}%`;
  $("pct").textContent = `${fmt(frac * 100)} % matkasta`;
  $("dayInfo").textContent = today < start ? `Alkaa ${fiDate(start, true)}` : today > end ? "Aika päättyi" : `Päivä ${dayIdx} / ${totalDays}`;
  $("sub").textContent = `${fmtKm(goal, 0)} linnuntietä juosten, hiihtäen ja soutaen · ${fiDate(start, true)}–${fiDate(end, true)}`;

  // ---------- tahti ----------
  const diff = done - targetToday;
  const loggedToday = entries.some((e) => e.t === today);
  const daysLeft = Math.max(0, totalDays - dayIdx + (loggedToday ? 0 : 1));
  const left = Math.max(0, goal - done);
  const need = daysLeft > 0 ? left / daysLeft : Infinity;
  const avg = dayIdx > 0 ? done / dayIdx : 0;
  const win = Math.min(14, dayIdx);
  const recentRate = win > 0 ? (done - doneBy(today - win * DAY)) / win : 0;

  const badge = $("statusBadge");
  if (done >= goal) {
    badge.textContent = "Maalissa!"; badge.className = "badge good";
    $("statusText").textContent = `Nuorgam saavutettu ${fiDate(reachedOn(goal), true)}.`;
  } else if (diff >= 0) {
    badge.textContent = `+${fmtKm(diff)}`; badge.className = "badge good";
    $("statusText").textContent = "Aikataulussa, tavoitetahtia edellä";
  } else {
    badge.textContent = `−${fmtKm(-diff)}`; badge.className = "badge bad";
    $("statusText").textContent = "Jäljessä tavoitetahdista";
  }
  $("sTarget").textContent = fmtKm(targetToday);
  $("sNeed").textContent = isFinite(need) ? `${fmt(need)} km/pv` : "–";
  $("sAvg").textContent = `${fmt(avg)} km/pv`;
  let etaTxt = "–", fine = `Tasainen tavoitetahti on ${fmt(perDay)} km/pv eli ${fmt(perDay * 7)} km/vko.`;
  if (done >= goal) etaTxt = "Valmis";
  else if (recentRate > 0) {
    const eta = today + Math.ceil(left / recentRate) * DAY;
    etaTxt = fiDate(eta, true);
    fine += ` Ennuste perustuu viimeisen ${win} päivän tahtiin (${fmt(recentRate)} km/pv).`;
    if (eta > end) fine += ` Ehtiäksesi tarvitset loppuajan ${fmt(need * 7)} km/vko.`;
  }
  $("sEta").textContent = etaTxt;
  $("sFine").textContent = fine;

  // ---------- etapit ----------
  const A = cfg.start, B = cfg.finish;
  const routeKm = dist(A, B);
  const stops = [
    ...cfg.waypoints.map((w) => ({ ...w, km: (alongTrack(A, B, w) / routeKm) * goal })),
    { ...B, km: goal },
  ].sort((a, b) => a.km - b.km);
  const nextStop = stops.find((s) => s.km > done);
  const prevStop = [...stops].reverse().find((s) => s.km <= done);
  $("stops").innerHTML = stops.map((s) => {
    const r = s.km <= done ? reachedOn(s.km) : null;
    const cls = r ? "done" : s === nextStop ? "next" : "";
    const side = r ? `✓ ${fiDate(r)}` : `${fmtKm(s.km - done)} jäljellä`;
    return `<li class="${cls}"><span class="dot"></span><span class="li-main"><b>${esc(s.name)}</b><small>${fmtKm(s.km, 0)}</small></span><span class="li-side">${side}</span></li>`;
  }).join("");

  $("where").innerHTML = done >= goal
    ? `Perillä Nuorgamissa! 🎉`
    : `${prevStop ? `Ohitettu viimeksi <b>${esc(prevStop.name)}</b>. ` : `Lähtö <b>${esc(A.name)}</b>. `}Seuraavana <b>${esc(nextStop.name)}</b>, matkaa ${fmtKm(nextStop.km - done)}.`;

  // ---------- välitavoitteet (kuukausien loput + maali) ----------
  const ms = [];
  for (let y = new Date(start).getUTCFullYear(), m = new Date(start).getUTCMonth(); ; m++) {
    const t = Date.UTC(y, m + 1, 0); // kuun viimeinen päivä
    if (t >= end) break;
    if (t > start) ms.push(t);
  }
  ms.push(end);
  let nextMsMarked = false;
  $("milestones").innerHTML = ms.map((t) => {
    const n = daysBetween(start, t) + 1;
    const km = Math.min(goal, goal * (n / totalDays));
    const r = reachedOn(km);
    let cls = "", side;
    if (r && r <= t) { cls = "done"; side = `✓ ${fiDate(r)}`; }
    else if (t < today) { cls = "missed"; side = `jäi vajaaksi<br>${fmtKm(km - doneBy(t))}`; }
    else {
      const dl = daysBetween(today, t) + (loggedToday ? 0 : 1);
      side = `${fmtKm(Math.max(0, km - done))} jäljellä<br>${fmt(Math.max(0, km - done) / Math.max(1, dl))} km/pv`;
      if (!nextMsMarked) { cls = "next"; nextMsMarked = true; }
    }
    const near = stops.reduce((a, s) => (Math.abs(s.km - km) < Math.abs(a.km - km) ? s : a));
    const label = t === end ? `${fmtKm(goal, 0)}` : `${fmtKm(km, 0)}`;
    return `<li class="${cls}"><span class="dot"></span><span class="li-main"><b>${fiDate(t, true)} mennessä ${label}</b><small>${t === end ? esc(B.name) : `lähin etappi: ${esc(near.name)}`}</small></span><span class="li-side">${side}</span></li>`;
  }).join("");

  // ---------- viikot ----------
  const weekTarget = perDay * 7;
  $("weekTarget").textContent = fmt(weekTarget);
  const weeks = [];
  for (let w = mondayOf(start); w <= Math.min(today, end); w += 7 * DAY) {
    const es = entries.filter((e) => e.t >= w && e.t < w + 7 * DAY);
    weeks.push({ w, total: es.reduce((s, e) => s + e.km, 0), parts: sports.map((k) => es.reduce((s, e) => s + (e[k] || 0), 0) / 1000) });
  }
  const maxW = Math.max(weekTarget * 1.25, ...weeks.map((x) => x.total));
  const wEl = $("weeks");
  const plotH = 150 - 18 - 20 - 16; // korkeus − padding − label − arvo
  wEl.innerHTML = weeks.map((x) => {
    const h = (x.total / maxW) * plotH;
    const segs = x.parts.map((p, i) => p > 0 ? `<span style="height:${(p / Math.max(x.total, 1e-9)) * 100}%;background:${cfg.sports[sports[i]].color}"></span>` : "").join("");
    return `<div class="wk"><span class="wk-val">${fmt(x.total, 0)}</span><div class="wk-bar" style="height:${Math.max(h, 2)}px">${segs}</div><span class="wk-lbl">${isoWeek(x.w)}</span></div>`;
  }).join("") + `<div class="wk-line" style="bottom:${20 + (weekTarget / maxW) * plotH}px"></div>`;

  // ---------- lajit ----------
  $("split").innerHTML = sports.map((k) => done > 0 ? `<span style="width:${(bySport[k] / done) * 100}%;background:${cfg.sports[k].color}"></span>` : "").join("");
  $("legend").innerHTML = sports.map((k) =>
    `<li><span class="sw" style="background:${cfg.sports[k].color}"></span>${cfg.sports[k].label} ${fmtKm(bySport[k])} <span style="color:var(--muted)">(${fmt(done ? (bySport[k] / done) * 100 : 0, 0)} %)</span></li>`
  ).join("");

  // ---------- kirjaukset ----------
  const feelColor = (f) => `hsl(${(f - 1) * 13}, 70%, 42%)`;
  const SHOW = 10;
  $("log").innerHTML = [...entries].reverse().map((e, i) => {
    const chips = sports.filter((k) => e[k]).map((k) => `<span class="chip" style="background:${cfg.sports[k].color}">${cfg.sports[k].label} ${fmt(e[k] / 1000, 2)} km</span>`).join("");
    const feel = e.fiilis != null ? `<span class="feel" style="color:${feelColor(e.fiilis)}">Fiilis ${e.fiilis}/10</span>` : "";
    return `<li${i >= SHOW ? ' hidden' : ''}><div class="log-head"><b>${fiDate(e.t, true)} · ${fmtKm(e.km, 2)}</b>${feel}</div><div class="chips">${chips}</div>${e.note ? `<p class="note">${esc(e.note)}</p>` : ""}</li>`;
  }).join("") || `<li>Ei vielä kirjauksia.</li>`;
  if (entries.length > SHOW) {
    const btn = $("showAll");
    btn.hidden = false;
    btn.textContent = `Näytä kaikki ${entries.length} kirjausta`;
    btn.onclick = () => { document.querySelectorAll("#log li[hidden]").forEach((li) => (li.hidden = false)); btn.hidden = true; };
  }

  // ---------- kartta ----------
  if (window.L) {
    const map = L.map("map", { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 12, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    const pts = (f0, f1, n = 80) => Array.from({ length: n + 1 }, (_, i) => { const p = interp(A, B, f0 + ((f1 - f0) * i) / n); return [p.lat, p.lon]; });
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#2563eb";
    const full = L.polyline(pts(0, 1), { color: "#64748b", weight: 3, dashArray: "6 8", opacity: 0.8 }).addTo(map);
    if (frac > 0) L.polyline(pts(0, frac), { color: accent, weight: 6, opacity: 0.95 }).addTo(map);
    stops.forEach((s) => {
      const reached = s.km <= done;
      L.circleMarker([s.lat, s.lon], { radius: s === B ? 7 : 5, color: reached ? "#15803d" : "#475569", fillColor: reached ? "#22c55e" : "#fff", fillOpacity: 1, weight: 2 })
        .bindTooltip(`${esc(s.name)} · ${fmtKm(s.km, 0)}`).addTo(map);
    });
    L.circleMarker([A.lat, A.lon], { radius: 6, color: "#475569", fillColor: "#475569", fillOpacity: 1 }).bindTooltip(A.name).addTo(map);
    const me = interp(A, B, frac);
    L.marker([me.lat, me.lon], { icon: L.divIcon({ className: "", html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }) })
      .bindPopup(`<b>Olet tässä</b><br>${fmtKm(done)} / ${fmtKm(goal, 0)}`).addTo(map);
    map.fitBounds(full.getBounds(), { padding: [20, 20] });
  }
})();
