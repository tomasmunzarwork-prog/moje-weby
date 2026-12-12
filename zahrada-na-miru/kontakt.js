"use strict";

const toggle = document.querySelector(".toggle");
const header = document.querySelector("header");
const menuOpen = () => toggle.getAttribute("aria-expanded") === "true";
function setMenu(open) {
  toggle.setAttribute("aria-expanded", String(open));
}
toggle.hidden = false;
toggle.addEventListener("click", () => {
  setMenu(!menuOpen());
  if (menuOpen()) document.querySelector("#menu a").focus({preventScroll: true});
});
document.addEventListener("click", event => {
  if (!header.contains(event.target) || event.target.closest("a")) setMenu(false);
});
header.addEventListener("focusout", event => {
  if (event.relatedTarget && !header.contains(event.relatedTarget)) setMenu(false);
});
document.addEventListener("keydown", event => {
  if (menuOpen() && event.key === "Escape") {
    setMenu(false);
    toggle.focus();
  }
});
function expandService() {
  const panel = document.getElementById(location.hash.slice(1));
  if (panel?.matches("details")) panel.open = true;
}
window.addEventListener("hashchange", expandService);
expandService();

const form = document.querySelector("#formular");
const { sluzba, obec, popis } = form.elements;
const preview = document.querySelector("#preview");
const message = document.querySelector("#message");
const send = document.querySelector("#send");
const submit = form.querySelector('[type="submit"]');
const feedback = form.querySelector('[role="status"]');
const defaultHint = popis.placeholder;
form.hidden = false;

function invalidateDraft() {
  preview.hidden = true;
  submit.hidden = false;
  feedback.textContent = "";
  send.removeAttribute("href");
  popis.placeholder = sluzba.selectedOptions[0]?.dataset.hint || defaultHint;
}
form.addEventListener("input", invalidateDraft);
sluzba.addEventListener("change", invalidateDraft);
for (const link of document.querySelectorAll("[data-service]")) {
  link.addEventListener("click", () => {
    sluzba.value = link.dataset.service;
    invalidateDraft();
  });
}
for (const field of [obec, popis]) {
  field.addEventListener("input", () => {
    field.setCustomValidity(field.value && !field.value.trim() ? "Vyplňte prosím toto pole." : "");
  });
}
form.addEventListener("submit", event => {
  event.preventDefault();
  const service = sluzba.selectedOptions[0].textContent;
  const subject = "Poptávka – " + service + " – " + obec.value.trim();
  message.value = [
    "Dobrý den, pane Kusý,", "",
    "mám zájem o zahradnické práce.",
    "Služba: " + service,
    "Obec: " + obec.value.trim(), "",
    popis.value.trim(), "", "Děkuji a přeji hezký den."
  ].join("\n");
  send.href = document.querySelector("#mail").href + "?subject=" +
    encodeURIComponent(subject) + "&body=" + encodeURIComponent(message.value);
  preview.hidden = false;
  submit.hidden = true;
  message.focus();
});
document.querySelector("#copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(message.value);
    feedback.textContent = "Text poptávky je zkopírovaný.";
  } catch {
    message.focus();
    message.select();
    feedback.textContent = "Text je označený. Zkopírujte ho v nabídce zařízení.";
  }
});
