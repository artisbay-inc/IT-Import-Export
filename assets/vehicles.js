// Vehicles page (vehicles.html): the cars the admin switched on, with search,
// filters and a detail view. Data: GET api/index.php?action=cars.
// Filters live in the address (?make=Toyota&body=suv…) so a search can be shared.

(() => {
  const $ = (sel) => document.querySelector(sel);
  const BODY = { suv: "SUV / 4x4", sedan: "Sedan", hatchback: "Hatchback", bakkie: "Bakkie / pickup", van: "Van / minibus",
    wagon: "Station wagon", coupe: "Coupe / convertible", truck: "Truck", bus: "Bus", other: "Other" };
  const TRANS = { automatic: "Automatic", manual: "Manual" };
  const FUEL = { petrol: "Petrol", diesel: "Diesel", hybrid: "Hybrid", electric: "Electric" };
  const CONDITION = { good: "Good", very_good: "Very good", excellent: "Excellent" };
  const PRICE_STEPS = [50000, 100000, 150000, 200000, 250000, 300000, 400000, 500000, 750000, 1000000, 1500000, 2000000];
  const F = ["q", "make", "model", "body", "year", "price", "trans", "sort"];

  let cars = [];
  let currency = "N$";
  let open = null;   // car in the dialog
  let photo = 0;     // photo index in the dialog

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  const num = (n) => Number(n).toLocaleString("en-US");
  const price = (c) => (c.price_cents > 0 ? `${currency} ${num(Math.round(c.price_cents / 100))}` : "Price on request");
  const title = (c) => [c.make, c.model, c.grade].filter(Boolean).join(" ");
  const specs = (c) => [c.mileage_km != null ? `${num(c.mileage_km)} km` : "", TRANS[c.transmission], FUEL[c.fuel],
    c.engine_cc ? `${num(c.engine_cc)} cc` : ""].filter(Boolean);
  const uniq = (list) => [...new Set(list.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b)));
  const fold = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  function options(select, entries, keep) {
    const first = select.options[0];
    select.replaceChildren(first, ...entries.map(([v, t]) => new Option(t, v)));
    select.value = entries.some(([v]) => String(v) === keep) ? keep : "";
  }

  // ── Filters ──

  function read() {
    return {
      q: $("#veh-q").value.trim(), make: $("#veh-make").value, model: $("#veh-model").value, body: $("#veh-body").value,
      year: $("#veh-year").value, price: $("#veh-price").value, trans: $("#veh-trans").value, sort: $("#veh-sort").value,
    };
  }

  function match(c, f) {
    if (f.q) {
      const hay = fold([c.make, c.model, c.grade, c.color, BODY[c.body_type], FUEL[c.fuel], TRANS[c.transmission], c.year, c.description].join(" "));
      if (!fold(f.q).split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    if (f.make && c.make !== f.make) return false;
    if (f.model && c.model !== f.model) return false;
    if (f.body && c.body_type !== f.body) return false;
    if (f.year && !(c.year >= Number(f.year))) return false;
    if (f.price && !(c.price_cents > 0 && c.price_cents <= Number(f.price) * 100)) return false;
    if (f.trans && c.transmission !== f.trans) return false;
    return true;
  }

  // The lists only offer what is actually in stock.
  function buildOptions(f) {
    options($("#veh-make"), uniq(cars.map((c) => c.make)).map((m) => [m, m]), f.make);
    const models = uniq(cars.filter((c) => !f.make || c.make === f.make).map((c) => c.model));
    options($("#veh-model"), models.map((m) => [m, m]), f.model);
    options($("#veh-body"), Object.keys(BODY).filter((b) => cars.some((c) => c.body_type === b)).map((b) => [b, BODY[b]]), f.body);
    const years = uniq(cars.map((c) => c.year)).map(Number);
    const yearSteps = [];
    if (years.length) {
      const top = Math.max(...years);
      for (let y = top; y >= Math.min(...years); y--) yearSteps.push([String(y), `${y} or newer`]);
    }
    options($("#veh-year"), yearSteps, f.year);
    const maxPrice = Math.max(0, ...cars.map((c) => c.price_cents / 100));
    const steps = PRICE_STEPS.filter((p, i) => i === 0 || PRICE_STEPS[i - 1] < maxPrice);
    options($("#veh-price"), maxPrice ? steps.map((p) => [String(p), `Up to ${currency} ${num(p)}`]) : [], f.price);
    options($("#veh-trans"), Object.keys(TRANS).filter((t) => cars.some((c) => c.transmission === t)).map((t) => [t, TRANS[t]]), f.trans);
  }

  function sort(list, how) {
    const by = {
      "price-asc": (a, b) => (a.price_cents || Infinity) - (b.price_cents || Infinity),
      "price-desc": (a, b) => b.price_cents - a.price_cents,
      "year-desc": (a, b) => (b.year || 0) - (a.year || 0),
      "km-asc": (a, b) => (a.mileage_km ?? Infinity) - (b.mileage_km ?? Infinity),
    }[how];
    return by ? [...list].sort(by) : list;
  }

  function card(c) {
    const a = el("a", "cl-car-card");
    a.href = `#car-${c.id}`;
    a.addEventListener("click", (e) => { e.preventDefault(); show(c); });
    const pic = el("div", "cl-car-image");
    if (c.photos.length) {
      const img = el("img");
      img.src = c.photos[0];
      img.alt = title(c);
      img.loading = "lazy";
      pic.append(img);
    } else {
      pic.classList.add("cl-car-nophoto");
      pic.append(el("span", "", "Photo coming soon"));
    }
    if (c.photos.length > 1) pic.append(el("span", "cl-car-badge cl-car-photos", `${c.photos.length} photos`));
    const info = el("div", "cl-car-info");
    info.append(el("div", "cl-car-year", [c.year, BODY[c.body_type]].filter(Boolean).join(" · ")), el("h3", "", title(c)));
    const sp = el("div", "cl-car-specs");
    specs(c).forEach((s) => sp.append(el("span", "", s)));
    const foot = el("div", "cl-car-footer");
    foot.append(el("span", "cl-car-price", price(c)), el("span", "", "View details →"));
    info.append(sp, foot);
    a.append(pic, info);
    return a;
  }

  function render(push = true) {
    const f = read();
    buildOptions(f);
    const g = read(); // a filter may have been reset because its value is gone
    const list = sort(cars.filter((c) => match(c, g)), g.sort);
    $("#veh-grid").replaceChildren(...list.map(card));
    const filtered = F.some((k) => k !== "sort" && g[k]);
    $("#veh-none").hidden = cars.length > 0;
    $("#veh-filters").hidden = cars.length === 0;
    $("#veh-nomatch").hidden = !cars.length || list.length > 0;
    $("#veh-count").textContent = !cars.length ? "" : filtered
      ? `${list.length} of ${cars.length} ${cars.length === 1 ? "car" : "cars"}`
      : `${cars.length} ${cars.length === 1 ? "car" : "cars"} in stock`;
    $("#veh-clear").hidden = !filtered;
    if (push) {
      const p = new URLSearchParams();
      F.forEach((k) => { if (g[k] && !(k === "sort" && g[k] === "new")) p.set(k, g[k]); });
      const qs = p.toString();
      history.replaceState(null, "", "/vehicles" + (qs ? `?${qs}` : "") + location.hash);
    }
  }

  function clear() {
    $("#veh-filters").reset();
    render();
  }

  // ── Detail view ──

  function showPhoto(i) {
    const n = open.photos.length;
    photo = (i + n) % n;
    $("#veh-d-img").src = open.photos[photo];
    $("#veh-d-counter").textContent = `${photo + 1} / ${n}`;
    document.querySelectorAll("#veh-d-thumbs button").forEach((b, k) => b.classList.toggle("is-active", k === photo));
  }

  function show(c) {
    open = c;
    const d = $("#veh-dialog");
    const hasPhotos = c.photos.length > 0;
    $(".cl-veh-gallery").hidden = !hasPhotos;
    $("#veh-d-img").alt = title(c);
    const multi = c.photos.length > 1;
    ["#veh-d-prev", "#veh-d-next", "#veh-d-counter"].forEach((s) => { $(s).hidden = !multi; });
    $("#veh-d-thumbs").replaceChildren(...(multi ? c.photos : []).map((src, i) => {
      const b = el("button");
      b.type = "button";
      b.setAttribute("aria-label", `Photo ${i + 1}`);
      const img = el("img");
      img.src = src;
      img.alt = "";
      img.loading = "lazy";
      b.append(img);
      b.addEventListener("click", () => showPhoto(i));
      return b;
    }));
    if (hasPhotos) showPhoto(0);
    $("#veh-d-sub").textContent = [c.year, BODY[c.body_type]].filter(Boolean).join(" · ");
    $("#veh-d-title").textContent = title(c);
    $("#veh-d-price").textContent = price(c);
    const dl = $("#veh-d-specs");
    dl.replaceChildren();
    [["Make", c.make], ["Model", c.model], ["Grade", c.grade], ["Year", c.year], ["Mileage", c.mileage_km != null ? `${num(c.mileage_km)} km` : ""],
      ["Engine", c.engine_cc ? `${num(c.engine_cc)} cc` : ""], ["Gearbox", TRANS[c.transmission]], ["Fuel", FUEL[c.fuel]],
      ["Body type", BODY[c.body_type]], ["Colour", c.color], ["Condition", CONDITION[c.condition]], ["Reference", `#${c.id}`]]
      .filter(([, v]) => v).forEach(([k, v]) => dl.append(el("dt", "", k), el("dd", "", String(v))));
    $("#veh-d-desc").textContent = c.description;
    $("#veh-d-desc").hidden = !c.description;
    $("#veh-d-ask").href = `/contact?car=${c.id}`;
    if (location.hash !== `#car-${c.id}`) history.replaceState(null, "", `${location.pathname}${location.search}#car-${c.id}`);
    if (!d.open) d.showModal();
    $("#veh-d-close").focus();
  }

  function close() {
    $("#veh-dialog").close();
  }
  $("#veh-dialog").addEventListener("close", () => {
    open = null;
    history.replaceState(null, "", location.pathname + location.search);
  });
  $("#veh-d-close").addEventListener("click", close);
  $("#veh-dialog").addEventListener("click", (e) => { if (e.target === e.currentTarget) close(); }); // click outside
  $("#veh-d-prev").addEventListener("click", () => showPhoto(photo - 1));
  $("#veh-d-next").addEventListener("click", () => showPhoto(photo + 1));
  $("#veh-dialog").addEventListener("keydown", (e) => {
    if (!open || open.photos.length < 2) return;
    if (e.key === "ArrowLeft") showPhoto(photo - 1);
    if (e.key === "ArrowRight") showPhoto(photo + 1);
  });
  // Swipe between photos on a phone.
  let touchX = null;
  $("#veh-d-img").addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  $("#veh-d-img").addEventListener("touchend", (e) => {
    if (touchX === null || !open || open.photos.length < 2) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 40) showPhoto(photo + (dx < 0 ? 1 : -1));
    touchX = null;
  });

  // ── Start ──

  let timer = null;
  $("#veh-q").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(render, 150); });
  $("#veh-filters").addEventListener("change", (e) => {
    if (e.target.id === "veh-make") $("#veh-model").value = "";
    render();
  });
  $("#veh-filters").addEventListener("submit", (e) => e.preventDefault());
  $("#veh-clear").addEventListener("click", clear);
  document.querySelectorAll("[data-veh-clear]").forEach((b) => b.addEventListener("click", clear));

  fetch("/api/index.php?action=cars", { credentials: "same-origin" })
    .then((r) => r.json())
    .then((d) => {
      if (!d.ok) throw new Error(d.error);
      cars = d.cars;
      currency = d.currency || currency;
      // Filters from the address (?make=Toyota&body=suv), set after the lists are built.
      const p = new URLSearchParams(location.search);
      buildOptions({});
      F.forEach((k) => {
        const v = p.get(k);
        if (v === null) return;
        const input = $(`#veh-${k}`);
        if (k === "model") buildOptions({ make: $("#veh-make").value });
        input.value = v;
      });
      $("#veh-loading").hidden = true;
      render(false);
      const id = (location.hash.match(/^#car-(\d+)$/) || [])[1];
      const c = id && cars.find((x) => String(x.id) === id);
      if (c) show(c);
    })
    .catch(() => {
      $("#veh-loading").textContent = "We couldn't load the cars right now. Please refresh the page, or contact us.";
    });
})();
