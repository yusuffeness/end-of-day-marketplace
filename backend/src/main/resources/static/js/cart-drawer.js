// A panel that slides in from the right after a package was added to the cart. It shows what the cart holds and
// leads to the cart page, where the order is confirmed; the cart itself is changed only on that page.

import { loadCart, totalKurus } from "./cart.js";
import { el } from "./dom.js";
import { formatKurus, formatMoney, formatTimes } from "./format.js";

let open = null;

/** Opens the panel; the item of addedListingId is highlighted. */
export function openCartDrawer(addedListingId, addedText) {
  closeCartDrawer(true);
  const cart = loadCart();
  const previousFocus = document.activeElement;

  const close = () => closeCartDrawer(false);
  const backdrop = el("div", { className: "drawer-backdrop", on: { click: close } });
  const items = cart.items.map((item) =>
    el("div", { className: item.listingId === addedListingId ? "drawer-item new" : "drawer-item" }, [
      el("strong", { text: item.title }),
      el("span", { className: "amount", text: formatMoney(Number(item.salePrice) * item.quantity) }),
      el("small", { text: formatTimes(item.pickupStart, item.pickupEnd) + " teslim" }),
      el("small", { text: item.quantity + " adet × " + formatMoney(item.salePrice), attrs: { style: "text-align:right" } }),
    ]),
  );
  const closeButton = el("button", {
    className: "drawer-close",
    text: "×",
    attrs: { type: "button", "aria-label": "Kapat" },
    on: { click: close },
  });
  const panel = el("aside", {
    className: "drawer",
    attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "drawer-title" },
  }, [
    el("header", { className: "drawer-head" }, [el("h2", { text: "Sepet", attrs: { id: "drawer-title" } }), closeButton]),
    el("div", { className: "drawer-body" }, [
      el("div", { className: "message message-success", attrs: { role: "status" } }, [el("p", { text: addedText })]),
      el("p", { className: "drawer-business", text: "İşletme: " + (cart.businessName || "") }),
      ...items,
    ]),
    el("footer", { className: "drawer-foot" }, [
      el("p", { className: "drawer-total" }, [el("span", { text: "Toplam" }), el("b", { text: formatKurus(totalKurus(cart)) })]),
      el("a", { className: "button button-large button-block", text: "Sepete git ve siparişi onayla", attrs: { href: "/cart.html" } }),
      el("button", {
        className: "button button-secondary button-block",
        text: "Alışverişe devam et",
        attrs: { type: "button", style: "margin-top:0.5rem" },
        on: { click: close },
      }),
    ]),
  ]);

  const onKey = (event) => {
    if (event.key === "Escape") {
      close();
    }
  };
  document.addEventListener("keydown", onKey);
  document.body.append(backdrop, panel);
  closeButton.focus();
  open = { backdrop, panel, onKey, previousFocus };
}

export function closeCartDrawer(immediately) {
  if (!open) {
    return;
  }
  const { backdrop, panel, onKey, previousFocus } = open;
  open = null;
  document.removeEventListener("keydown", onKey);
  const remove = () => {
    backdrop.remove();
    panel.remove();
  };
  if (immediately || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    remove();
  } else {
    backdrop.classList.add("closing");
    panel.classList.add("closing");
    panel.addEventListener("animationend", remove, { once: true });
  }
  if (previousFocus && previousFocus.focus) {
    previousFocus.focus();
  }
}
