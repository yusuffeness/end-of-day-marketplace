// The top bar of every page: brand, the menu of the signed-in user's roles and the sign-out button.

import { api, ApiError, MESSAGES } from "./api.js";
import { clearCart, itemCount, loadCart } from "./cart.js";
import { el } from "./dom.js";
import { menuFor } from "./menu.js";

/**
 * Prepares a page that needs a signed-in user: reads GET /me (a missing session sends the user to the sign-in page)
 * and draws the top bar. Resolves to the user, or to null when the page is being left.
 */
export async function startPage() {
  const header = document.getElementById("site-header");
  let user;
  try {
    user = await api.get("/me");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    renderHeader(header, null);
    showPageError(error instanceof ApiError ? error.detail : MESSAGES.unexpected);
    return null;
  }
  renderHeader(header, user);
  return user;
}

// The "Hesap" section (profile and business application) is shown in the account menu, the other sections in the bar.
const ACCOUNT_SECTION = "Hesap";

function renderHeader(header, user) {
  header.replaceChildren();
  const bar = el("div", { className: "topbar" }, [
    el("a", { className: "brand", attrs: { href: "/index.html" } }, [
      el("span", { className: "brand-sun", attrs: { "aria-hidden": "true" } }),
      "Gün Sonu",
    ]),
  ]);
  if (user) {
    const sections = menuFor(user.roles);
    const nav = el("nav", { className: "menu", attrs: { "aria-label": "Ana menü" } });
    const barSections = sections.filter((entry) => entry.section !== ACCOUNT_SECTION);
    // A user with many roles would get more links than fit in one line: then every section after the first opens
    // from a button with the section's name.
    const compact = barSections.reduce((sum, entry) => sum + entry.items.length, 0) > COMPACT_AFTER;
    barSections.forEach((section, index) => {
      nav.append(compact && index > 0 ? menuDropdown(section) : menuSection(section));
    });
    const accountItems = sections.filter((entry) => entry.section === ACCOUNT_SECTION).flatMap((entry) => entry.items);
    bar.append(nav, accountMenu(user, accountItems));
  }
  header.append(bar);
}

const COMPACT_AFTER = 7;

function menuSection(section) {
  const list = el("ul");
  for (const item of section.items) {
    list.append(el("li", {}, [menuLink(item)]));
  }
  return el("div", { className: "menu-section" }, [el("span", { className: "menu-title", text: section.section }), list]);
}

function menuDropdown(section) {
  const id = "menu-" + section.section.toLocaleLowerCase("tr-TR").replace(/[^a-zçğıöşü]/g, "");
  const current = section.items.some((item) => item.href === window.location.pathname);
  const list = el("ul", { className: "menu-dropdown", attrs: { id, hidden: true } });
  for (const item of section.items) {
    list.append(el("li", {}, [menuLink(item)]));
  }
  const toggle = el("button", {
    className: current ? "menu-toggle current" : "menu-toggle",
    attrs: { type: "button", "aria-expanded": "false", "aria-controls": id },
  }, [section.section, el("span", { className: "chevron", attrs: { "aria-hidden": "true" } })]);
  bindPopup(toggle, list, ".menu-section");
  return el("div", { className: "menu-section" }, [toggle, list]);
}

/** Opens and closes a small menu: by its button, by a click elsewhere and by the Escape key. */
function bindPopup(toggle, panel, containerSelector) {
  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  };
  toggle.addEventListener("click", () => setOpen(panel.hidden));
  document.addEventListener("click", (event) => {
    if (!panel.hidden && event.target.closest(containerSelector) !== toggle.closest(containerSelector)) {
      setOpen(false);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });
}

function menuLink(item) {
  const current = window.location.pathname === item.href;
  const link = el("a", { text: item.label, attrs: { href: item.href, "aria-current": current ? "page" : null } });
  if (item.href === "/cart.html") {
    link.append(el("span", { className: "cart-count", attrs: { "aria-live": "polite" } }));
    setCartCount(link.querySelector(".cart-count"), false);
  }
  return link;
}

function initials(user) {
  return ((user.firstName || "").charAt(0) + (user.lastName || "").charAt(0)).toLocaleUpperCase("tr-TR");
}

/** The name in the top bar opens a small menu with the account pages and the sign-out button. */
function accountMenu(user, items) {
  const fullName = user.firstName + " " + user.lastName;
  const panel = el("div", { className: "account-menu", attrs: { id: "account-menu", hidden: true } }, [
    el("div", { className: "account-head" }, [
      el("strong", { className: "account-name", text: fullName }),
      el("span", { text: user.email || "" }),
    ]),
    ...items.map((item) => menuLink(item)),
    el("button", { text: "Çıkış yap", attrs: { type: "button" }, on: { click: signOut } }),
  ]);
  const toggle = el("button", {
    className: "account-toggle",
    attrs: { type: "button", "aria-haspopup": "true", "aria-expanded": "false", "aria-controls": "account-menu" },
  }, [
    el("span", { className: "avatar", text: initials(user), attrs: { "aria-hidden": "true" } }),
    el("span", { text: user.firstName }),
    el("span", { className: "chevron", attrs: { "aria-hidden": "true" } }),
  ]);
  bindPopup(toggle, panel, ".account");
  return el("div", { className: "account" }, [toggle, panel]);
}

function setCartCount(badge, animate) {
  const count = itemCount(loadCart());
  badge.textContent = count > 0 ? String(count) : "";
  badge.hidden = count === 0;
  if (animate && count > 0) {
    badge.classList.remove("bump");
    // Restarts the animation when the counter changes twice in a row.
    void badge.offsetWidth;
    badge.classList.add("bump");
  }
}

/** Redraws the cart counter of the menu after the cart changed. */
export function updateCartCounter() {
  const badge = document.querySelector('.menu a[href="/cart.html"] .cart-count');
  if (badge) {
    setCartCount(badge, true);
  }
}

async function signOut(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await api.post("/auth/logout");
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) {
      button.disabled = false;
      showPageError(error instanceof ApiError ? error.detail : MESSAGES.unexpected);
      return;
    }
  }
  // The cart belongs to this sign-in; the next user of the browser tab starts with an empty one.
  clearCart();
  window.location.assign("/login.html");
}

/** Shows an error that concerns the whole page, above its content. */
export function showPageError(text) {
  const main = document.getElementById("main");
  if (!main) {
    return;
  }
  let box = document.getElementById("page-error");
  if (!box) {
    box = el("div", { className: "message message-error", attrs: { id: "page-error", role: "alert" } });
    main.prepend(box);
  }
  box.replaceChildren(el("p", { text }));
}

export const ACCESS_DENIED = "Bu sayfaya erişim yetkiniz yok.";

/** Whether the server refused the page itself: no right (403) or nothing behind the id in the address (404). */
export function isAccessError(error) {
  return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

/**
 * Replaces the content of the page with the server's refusal; only the page title stays. The menu only hides links,
 * so a page opened by its address relies on this answer of the server.
 */
export function showAccessDenied(error) {
  const main = document.getElementById("main");
  if (!main) {
    return;
  }
  const title = main.querySelector("h1");
  const text = error.status === 404 ? "İstenen kayıt bulunamadı veya bu sayfaya erişim yetkiniz yok." : ACCESS_DENIED;
  const box = el("div", { className: "message message-error", attrs: { id: "page-error", role: "alert" } }, [
    el("p", { text }),
  ]);
  main.replaceChildren(...(title ? [title] : []), box);
}
