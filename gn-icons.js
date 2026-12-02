/* Player icon + stable local identity. Phone and home pages only (the TV
   pages are ES5 and never import this).

   Who is this player, for anything that wants to attach to a person
   (stats, achievements...):
     profileKey()  "uid:<firebase uid>" when signed in, else "guest:<guestId>"
     guestId()     random 16 hex chars saved on this device, never changes
                   unless site data is cleared
   Icon: one emoji from ICONS, saved here (guests) and, for signed-in
   players, mirrored to users/{uid}/profile by auth.js. Rooms get it as
   players/{uid}/icon. Always run an icon through validIcon() before drawing
   it: other players write that field. */
export const ICONS = [
  "\ud83e\udd8a", "\ud83d\udc3c", "\ud83d\udc38", "\ud83d\udc19", "\ud83e\udd84", "\ud83d\udc2f",
  "\ud83e\udd81", "\ud83d\udc35", "\ud83d\udc27", "\ud83e\udd89", "\ud83d\udc32", "\ud83e\udd96",
  "\ud83d\ude80", "\ud83c\udfb8", "\ud83c\udfae", "\ud83c\udfb2", "\ud83c\udf55", "\ud83c\udf2e",
  "\ud83c\udf69", "\u26a1", "\ud83d\udd25", "\ud83c\udf08", "\ud83d\udc7e", "\ud83e\udd16"
];

const ICON_KEY = "gn-icon";
const GUEST_KEY = "gn-guest-id";

export function validIcon(value) {
  return typeof value === "string" && ICONS.indexOf(value) !== -1 ? value : "";
}

export function getIcon() {
  try { return validIcon(localStorage.getItem(ICON_KEY) || ""); }
  catch (e) { return ""; }
}

export function saveIcon(value) {
  const icon = validIcon(value);
  try {
    if (icon) localStorage.setItem(ICON_KEY, icon);
    else localStorage.removeItem(ICON_KEY);
  } catch (e) {}
  try { window.dispatchEvent(new CustomEvent("gn-icon", { detail: icon })); } catch (e) {}
  return icon;
}

export function randomIcon() {
  const bytes = new Uint8Array(1);
  try { crypto.getRandomValues(bytes); } catch (e) { bytes[0] = Math.floor(Math.random() * 256); }
  return ICONS[bytes[0] % ICONS.length];
}

export function guestId() {
  try {
    const have = localStorage.getItem(GUEST_KEY) || "";
    if (/^[a-f0-9]{16}$/.test(have)) return have;
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const next = Array.from(bytes, function (b) { return b.toString(16).padStart(2, "0"); }).join("");
    localStorage.setItem(GUEST_KEY, next);
    return next;
  } catch (e) {
    return "";
  }
}

/* Draw the grid into `root` (a <div>); `onPick(icon)` fires on a tap. Returns
   { set(icon) } to move the highlight. */
export function mountPicker(root, current, onPick) {
  root.textContent = "";
  root.setAttribute("role", "radiogroup");
  root.setAttribute("aria-label", "Pick an icon");
  root.classList.add("icon-grid");
  let on = validIcon(current);
  function paint() {
    const kids = root.children;
    for (let i = 0; i < kids.length; i += 1) {
      const pressed = kids[i].getAttribute("data-icon") === on;
      kids[i].classList.toggle("is-on", pressed);
      kids[i].setAttribute("aria-checked", pressed ? "true" : "false");
    }
  }
  ICONS.forEach(function (icon, i) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.setAttribute("data-icon", icon);
    b.setAttribute("aria-label", "Icon " + (i + 1));
    b.textContent = icon;
    b.addEventListener("click", function () {
      on = icon;
      paint();
      onPick(icon);
    });
    root.appendChild(b);
  });
  paint();
  return { set: function (icon) { on = validIcon(icon); paint(); } };
}

/* HTML-safe markup for an icon next to a name; "" if there isn't a valid one. */
export function iconSpan(value) {
  const icon = validIcon(value);
  return icon ? '<span class="gn-ico" aria-hidden="true">' + icon + "</span>" : "";
}
