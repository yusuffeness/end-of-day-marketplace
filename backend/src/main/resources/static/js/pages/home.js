// Customer home page: the purchasable listings (GET /listings) with filters and pages. The filters and the page are
// kept in the query string of the address, so a reload or a shared link shows the same result.

import { api } from "../api.js";
import { clear, clearFieldErrors, el, hideMessage, loading, setFieldError, showError, showMessage } from "../dom.js";
import {
  businessTypeLabel,
  discountPercent,
  formatMoney,
  formatTime,
  formatTimes,
  formatWindow,
  windowState,
} from "../format.js";
import { startPage } from "../layout.js";

const PAGE_SIZE = 12;
const FILTERS = ["city", "district", "type", "minPrice", "maxPrice"];
const PRICE = /^\d{1,8}([.,]\d{1,2})?$/;

const form = document.getElementById("filters");
const list = document.getElementById("listings");
const message = document.getElementById("listings-message");
const count = document.getElementById("result-count");
const pager = document.getElementById("pager");
const pageInfo = document.getElementById("page-info");
const previous = document.getElementById("previous-page");
const next = document.getElementById("next-page");

function currentQuery() {
  const params = new URLSearchParams(window.location.search);
  const query = {};
  for (const name of FILTERS) {
    const value = params.get(name);
    if (value) {
      query[name] = value;
    }
  }
  const page = Number.parseInt(params.get("page") || "0", 10);
  query.page = Number.isInteger(page) && page >= 0 ? page : 0;
  return query;
}

function fillForm(query) {
  for (const name of FILTERS) {
    form.elements.namedItem(name).value = query[name] || "";
  }
}

function writeAddress(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== "" && value !== undefined && !(name === "page" && value === 0)) {
      params.set(name, String(value));
    }
  }
  const search = params.toString();
  window.history.pushState(null, "", window.location.pathname + (search ? "?" + search : ""));
}

/** Reads the form; returns null and marks the fields when a price is not a valid amount. */
function readForm() {
  clearFieldErrors(form);
  const query = {};
  let valid = true;
  for (const name of FILTERS) {
    const value = form.elements.namedItem(name).value.trim();
    if (!value) {
      continue;
    }
    if (name === "minPrice" || name === "maxPrice") {
      if (!PRICE.test(value)) {
        setFieldError(form, name, "Geçerli bir tutar giriniz, örneğin 50 veya 49,90.");
        valid = false;
        continue;
      }
      query[name] = value.replace(",", ".");
    } else {
      query[name] = value;
    }
  }
  if (valid && query.minPrice && query.maxPrice && Number(query.minPrice) > Number(query.maxPrice)) {
    setFieldError(form, "maxPrice", "En yüksek fiyat, en düşük fiyattan küçük olamaz.");
    valid = false;
  }
  return valid ? query : null;
}

const LOW_STOCK = 3;

function listingCard(listing, index) {
  const link = el("a", { text: listing.title, attrs: { href: "/listing.html?id=" + encodeURIComponent(listing.id) } });
  const discount = discountPercent(listing.salePrice, listing.normalPrice);
  const state = windowState(listing.pickupStart, listing.pickupEnd);
  const low = listing.remainingQuantity <= LOW_STOCK;
  const card = el("li", { className: "card" }, [
    el("div", { className: "card-top" }, [
      el("span", { className: "type-chip", text: businessTypeLabel(listing.businessType) }),
      discount > 0 ? el("span", { className: "discount", text: "%" + discount + " indirim" }) : null,
    ]),
    el("h3", { className: "card-title" }, [link]),
    el("p", { className: "card-business", text: listing.businessName }),
    el("p", { className: "card-place", text: listing.district + ", " + listing.city }),
    el("p", { className: "price" }, [
      el("span", { className: "price-sale", text: formatMoney(listing.salePrice) }),
      el("s", { className: "price-normal", text: formatMoney(listing.normalPrice) }),
    ]),
    el("div", { className: "card-foot" }, [
      el("p", { className: "window-row", attrs: { title: "Teslim alma: " + formatWindow(listing.pickupStart, listing.pickupEnd) } }, [
        el("span", {}, ["Teslim ", el("strong", { text: formatTimes(listing.pickupStart, listing.pickupEnd) })]),
        el("span", { text: state.text }),
      ]),
      el("div", { className: "window-bar", attrs: { "aria-hidden": "true" } }, [
        el("i", { attrs: { style: "width:" + Math.round(state.share * 100) + "%" } }),
      ]),
      el("p", {
        className: low ? "stock stock-low" : "stock",
        text: low ? "Son " + listing.remainingQuantity + " adet" : listing.remainingQuantity + " adet kaldı",
      }),
    ]),
  ]);
  card.style.setProperty("--i", String(index));
  return card;
}

/** The three numbers of the hero, from the listings of the current page and the total count. */
function showStats(page) {
  const stats = document.getElementById("hero-stats");
  if (page.totalItems === 0) {
    stats.hidden = true;
    return;
  }
  const discounts = page.items.map((listing) => discountPercent(listing.salePrice, listing.normalPrice));
  const average = Math.round(discounts.reduce((sum, value) => sum + value, 0) / Math.max(1, discounts.length));
  const first = page.items.map((listing) => listing.pickupStart).sort()[0];
  document.getElementById("stat-count").textContent = String(page.totalItems);
  document.getElementById("stat-discount").textContent = "%" + average;
  document.getElementById("stat-first").textContent = formatTime(first);
  stats.hidden = false;
}

let firstLoad = true;

async function load() {
  const query = currentQuery();
  fillForm(query);
  hideMessage(message);
  count.hidden = true;
  pager.hidden = true;
  loading(list);
  let page;
  try {
    page = await api.get("/listings", { ...query, size: PAGE_SIZE });
  } catch (error) {
    clear(list);
    showError(message, error);
    return;
  }
  clear(list);
  if (page.items.length === 0) {
    showMessage(message, "info", page.totalItems > 0 ? "Bu sayfada paket yok." : "Şu an alınabilir paket yok.");
  }
  page.items.forEach((listing, index) => list.append(listingCard(listing, index)));
  // The cards come in one after the other only on the first load of the page.
  list.classList.toggle("enter", firstLoad);
  firstLoad = false;
  if (page.page === 0 && !Object.keys(currentQuery()).some((name) => name !== "page")) {
    showStats(page);
  }
  count.textContent = page.totalItems + " paket bulundu";
  count.hidden = page.totalItems === 0;
  const pages = Math.max(1, Math.ceil(page.totalItems / page.size));
  pageInfo.textContent = "Sayfa " + (page.page + 1) + " / " + pages;
  previous.disabled = page.page === 0;
  next.disabled = page.page + 1 >= pages;
  pager.hidden = pages <= 1;
}

function goToPage(delta) {
  const query = currentQuery();
  query.page = Math.max(0, query.page + delta);
  writeAddress(query);
  load();
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const query = readForm();
  if (query) {
    writeAddress(query);
    load();
  }
});

document.getElementById("reset-filters").addEventListener("click", () => {
  form.reset();
  clearFieldErrors(form);
  writeAddress({});
  load();
});

previous.addEventListener("click", () => goToPage(-1));
next.addEventListener("click", () => goToPage(1));
window.addEventListener("popstate", load);

if (await startPage()) {
  await load();
}
