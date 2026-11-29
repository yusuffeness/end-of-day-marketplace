// Request ids for the idempotent order and cancellation requests.
//
// crypto.randomUUID exists only in secure contexts (HTTPS or localhost). When the application is opened over plain
// HTTP from another machine, for example http://192.168.1.20:8080 during the demo, the id is built from
// crypto.getRandomValues instead, which every browser offers in every context.

/** A random version 4 UUID, for example "3b241101-e2bb-4255-8caf-4136c566a962". */
export function newRequestId() {
  if (typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  const bytes = window.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
