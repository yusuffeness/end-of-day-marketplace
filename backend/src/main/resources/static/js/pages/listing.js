// Listing details (GET /listings/{id}) and adding the package to the cart. The cart holds the packages of one business;
// a package of another business replaces the cart only after the user agrees.

import { api } from "../api.js";
import { clearFieldErrors, hideMessage, loading, setFieldError, showError, showMessage } from "../dom.js";
import { businessTypeLabel, discountPercent, formatMoney, formatTimes, formatWindow, windowState } from "../format.js";
import { openCartDrawer } from "../cart-drawer.js";
import { addToCart, isOtherBusiness, loadCart, quantityOf } from "../cart.js";
import { startPage, updateCartCounter } from "../layout.js";

const message = document.getElementById("listing-message");
const article = document.getElementById("listing");
const form = document.getElementById("add-form");
const addMessage = document.getElementById("add-message");
const quantityInput = document.getElementById("quantity");

const REPLACE_QUESTION =
  "Sepetinizde başka bir işletmenin paketleri var. Bir siparişte yalnızca tek işletmenin paketleri olabilir.\n\n" +
  "Sepet boşaltılıp yeni işletmeden devam edilsin mi?";

let listing = null;

function text(id, value) {
  document.getElementById(id).textContent = value;
}

function render() {
  text("listing-title", listing.title);
  document.title = listing.title + " · Gün Sonu";
  text("listing-type", businessTypeLabel(listing.businessType));
  text("listing-business", listing.businessName + ", " + listing.district);
  text("listing-sale-price", formatMoney(listing.salePrice));
  text("listing-normal-price", formatMoney(listing.normalPrice));
  const discount = discountPercent(listing.salePrice, listing.normalPrice);
  text("listing-discount", discount > 0 ? "%" + discount + " indirim" : "");
  text("listing-description", listing.description);
  text("listing-allergens", listing.allergenInfo);
  text("listing-remaining", listing.remainingQuantity + " adet");
  text("listing-window", formatWindow(listing.pickupStart, listing.pickupEnd));
  text("listing-address", listing.address + ", " + listing.district + ", " + listing.city);
  text("listing-phone", listing.phone);
  const state = windowState(listing.pickupStart, listing.pickupEnd);
  text("listing-times", formatTimes(listing.pickupStart, listing.pickupEnd));
  text("listing-left", state.text);
  document.getElementById("listing-bar").style.width = Math.round(state.share * 100) + "%";
  const available = listing.status === "AKTIF" && listing.remainingQuantity > 0;
  form.hidden = !available;
  quantityInput.max = String(listing.remainingQuantity);
  if (!available) {
    showMessage(addMessage, "info", "Bu paket şu an satışta değil.");
  }
  article.hidden = false;
}

function step(delta) {
  const current = Number.parseInt(quantityInput.value, 10) || 1;
  const max = listing ? listing.remainingQuantity : 1;
  quantityInput.value = String(Math.min(Math.max(1, current + delta), Math.max(1, max)));
}

document.getElementById("quantity-down").addEventListener("click", () => step(-1));
document.getElementById("quantity-up").addEventListener("click", () => step(1));

form.addEventListener("submit", (event) => {
  event.preventDefault();
  clearFieldErrors(form);
  hideMessage(addMessage);
  const quantity = Number(quantityInput.value);
  if (!Number.isInteger(quantity) || quantity < 1) {
    setFieldError(form, "quantity", "Adet en az 1 olmalıdır.");
    return;
  }
  let cart = loadCart();
  let replace = false;
  if (isOtherBusiness(cart, listing)) {
    if (!window.confirm(REPLACE_QUESTION)) {
      return;
    }
    replace = true;
    cart = { items: [] };
  }
  const inCart = replace ? 0 : quantityOf(cart, listing.id);
  if (!addToCart(listing, quantity, { replace })) {
    const left = listing.remainingQuantity - inCart;
    setFieldError(
      form,
      "quantity",
      left > 0
        ? "Bu paketten en fazla " + left + " adet daha ekleyebilirsiniz."
        : "Bu paketin kalan adetlerinin hepsi zaten sepetinizde.",
    );
    return;
  }
  updateCartCounter();
  openCartDrawer(listing.id, listing.title + ", " + quantity + " adet sepete eklendi.");
});

async function load() {
  const id = new URLSearchParams(window.location.search).get("id");
  if (!id || !/^\d+$/.test(id)) {
    showMessage(message, "error", "Paket bulunamadı.");
    return;
  }
  loading(message);
  message.hidden = false;
  try {
    listing = await api.get("/listings/" + id);
  } catch (error) {
    showError(message, error);
    return;
  }
  hideMessage(message);
  render();
}

if (await startPage()) {
  await load();
}
