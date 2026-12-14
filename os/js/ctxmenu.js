// Right-click menus (Cinnamon-style). The page listens for the browser's `contextmenu`
// event, cancels the browser's own menu and shows one of these instead.
// Item: { label, icon?, hint?, action?, checked?, radio?, disabled?, sub?: Item[] } or "-" for a separator.
import { h, icon } from "./util.js";

let open = null; // the root menu element

export function closeMenu() {
  if (!open) return;
  open.remove();
  open = null;
  removeEventListener("pointerdown", outside, true);
  removeEventListener("keydown", keys, true);
  removeEventListener("blur", closeMenu);
  removeEventListener("resize", closeMenu);
}
const outside = (e) => { if (!e.target.closest(".ctx")) closeMenu(); };

function keys(e) {
  if (!open) return;
  const menus = [...document.querySelectorAll(".ctx")];
  const menu = menus.find((m) => m.contains(document.activeElement)) || menus[menus.length - 1];
  const items = [...menu.querySelectorAll(":scope > .ctx-it:not([disabled])")];
  const i = items.indexOf(document.activeElement);
  const go = (n) => items[(n + items.length) % items.length]?.focus();
  if (e.key === "Escape") { e.preventDefault(); if (menu !== open) { menu.remove(); menu.owner?.focus(); } else closeMenu(); }
  else if (e.key === "ArrowDown") { e.preventDefault(); go(i + 1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); go(i < 0 ? -1 : i - 1); }
  else if (e.key === "ArrowRight" && document.activeElement?.dataset.sub) { e.preventDefault(); document.activeElement.openSub(true); }
  else if (e.key === "ArrowLeft" && menu !== open) { e.preventDefault(); menu.remove(); menu.owner?.focus(); }
}

function build(items, x, y, parent) {
  const menu = h("div", { class: "ctx", role: "menu" });
  for (const it of items) {
    if (it === "-") { menu.append(h("div", { class: "ctx-sep", role: "separator" })); continue; }
    if (!it) continue;
    const mark = it.checked === undefined ? (it.icon ? h("span", { class: "ctx-ic", html: icon(it.icon, 14) }) : h("span", { class: "ctx-ic" }))
      : h("span", { class: "ctx-ic ctx-mark" + (it.radio ? " radio" : ""), "aria-hidden": "true" }, it.checked ? (it.radio ? "●" : "✓") : "");
    const el = h("button", {
      class: "ctx-it", role: it.checked === undefined ? "menuitem" : it.radio ? "menuitemradio" : "menuitemcheckbox",
      "aria-checked": it.checked === undefined ? null : String(!!it.checked), disabled: it.disabled ? "" : null, tabindex: "-1",
    }, mark, h("span", { class: "ctx-l" }, it.label), it.sub ? h("span", { class: "ctx-arrow", html: icon("fwd", 12) }) : it.hint ? h("span", { class: "ctx-hint" }, it.hint) : null);
    if (it.sub) {
      el.dataset.sub = "1";
      let child = null;
      el.openSub = (focus) => {
        menu.querySelectorAll(":scope ~ .ctx").forEach((m) => m.remove());
        document.querySelectorAll(".ctx").forEach((m) => { if (m.parentMenu === menu) m.remove(); });
        const r = el.getBoundingClientRect();
        child = build(it.sub, r.right - 2, r.top - 5, menu);
        child.owner = el;
        if (focus) child.querySelector(".ctx-it:not([disabled])")?.focus();
      };
      el.addEventListener("pointerenter", () => el.openSub(false));
      el.addEventListener("click", () => el.openSub(true));
    } else {
      el.addEventListener("pointerenter", () => { document.querySelectorAll(".ctx").forEach((m) => { if (m.parentMenu === menu) m.remove(); }); el.focus({ preventScroll: true }); });
      el.addEventListener("click", () => { closeMenu(); document.querySelectorAll(".ctx").forEach((m) => m.remove()); it.action?.(); });
    }
    menu.append(el);
  }
  menu.parentMenu = parent;
  document.body.append(menu);
  // keep it on screen; a submenu that doesn't fit on the right opens on the left
  const r = menu.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  let left = x, topY = y;
  if (left + r.width > W - 4) left = parent ? parent.getBoundingClientRect().left - r.width + 2 : W - r.width - 4;
  if (topY + r.height > H - 4) topY = Math.max(4, H - r.height - 4);
  Object.assign(menu.style, { left: Math.max(4, left) + "px", top: topY + "px" });
  return menu;
}

export function showMenu(x, y, items) {
  closeMenu();
  document.querySelectorAll(".ctx").forEach((m) => m.remove());
  open = build(items, x, y, null);
  // the root menu also takes its submenus with it when closed
  const root = open, remove = root.remove.bind(root);
  root.remove = () => { document.querySelectorAll(".ctx").forEach((m) => m !== root && m.remove()); remove(); };
  addEventListener("pointerdown", outside, true);
  addEventListener("keydown", keys, true);
  addEventListener("blur", closeMenu);
  addEventListener("resize", closeMenu);
  requestAnimationFrame(() => root.querySelector(".ctx-it:not([disabled])")?.focus({ preventScroll: true }));
  return root;
}
