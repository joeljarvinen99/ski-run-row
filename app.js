// Helsinki → Nuorgam -seuranta. Ei build-vaihetta: data luetaan tiedostoista data/config.json ja data/log.json.
(async function () {
  const R = 6371.0;
  const DAY = 86400000;
  const ANIM_MS = 1800;
  // Puuttuva elementti (esim. välimuistissa vanha index.html) ei saa kaataa koko sivua
  const $ = (id) => document.getElementById(id) || document.createElement("div");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- apufunktiot ----------
  const fmt = (n, d = 1) => n.toLocaleString("fi-FI", { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtKm = (n, d = 1) => `${fmt(n, d)} km`;
  const parseDate = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const fiDate = (t, year = false) => { const d = new Date(t); return `${d.getUTCDate()}.${d.getUTCMonth() + 1}.${year ? d.getUTCFullYear() : ""}`; };
  const WEEKDAYS = ["su", "ma", "ti", "ke", "to", "pe", "la"];
  const MONTHS = ["tammi", "helmi", "maalis", "huhti", "touko", "kesä", "heinä", "elo", "syys", "loka", "marras", "joulu"];
  const daysBetween = (a, b) => Math.round((b - a) / DAY);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ease = (x) => 1 - Math.pow(1 - x, 3);
  const helsinkiToday = () => {
    const q = new URLSearchParams(location.search).get("today"); // testausta varten: ?today=2027-01-15
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return parseDate(q);
    return parseDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Helsinki" }).format(new Date()));
  };
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* ei tallennusta */ } },
  };
  // Animoi arvoa 0 → 1 ja kutsuu fn(edistyminen)
  const animate = (fn, ms = ANIM_MS, delay = 0) => {
    if (reduceMotion) { fn(1); return; }
    setTimeout(() => {
      const t0 = performance.now();
      const step = (now) => { const x = Math.min(1, (now - t0) / ms); fn(ease(x)); if (x < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }, delay);
  };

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
  const alongTrack = (a, b, p) => {
    const d13 = dist(a, p) / R;
    const xt = Math.asin(Math.sin(d13) * Math.sin(bearing(a, p) - bearing(a, b)));
    return Math.acos(Math.cos(d13) / Math.cos(xt)) * R;
  };

  // ---------- data ----------
  let cfg, log;
  try {
    const bust = `?v=${Date.now()}`;
    const getJson = (url) => fetch(url + bust).then((r) => {
      if (!r.ok) throw new Error(`${url} puuttuu (HTTP ${r.status})`);
      return r.json().catch((err) => { throw new Error(`${url} ei ole validia JSONia (${err.message})`); });
    });
    [cfg, log] = await Promise.all([getJson("data/config.json"), getJson("data/log.json")]);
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
  const dayIdx = Math.max(0, Math.min(totalDays, daysBetween(start, today) + 1));

  // Matkat luvuiksi ("2500" → 2500), jottei merkkijono liimaudu summaan.
  // Tulevaisuuteen päivätyt (kirjoitusvirhe) ja päivämäärättömät kirjaukset jätetään pois.
  const entries = log
    .map((e) => {
      const n = { ...e, t: parseDate(String(e.date || "")) };
      for (const k of sports) if (k in n) n[k] = Number(n[k]) || 0;
      n.km = sports.reduce((s, k) => s + (n[k] || 0), 0) / 1000;
      return n;
    })
    .filter((e) => Number.isFinite(e.t) && e.t <= today)
    .sort((a, b) => a.t - b.t);
  const done = entries.reduce((s, e) => s + e.km, 0);
  const bySport = Object.fromEntries(sports.map((k) => [k, entries.reduce((s, e) => s + (e[k] || 0), 0) / 1000]));
  const reachedOn = (km) => { let c = 0; for (const e of entries) { c += e.km; if (c >= km - 1e-9) return e.t; } return null; };
  const doneBy = (t) => entries.filter((e) => e.t <= t).reduce((s, e) => s + e.km, 0);
  const frac = Math.min(done / goal, 1);
  const targetToday = goal * (dayIdx / totalDays);
  const loggedToday = entries.some((e) => e.t === today);

  // ---------- naama (vaihtuu viimeisimmän fiiliksen mukaan) ----------
  const lastFeel = [...entries].reverse().find((e) => e.fiilis != null)?.fiilis ?? null;
  const faceCfg = cfg.faces || {};
  const faceSrc = (lastFeel != null && (faceCfg.byFeeling || []).find((f) => lastFeel >= f.min && lastFeel <= f.max)?.src) || faceCfg.default || null;
  const faceUrl = await new Promise((res) => {
    if (!faceSrc) return res(null);
    const img = new Image();
    img.onload = () => res(faceSrc);
    img.onerror = () => res(null);
    img.src = faceSrc;
  });
  // Ajatuskupla kartalle: viimeisin kirjattu sanallinen kommentti
  const lastNote = [...entries].reverse().find((e) => e.note && String(e.note).trim())?.note ?? null;
  const bubbleHtml = () => lastNote
    ? `<div class="thought" title="${esc(lastNote)}"><span class="t-text">${esc(lastNote)}</span><i class="t-d1"></i><i class="t-d2"></i></div>`
    : "";

  const faceTitle = lastFeel != null ? `Olet tässä · fiilis ${lastFeel}/10` : "Olet tässä";
  const faceHtml = () => faceUrl
    ? `<img class="face" src="${esc(faceUrl)}" alt="${faceTitle}" title="${faceTitle}">`
    : `<div class="face ph" role="img" aria-label="${faceTitle}">J</div>`;

  // ---------- hero ----------
  $("kmGoal").textContent = fmt(goal, 0);
  $("pct").textContent = `${fmt(frac * 100)} % matkasta`;
  $("dayInfo").textContent = today < start ? `Alkaa ${fiDate(start, true)}` : today > end ? "Aika päättyi" : `Päivä ${dayIdx} / ${totalDays}`;
  $("trackTarget").style.left = `${Math.min(targetToday / goal, 1) * 100}%`;
  $("trackFace").innerHTML = faceHtml();
  animate((x) => {
    $("kmDone").textContent = fmt(done * x);
    $("trackFill").style.width = `${frac * x * 100}%`;
    $("trackFace").style.left = `${frac * x * 100}%`;
  }, ANIM_MS, 450);

  // Kuukausisegmentit
  const ms = [];
  for (let y = new Date(start).getUTCFullYear(), m = new Date(start).getUTCMonth(); ; m++) {
    const t = Date.UTC(y, m + 1, 0);
    if (t >= end) break;
    if (t > start) ms.push(t);
  }
  ms.push(end);
  const msKm = (t) => Math.min(goal, goal * ((daysBetween(start, t) + 1) / totalDays));
  $("segs").innerHTML = ms.map((t, i) => {
    const lo = i ? msKm(ms[i - 1]) : 0, hi = msKm(t);
    const fill = Math.max(0, Math.min(1, (done - lo) / (hi - lo)));
    const r = reachedOn(hi);
    const cls = r && r <= t ? "ok" : t < today ? "bad" : (i === 0 || ms[i - 1] < today) ? "now" : "";
    return `<div class="seg ${cls}" title="${fiDate(t, true)}: ${fmtKm(hi, 0)}"><div class="bar"><i data-w="${fill * 100}"></i></div><small>${MONTHS[new Date(t).getUTCMonth()]}</small></div>`;
  }).join("");
  setTimeout(() => document.querySelectorAll("#segs i").forEach((el) => (el.style.width = `${el.dataset.w}%`)), 700);

  // ---------- tahti ----------
  const diff = done - targetToday;
  const daysLeft = today > end ? 0 : Math.max(0, totalDays - dayIdx + (loggedToday ? 0 : 1));
  const left = Math.max(0, goal - done);
  const need = daysLeft > 0 ? left / daysLeft : Infinity;
  const avg = dayIdx > 0 ? done / dayIdx : 0;
  const win = Math.min(14, dayIdx);
  const recentRate = win > 0 ? (done - doneBy(today - win * DAY)) / win : 0;

  const badge = $("statusBadge");
  if (done >= goal) {
    badge.textContent = "Maalissa"; badge.className = "badge good";
    $("statusText").textContent = `Nuorgam saavutettu ${fiDate(reachedOn(goal), true)}.`;
  } else if (diff >= 0) {
    badge.textContent = `+${fmtKm(diff)}`; badge.className = "badge good";
    $("statusText").textContent = "Aikataulussa, tavoitetahtia edellä.";
  } else {
    badge.textContent = `−${fmtKm(-diff)}`; badge.className = "badge bad";
    $("statusText").textContent = "Jäljessä tavoitetahdista.";
  }
  $("sNeed").textContent = isFinite(need) ? `${fmt(need)} km/pv` : "–";
  $("sAvg").textContent = `${fmt(avg)} km/pv`;
  const calDaysLeft = daysBetween(today, end); // kalenteripäiviä 31.3. asti, tätä päivää ei lasketa
  $("sDays").textContent = calDaysLeft > 0 ? String(calDaysLeft) : calDaysLeft === 0 ? "Viimeinen" : "0";
  let etaTxt = "–";
  if (done >= goal) etaTxt = "Valmis";
  else if (recentRate > 0) {
    const eta = today + Math.ceil(left / recentRate) * DAY;
    etaTxt = fiDate(eta, true);
    if (eta > end) { $("sEta").classList.add("late"); $("sEta").title = `Tavoitepäivän ${fiDate(end, true)} jälkeen`; }
  }
  $("sEta").textContent = etaTxt;

  // ---------- viikot (ma–su, rajattu haasteen aikaan) ----------
  const dow = (t) => (new Date(t).getUTCDay() + 6) % 7; // ma = 0
  const isoWeek = (t) => {
    const thu = t + (3 - dow(t)) * DAY; // saman viikon torstai ratkaisee vuoden
    const jan4 = Date.UTC(new Date(thu).getUTCFullYear(), 0, 4);
    return 1 + Math.round((thu - (jan4 + (3 - dow(jan4)) * DAY)) / (7 * DAY));
  };
  const weeks = [];
  for (let ws = start - dow(start) * DAY; ws <= end; ws += 7 * DAY) {
    const a = Math.max(ws, start), b = Math.min(ws + 6 * DAY, end);
    const es = entries.filter((e) => e.t >= a && e.t <= b);
    const state = b < today ? "past" : a > today ? "future" : "now";
    weeks.push({
      a, b, state, wk: isoWeek(ws),
      km: es.reduce((s, e) => s + e.km, 0),
      per: Object.fromEntries(sports.map((k) => [k, es.reduce((s, e) => s + (e[k] || 0), 0) / 1000])),
      target: perDay * (daysBetween(a, b) + 1),
      soFar: state === "now" ? perDay * (daysBetween(a, today) + 1) : null,
    });
  }
  const yMax = Math.max(...weeks.map((w) => Math.max(w.km, w.target))) * 1.15;
  const yPct = (v) => (v / yMax) * 100;
  const curWk = weeks.findIndex((w) => w.state === "now");
  $("weeks").innerHTML = weeks.map((w, i) =>
    `<button type="button" class="wk-col ${w.state}" data-i="${i}" aria-label="Viikko ${w.wk}: ${fmtKm(w.km)}, tavoite ${fmtKm(w.target)}">` +
    `<span class="wk-tgt" style="bottom:${yPct(w.target)}%"></span><span class="wk-bar" data-h="${yPct(w.km)}"></span></button>`
  ).join("");
  // Akselilla joka neljäs viikko ja valittu viikko (naapurit piiloon, etteivät numerot mene päällekkäin)
  const drawAxis = (sel) => {
    $("wkAxis").innerHTML = weeks.map((w, i) => {
      const show = i === sel || (i % 4 === 0 && Math.abs(i - sel) > 1);
      return `<span class="${i === sel ? "sel" : ""}">${show ? w.wk : ""}</span>`;
    }).join("");
  };
  setTimeout(() => document.querySelectorAll("#weeks .wk-bar").forEach((el) => (el.style.height = `${el.dataset.h}%`)), 800);

  const showWeek = (i) => {
    const w = weeks[i];
    document.querySelectorAll("#weeks .wk-col").forEach((el) => el.classList.toggle("sel", +el.dataset.i === i));
    drawAxis(i);
    const parts = sports.filter((k) => w.per[k] > 0).map((k, j) => `${j ? cfg.sports[k].label.toLowerCase() : cfg.sports[k].label} ${fmt(w.per[k])}`);
    let tail;
    if (w.state === "future") tail = `Tavoite ${fmtKm(w.target)}.`;
    else if (w.state === "now") tail = `Tavoite ${fmtKm(w.target)}, tahdissa olisi nyt ${fmtKm(w.soFar)}.`;
    else if (w.km >= w.target) tail = `Tavoite ${fmtKm(w.target)} ylittyi.`;
    else tail = `Tavoitteesta ${fmtKm(w.target)} jäi ${fmtKm(w.target - w.km)}.`;
    $("wkDetail").innerHTML = `<b>Viikko ${w.wk}</b> · ${fiDate(w.a)}–${fiDate(w.b)} · ${fmtKm(w.km)}` +
      `<small>${parts.length ? parts.join(" · ") + " km. " : ""}${tail}</small>`;
  };
  let selWk = curWk >= 0 ? curWk : today > end ? weeks.length - 1 : 0;
  showWeek(selWk);
  const wkEl = $("weeks");
  wkEl.addEventListener("click", (ev) => { const c = ev.target.closest(".wk-col"); if (c) { selWk = +c.dataset.i; showWeek(selWk); } });
  wkEl.addEventListener("focusin", (ev) => { const c = ev.target.closest(".wk-col"); if (c) { selWk = +c.dataset.i; showWeek(selWk); } });
  wkEl.addEventListener("mouseover", (ev) => { const c = ev.target.closest(".wk-col"); if (c) showWeek(+c.dataset.i); });
  wkEl.addEventListener("mouseleave", () => showWeek(selWk));

  // ---------- etapit ----------
  const A = cfg.start, B = cfg.finish;
  const routeKm = dist(A, B);
  const stops = [
    ...cfg.waypoints.map((w) => ({ ...w, km: (alongTrack(A, B, w) / routeKm) * goal })),
    { ...B, km: goal },
  ].sort((a, b) => a.km - b.km);
  const nextStop = stops.find((s) => s.km > done);
  const passed = stops.filter((s) => s.km <= done);
  const prevStop = passed[passed.length - 1];
  // Arvioitu saapumispäivä viimeisen 14 päivän tahdilla (sama kuin "Ennuste maaliin")
  const etaFor = (km) => (recentRate > 0 ? today + Math.ceil((km - done) / recentRate) * DAY : null);
  const etaHtml = (km) => {
    const t = etaFor(km);
    if (t == null) return "";
    return t > end ? `<span class="late">~ ${fiDate(t, true)}</span>` : `~ ${fiDate(t)}`;
  };
  // Oletuksena näkyvät viimeksi ohitettu ja kolme seuraavaa, loput napin takana
  const firstShown = nextStop ? Math.max(0, passed.length - 1) : 0;
  const lastShown = nextStop ? passed.length + 2 : stops.length - 1;
  $("stops").innerHTML = stops.map((s, i) => {
    const r = s.km <= done ? reachedOn(s.km) : null;
    const cls = r ? "done" : s === nextStop ? "next" : "future";
    const side = r ? `✓ ${fiDate(r)}` : `${fmtKm(s.km - done)} jäljellä${etaHtml(s.km) ? `<br>${etaHtml(s.km)}` : ""}`;
    const hide = i < firstShown || i > lastShown;
    return `<li class="${cls}${i === firstShown ? " lead" : ""}"${hide ? " hidden" : ""}><span class="dot"></span><span class="li-main"><b>${esc(s.name)}</b><small>${fmtKm(s.km, 0)}</small></span><span class="li-side">${side}</span></li>`;
  }).join("");
  const hiddenStops = stops.length - (lastShown - firstShown + 1);
  if (hiddenStops > 0) {
    const btn = $("stopsAll");
    btn.hidden = false;
    btn.innerHTML = `Näytä kaikki ${stops.length} <span class="arrow">↓</span>`;
    btn.onclick = () => {
      document.querySelectorAll("#stops li").forEach((li) => { li.hidden = false; li.classList.remove("lead"); });
      btn.hidden = true;
    };
  }

  const nextEta = nextStop && etaFor(nextStop.km);
  $("stopsSum").innerHTML = nextStop
    ? `${passed.length} / ${stops.length} ohitettu · seuraavana <b>${esc(nextStop.name)}</b>, ${fmtKm(nextStop.km - done)}${nextEta ? ` · arvio ${fiDate(nextEta, nextEta > end)}` : ""}`
    : `Kaikki ${stops.length} etappia ohitettu`;

  $("where").innerHTML = done >= goal
    ? `Perillä Nuorgamissa!`
    : `${prevStop ? `Ohitettu viimeksi <b>${esc(prevStop.name)}</b>. ` : `Lähtö <b>${esc(A.name)}</b>. `}Seuraavana <b>${esc(nextStop.name)}</b>, matkaa ${fmtKm(nextStop.km - done)}.`;

  // ---------- välitavoitteet ----------
  let nextMsMarked = false, msSum = "";
  $("milestones").innerHTML = ms.map((t) => {
    const km = msKm(t);
    const r = reachedOn(km);
    let cls = "future", side;
    if (r && r <= t) { cls = "done"; side = `✓ ${fiDate(r)}`; }
    else if (t < today) { cls = "missed"; side = `jäi vajaaksi<br>${fmtKm(km - doneBy(t))}`; }
    else {
      const dl = daysBetween(today, t) + (loggedToday ? 0 : 1);
      side = `${fmtKm(Math.max(0, km - done))} jäljellä<br>${fmt(Math.max(0, km - done) / Math.max(1, dl))} km/pv`;
      if (!nextMsMarked) {
        cls = "next"; nextMsMarked = true;
        msSum = `seuraava ${fiDate(t)} · ${fmtKm(km, 0)}, ${fmt(Math.max(0, km - done) / Math.max(1, dl))} km/pv`;
      }
    }
    const near = stops.reduce((a, s) => (Math.abs(s.km - km) < Math.abs(a.km - km) ? s : a));
    return `<li class="${cls}"><span class="dot"></span><span class="li-main"><b>${fiDate(t, true)} · ${fmtKm(km, 0)}</b><small>${t === end ? esc(B.name) : `lähin etappi: ${esc(near.name)}`}</small></span><span class="li-side">${side}</span></li>`;
  }).join("");
  const msDone = ms.filter((t) => { const r = reachedOn(msKm(t)); return r && r <= t; }).length;
  $("msSum").textContent = `${msDone} / ${ms.length} saavutettu` + (msSum ? ` · ${msSum}` : "");

  // ---------- lajit ----------
  $("split").innerHTML = sports.map((k) => `<span data-w="${done ? (bySport[k] / done) * 100 : 0}" style="background:${cfg.sports[k].color}"></span>`).join("");
  setTimeout(() => document.querySelectorAll("#split span").forEach((el) => (el.style.width = `${el.dataset.w}%`)), 900);
  $("legend").innerHTML = sports.map((k) =>
    `<li><div class="lbl"><span class="sw" style="background:${cfg.sports[k].color}"></span>${cfg.sports[k].label}</div><div class="val">${fmt(bySport[k])} <span class="u">km</span></div><div class="pct">${fmt(done ? (bySport[k] / done) * 100 : 0, 0)} %</div></li>`
  ).join("");

  // ---------- kirjaukset ----------
  const feelStyle = (f) => f >= 7 ? "background:var(--ok-bg);color:var(--ok)" : f <= 3 ? "background:var(--bad-bg);color:var(--bad)" : "background:var(--bg);color:var(--muted)";
  const lastE = entries[entries.length - 1];
  $("logSum").textContent = lastE
    ? `${entries.length} kirjausta · viimeisin ${fiDate(lastE.t)} · ${fmtKm(lastE.km, 2)}`
    : "Ei vielä kirjauksia";
  const SHOW = 10;
  $("log").innerHTML = [...entries].reverse().map((e, i) => {
    const chips = sports.filter((k) => e[k]).map((k) => `<span class="chip"><span class="sw" style="background:${cfg.sports[k].color}"></span>${cfg.sports[k].label} ${fmt(e[k] / 1000, 2)} km</span>`).join("");
    const feel = e.fiilis != null ? `<span class="feel" style="${feelStyle(e.fiilis)}">Fiilis ${e.fiilis}/10</span>` : "";
    return `<li${i >= SHOW ? " hidden" : ""}><div class="log-head"><b>${WEEKDAYS[new Date(e.t).getUTCDay()]} ${fiDate(e.t)} · ${fmtKm(e.km, 2)}</b>${feel}</div><div class="chips">${chips}</div>${e.note ? `<p class="note">${esc(e.note)}</p>` : ""}</li>`;
  }).join("") || `<li>Ei vielä kirjauksia.</li>`;
  if (entries.length > SHOW) {
    const btn = $("showAll");
    btn.hidden = false;
    btn.innerHTML = `Näytä kaikki ${entries.length} <span class="arrow">↓</span>`;
    btn.onclick = () => { document.querySelectorAll("#log li[hidden]").forEach((li) => (li.hidden = false)); btn.hidden = true; };
  }

  // ---------- kartta ----------
  if (window.L) {
    const map = L.map("map", { zoomControl: true, scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 12, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    const pts = (f0, f1, n = 80) => Array.from({ length: n + 1 }, (_, i) => { const p = interp(A, B, f0 + ((f1 - f0) * i) / n); return [p.lat, p.lon]; });
    const full = L.polyline(pts(0, 1), { color: "#6d6863", weight: 2, dashArray: "4 7", opacity: 0.9 }).addTo(map);
    const doneLine = L.polyline([], { color: "#141414", weight: 5, opacity: 0.95, lineCap: "round" }).addTo(map);
    L.circleMarker([A.lat, A.lon], { radius: 6, color: "#141414", fillColor: "#141414", fillOpacity: 1, weight: 2 }).bindTooltip(A.name).addTo(map);
    stops.forEach((s) => {
      const reached = s.km <= done;
      L.circleMarker([s.lat, s.lon], { radius: s === B ? 7 : 5, color: reached ? "#5e7d5a" : "#6d6863", fillColor: reached ? "#5e7d5a" : "#f6f3f1", fillOpacity: 1, weight: 1.5 })
        .bindTooltip(`${esc(s.name)} · ${fmtKm(s.km, 0)}`).addTo(map);
    });
    const faceIcon = L.divIcon({ className: "map-face", html: faceHtml() + bubbleHtml(), iconSize: [68, 68], iconAnchor: [34, 40] });
    const me = L.marker([A.lat, A.lon], { icon: faceIcon, zIndexOffset: 1000 })
      .bindPopup(`<b>Olet tässä</b><br>${fmtKm(done)} / ${fmtKm(goal, 0)}`).addTo(map);

    // Oletuksena lähialue (edellinen etappi, nykyinen paikka, seuraava etappi); nappi vaihtaa koko reittiin
    const here = interp(A, B, frac);
    const from = prevStop || A, to = nextStop || B;
    const nearBounds = L.latLngBounds([[from.lat, from.lon], [here.lat, here.lon], [to.lat, to.lon]]);
    let showFull = done >= goal;
    const fitView = (anim) => showFull
      ? map.fitBounds(full.getBounds(), { padding: [30, 30], animate: anim && !reduceMotion })
      : map.fitBounds(nearBounds, { padding: [60, 60], maxZoom: 10, animate: anim && !reduceMotion });
    fitView(false);
    if (done < goal) {
      const Toggle = L.Control.extend({
        options: { position: "topright" },
        onAdd() {
          const b = L.DomUtil.create("button", "map-toggle");
          b.type = "button";
          const label = () => (b.textContent = showFull ? "Lähialue" : "Koko reitti");
          label();
          L.DomEvent.disableClickPropagation(b);
          b.addEventListener("click", () => { showFull = !showFull; label(); fitView(true); });
          return b;
        },
      });
      new Toggle().addTo(map);
    }

    // Käännä ajatuskupla vasemmalle, jos se ei mahdu kartalle oikealle puolelle
    const fitBubble = (ll = me.getLatLng()) => {
      const el = me.getElement()?.querySelector(".thought");
      if (!el) return;
      const x = map.latLngToContainerPoint(ll).x;
      const w = map.getSize().x;
      el.style.maxWidth = "";
      const bw = el.offsetWidth;
      const roomR = w - x - 74 + 34 - 8, roomL = x - 74 + 34 - 8; // tila kuplalle kummallakin puolella
      const flip = bw > roomR && roomL > roomR;
      el.classList.toggle("flip", flip);
      const room = flip ? roomL : roomR;
      if (bw > room) el.style.maxWidth = `${Math.max(90, room)}px`;
    };
    map.on("zoomend moveend resize", () => fitBubble());

    // Piirrä kuljettu matka ja liu'uta naama paikalleen, kun kartta tulee näkyviin
    let played = false;
    const play = () => {
      if (played) return; played = true;
      const endP = interp(A, B, frac);
      fitBubble(L.latLng(endP.lat, endP.lon)); // päätä kuplan puoli valmiiksi lopullisen sijainnin mukaan
      animate((x) => {
        const f = frac * x;
        doneLine.setLatLngs(f > 0 ? pts(0, f, Math.max(2, Math.round(80 * f))) : []);
        const p = interp(A, B, f);
        me.setLatLng([p.lat, p.lon]);
      }, 2200, 200);
    };
    if ("IntersectionObserver" in window && !reduceMotion) {
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { play(); io.disconnect(); } }, { threshold: 0.35 });
      io.observe($("map"));
    } else play();
  } else {
    $("map").innerHTML = `<p class="map-err">Kartta ei latautunut. Kokeile päivittää sivu.</p>`;
  }

  // ---------- juhlinta: uusi etappi ohitettu ----------
  const last = entries[entries.length - 1];
  const fresh = last && passed.filter((s) => reachedOn(s.km) === last.t);
  if (fresh && fresh.length) {
    const s = fresh[fresh.length - 1];
    const key = `juhlittu:${s.name}`;
    if (!store.get(key)) {
      store.set(key, "1");
      setTimeout(() => { confetti(); toast(s === B ? "Perillä Nuorgamissa!" : `Ohitettu: ${s.name}`); }, 2400);
    }
  }

  function toast(text) {
    const el = document.createElement("div");
    el.className = "toast"; el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 5200);
  }
  function confetti() {
    if (reduceMotion) return;
    const box = document.createElement("div");
    box.className = "confetti";
    const colors = ["#141414", "#5e7d5a", "#a2493f", "#c9a66b", "#8a9bb0"];
    for (let i = 0; i < 90; i++) {
      const p = document.createElement("i");
      p.style.left = Math.random() * 100 + "vw";
      p.style.background = colors[i % colors.length];
      p.style.setProperty("--r", Math.random() * 720 - 360 + "deg");
      p.style.animationDuration = 2.4 + Math.random() * 2 + "s";
      p.style.animationDelay = Math.random() * 0.8 + "s";
      box.appendChild(p);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 5500);
  }
})();
