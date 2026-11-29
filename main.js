// ===== LIGHT / DARK THEME =====
// The <head> script sets data-theme before paint; this only handles the toggle.
document.querySelectorAll(".cl-theme-toggle").forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("iti-theme", next); } catch (e) { /* private mode: theme just isn't remembered */ }
  });
});

// ===== MOBILE NAV =====
const menuBtn = document.querySelector(".cl-menu-btn");
const nav = document.querySelector(".cl-nav");
const navBackdrop = document.querySelector(".cl-nav-backdrop");

function setNavOpen(isOpen) {
  nav.classList.toggle("open", isOpen);
  if (navBackdrop) navBackdrop.classList.toggle("visible", isOpen);
  document.documentElement.classList.toggle("nav-locked", isOpen);
  document.body.classList.toggle("nav-locked", isOpen);
}

if (menuBtn && nav) {
  menuBtn.addEventListener("click", () => {
    setNavOpen(!nav.classList.contains("open"));
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => setNavOpen(false));
  });

  if (navBackdrop) navBackdrop.addEventListener("click", () => setNavOpen(false));
}

// ===== CUSTOMER ACCOUNTS (api/index.php) =====
// ITIE.session() resolves to the signed-in user or null; ITIE.post() sends an
// action with the CSRF token and throws an Error with a readable message.
const ITIE = (() => {
  const API = "/api/index.php";
  let csrf = null;
  let sessionRequest = null;

  function session(refresh = false) {
    if (!sessionRequest || refresh) {
      sessionRequest = fetch(`${API}?action=session`, { credentials: "same-origin", cache: "no-store" })
        .then((r) => r.json())
        .then((d) => {
          csrf = d.csrf || null;
          return d.user || null;
        })
        .catch(() => null);
    }
    return sessionRequest;
  }

  async function post(action, data = {}) {
    if (!csrf) await session();
    let result;
    try {
      const r = await fetch(`${API}?action=${encodeURIComponent(action)}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf || "" },
        body: JSON.stringify(data),
      });
      result = await r.json();
    } catch (e) {
      throw new Error("We couldn't reach the server. Please check your connection and try again.");
    }
    if (result.csrf) csrf = result.csrf;
    if (!result.ok) throw new Error(result.error || "Something went wrong. Please try again.");
    return result;
  }

  // Timestamps from the API are Unix seconds.
  const date = (ts) => new Date(ts * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const dateTime = (ts) => new Date(ts * 1000).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  function ago(ts) {
    const days = Math.floor((Date.now() / 1000 - ts) / 86400);
    if (days <= 0) return "Today";
    if (days === 1) return "Yesterday";
    return days < 30 ? `${days} days ago` : date(ts);
  }

  return { session, post, date, dateTime, ago };
})();
window.ITIE = ITIE;

/** Shows a message in a form's .cl-form-status line. kind: "ok" | "error" | "" */
function setFormStatus(form, message, kind = "") {
  const el = form.querySelector(".cl-form-status");
  if (!el) return;
  el.textContent = message;
  el.className = "cl-form-status" + (kind ? ` is-${kind}` : "");
  el.hidden = !message;
}
window.setFormStatus = setFormStatus;

// Header link: "Sign in", "My account" or "Admin". Pages call this again after signing in or out.
function setAccountLink(user) {
  document.querySelectorAll(".cl-account-link").forEach((link) => {
    link.textContent = !user ? "Sign in" : user.role === "admin" ? "Admin" : "My account";
    link.href = user && user.role === "admin" ? "/admin" : "/account";
  });
}
window.setAccountLink = setAccountLink;
ITIE.session().then(setAccountLink);

// ===== QUOTE FORM =====
const quoteForm = document.querySelector("#cl-quote-form");
if (quoteForm) {
  const val = (id) => quoteForm.querySelector(id).value.trim();

  // Signed-in customers get their details filled in.
  ITIE.session().then((user) => {
    if (!user || user.role !== "customer") return;
    const fill = (id, value) => {
      const input = quoteForm.querySelector(id);
      if (input && !input.value && value) input.value = value;
    };
    fill("#cl-contact-name", user.name);
    fill("#cl-company", user.company);
    fill("#cl-email", user.email);
    // A signed-in customer's own country and number replace the Namibia default.
    if (user.country && countrySelect) ITIE_COUNTRY.setValue(countrySelect, user.country);
    if (user.phone && phoneOnlyCode()) quoteForm.querySelector("#cl-phone").value = user.phone;
  });

  // Country list: Namibia by default, its dialing code goes into the phone box.
  const countrySelect = quoteForm.querySelector("#cl-country");
  const phoneOnlyCode = () => /^(\+\d{1,4})?\s*$/.test(quoteForm.querySelector("#cl-phone").value);
  if (countrySelect && window.ITIE_COUNTRY) {
    ITIE_COUNTRY.fill(countrySelect, "Namibia");
    ITIE_COUNTRY.link(countrySelect, quoteForm.querySelector("#cl-phone"));
    if (phoneOnlyCode()) quoteForm.querySelector("#cl-phone").value = ITIE_COUNTRY.dialOf("Namibia") + " ";
  }

  // "Ask about this car" on the Vehicles page opens /contact?car=12.
  const carId = new URLSearchParams(window.location.search).get("car");
  if (carId && /^\d+$/.test(carId)) {
    fetch("/api/index.php?action=cars", { credentials: "same-origin" }).then((r) => r.json()).then((d) => {
      const c = (d.cars || []).find((x) => String(x.id) === carId);
      const box = quoteForm.querySelector("#cl-details");
      if (!c || box.value) return;
      const name = [c.year, c.make, c.model, c.grade].filter(Boolean).join(" ");
      const cost = c.price_cents > 0 ? `, ${d.currency} ${Math.round(c.price_cents / 100).toLocaleString("en-US")}` : "";
      box.value = `I'm interested in the ${name} (ref #${c.id}${cost}). `;
    }).catch(() => { /* the form still works without it */ });
  }

  quoteForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!quoteForm.reportValidity()) return;
    const button = quoteForm.querySelector('button[type="submit"]');
    button.disabled = true;
    setFormStatus(quoteForm, "Sending…");
    try {
      const result = await ITIE.post("quote", {
        name: val("#cl-contact-name"),
        company: val("#cl-company"),
        phone: val("#cl-phone"),
        email: val("#cl-email"),
        country: countrySelect ? countrySelect.value : "",
        destination: val("#cl-destination-2"),
        details: val("#cl-details"),
      });
      quoteForm.querySelector("#cl-details").value = "";
      setFormStatus(quoteForm, result.message, "ok");
    } catch (err) {
      setFormStatus(quoteForm, err.message, "error");
    } finally {
      button.disabled = false;
    }
  });
}

// "Estimate clearing costs" buttons (Clearing, Vehicles) only show once the
// admin has switched the calculator on, so nobody lands on an empty page.
if (document.querySelector("[data-calc-link]")) {
  ITIE.post("calculator").then((r) => {
    if (r.enabled) document.querySelectorAll("[data-calc-link]").forEach((a) => { a.hidden = false; });
  }).catch(() => { /* leave them hidden */ });
}
