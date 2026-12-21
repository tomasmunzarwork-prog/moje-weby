"use strict";

const menuButton = document.querySelector(".toggle");
const menu = document.querySelector("#menu");
const services = menu.querySelector(".submenu");
const disclosure = services.querySelector("summary");
const menuOpen = () => menuButton.getAttribute("aria-expanded") === "true";

function closeMenu() {
  services.open = false;
  menuButton.setAttribute("aria-expanded", "false");
}
menuButton.hidden = false;
menuButton.addEventListener("click", () => {
  if (menuOpen()) return closeMenu();
  menuButton.setAttribute("aria-expanded", "true");
  disclosure.focus({ preventScroll: true });
});

document.addEventListener("click", event => {
  if (menuButton.contains(event.target)) return;
  if (!menu.contains(event.target) || event.target.closest("a")) closeMenu();
});
document.addEventListener("focusin", event => {
  if (!menu.contains(event.target) && !menuButton.contains(event.target)) closeMenu();
  // Na mobilu by sbalení při zaostření posunulo odkaz ještě před kliknutím.
  else if (!menuOpen() && !services.contains(event.target)) services.open = false;
});
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  if (services.open) {
    services.open = false;
    disclosure.focus();
  } else if (menuOpen()) {
    closeMenu();
    menuButton.focus();
  }
});
function expandService() {
  const panel = document.getElementById(location.hash.slice(1));
  if (panel?.matches("main details")) panel.open = true;
}
window.addEventListener("hashchange", expandService);
const seasons = [...document.querySelectorAll('details[name="sezony"]')];
if (seasons.length === 4) {
  const month = Number(new Intl.DateTimeFormat("en", {month:"numeric",timeZone:"Europe/Prague"}).format(new Date()));
  const current = seasons[(Math.floor(month / 3) + 3) % 4];
  current.querySelector("small").append(" · Právě teď");
  current.open = true;
}
expandService();
