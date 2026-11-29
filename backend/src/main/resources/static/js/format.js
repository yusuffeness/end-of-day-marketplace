// Turkish labels and formats, kept in one place.

export const ORDER_STATUS_LABELS = Object.freeze({
  ONAYLANDI: "Onaylandı, teslim bekliyor",
  TESLIM_EDILDI: "Teslim edildi",
  IPTAL_EDILDI: "İptal edildi",
  TESLIM_ALINMADI: "Teslim alınmadı",
});

export const BUSINESS_TYPE_LABELS = Object.freeze({
  FIRIN: "Fırın",
  KAFE: "Kafe",
  RESTORAN: "Restoran",
});

export const ROLE_LABELS = Object.freeze({
  MUSTERI: "Müşteri",
  ISLETME_YETKILISI: "İşletme yetkilisi",
  YONETICI: "Yönetici",
});

export const APPROVAL_STATUS_LABELS = Object.freeze({
  BEKLEMEDE: "Onay bekliyor",
  ONAYLANDI: "Onaylandı",
  REDDEDILDI: "Reddedildi",
});

export const LISTING_STATUS_LABELS = Object.freeze({
  AKTIF: "Aktif",
  PASIF: "Pasif",
});

export function approvalStatusLabel(status) {
  return APPROVAL_STATUS_LABELS[status] || status;
}

export function listingStatusLabel(status) {
  return LISTING_STATUS_LABELS[status] || status;
}

export function activeLabel(active) {
  return active ? "Aktif" : "Pasif";
}

export function orderStatusLabel(status) {
  return ORDER_STATUS_LABELS[status] || status;
}

export function businessTypeLabel(type) {
  return BUSINESS_TYPE_LABELS[type] || type;
}

const MONEY = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" });

/** Amounts arrive as strings with two decimals ("120.00"); they are only converted to a number for display. */
export function formatMoney(amount) {
  if (amount === null || amount === undefined || amount === "") {
    return "";
  }
  return MONEY.format(Number(amount));
}

/** An amount string such as "60.00" as whole kuruş, so that totals are added without floating-point errors. */
export function toKurus(amount) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(amount));
  if (!match) {
    return 0;
  }
  return Number(match[1]) * 100 + Number((match[2] || "0").padEnd(2, "0"));
}

export function formatKurus(kurus) {
  return MONEY.format(kurus / 100);
}

const TIME_ZONE = "Europe/Istanbul";
const DATE_TIME = new Intl.DateTimeFormat("tr-TR", { timeZone: TIME_ZONE, dateStyle: "medium", timeStyle: "short" });
const TIME = new Intl.DateTimeFormat("tr-TR", { timeZone: TIME_ZONE, timeStyle: "short" });
const DATE = new Intl.DateTimeFormat("tr-TR", { timeZone: TIME_ZONE, dateStyle: "medium" });

/**
 * The API sends local Istanbul times without an offset ("2026-10-14T19:00:00"). Turkey keeps UTC+03:00 all year, so
 * the offset is added to get the real instant, which is then shown in the Europe/Istanbul time zone whatever the
 * time zone of the browser is.
 */
function instant(localDateTime) {
  return new Date(localDateTime + "+03:00");
}

export function formatDateTime(localDateTime) {
  return localDateTime ? DATE_TIME.format(instant(localDateTime)) : "";
}

/** An ISO date ("2026-10-14") as "14 Eki 2026". */
export function formatDate(isoDate) {
  return isoDate ? DATE.format(instant(isoDate + "T12:00:00")) : "";
}

const ISO_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Today in Istanbul as an ISO date, whatever the time zone of the browser is. */
export function todayIso() {
  return ISO_DATE.format(new Date());
}

/** The first day of the current month in Istanbul as an ISO date. */
export function monthStartIso() {
  return todayIso().slice(0, 8) + "01";
}

/** Whether a local Istanbul date-time ("2026-10-14T19:00:00") lies in the future. */
export function isFuture(localDateTime) {
  return instant(localDateTime).getTime() > Date.now();
}

/** "14 Eki 2026 19:00 – 21:00", or both full date-times when the window spans two days. */
export function formatWindow(start, end) {
  if (!start || !end) {
    return "";
  }
  if (start.slice(0, 10) === end.slice(0, 10)) {
    return DATE.format(instant(start)) + " " + TIME.format(instant(start)) + " – " + TIME.format(instant(end));
  }
  return formatDateTime(start) + " – " + formatDateTime(end);
}

/** "19:00 – 20:00": only the times of a pickup window, for places where the day is clear. */
export function formatTimes(start, end) {
  if (!start || !end) {
    return "";
  }
  return TIME.format(instant(start)) + " – " + TIME.format(instant(end));
}

/** "19:00" of a local Istanbul date-time. */
export function formatTime(localDateTime) {
  return localDateTime ? TIME.format(instant(localDateTime)) : "";
}

function durationText(milliseconds) {
  const minutes = Math.max(1, Math.round(milliseconds / 60000));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return rest + " dk";
  }
  return rest === 0 ? hours + " sa" : hours + " sa " + rest + " dk";
}

const DAY_SCALE = 6 * 60 * 60 * 1000;

/**
 * Where the current moment stands against a pickup window: a short text for the card ("başlamasına 1 sa 12 dk",
 * "bitmesine 25 dk", "sona erdi") and the share of the bar that is still filled (1 = plenty of time, 0 = over).
 * The bar is a visual hint: it empties over the six hours before the end of the window.
 */
export function windowState(start, end) {
  if (!start || !end) {
    return { text: "", share: 0 };
  }
  const now = Date.now();
  const startAt = instant(start).getTime();
  const endAt = instant(end).getTime();
  const share = Math.min(1, Math.max(0, (endAt - now) / DAY_SCALE));
  if (now < startAt) {
    return { text: "başlamasına " + durationText(startAt - now), share };
  }
  if (now < endAt) {
    return { text: "bitmesine " + durationText(endAt - now), share };
  }
  return { text: "sona erdi", share: 0 };
}

/** The discount of a sale price against the normal price, in whole percent. */
export function discountPercent(salePrice, normalPrice) {
  const sale = toKurus(salePrice);
  const normal = toKurus(normalPrice);
  return normal > 0 ? Math.round(((normal - sale) * 100) / normal) : 0;
}
