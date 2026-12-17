"use strict";

const viewer = document.querySelector("dialog");
if (viewer.showModal) {
  const box = viewer.querySelector(".viewer");
  const caption = viewer.querySelector("#titulek");
  viewer.querySelector("button").addEventListener("click", () => viewer.close());
  viewer.addEventListener("click", event => {
    if (event.target === viewer) viewer.close();
  });
  for (const link of document.querySelectorAll(".enlarge")) {
    link.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const image = new Image();
      image.alt = link.querySelector("img").alt;
      image.src = link.href;
      caption.textContent = image.alt;
      box.replaceChildren(image);
      viewer.showModal();
    });
  }
}
