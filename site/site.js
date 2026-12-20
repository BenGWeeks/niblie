// All examples are static. No client account, network API or storage is needed.
function choices(controls, swipeArea) {
  const buttons = Array.from(controls.querySelectorAll("button"));
  const items = buttons.map((button) =>
    document.getElementById(button.getAttribute("aria-controls")),
  );
  let active = 0;
  function select(index, focus = false) {
    active = (index + buttons.length) % buttons.length;
    buttons.forEach((button, i) => {
      button.setAttribute("aria-pressed", String(i === active));
      items[i].hidden = i !== active;
    });
    if (focus) buttons[active].focus({ preventScroll: true });
  }

  buttons.forEach((button, i) => {
    button.addEventListener("click", () => select(i));
  });
  controls.addEventListener("keydown", (event) => {
    const shifts = {
      ArrowRight: active + 1,
      ArrowLeft: active - 1,
      Home: 0,
      End: buttons.length - 1,
    };
    if (
      Object.hasOwn(shifts, event.key) &&
      !event.altKey &&
      !event.metaKey &&
      !event.ctrlKey
    ) {
      event.preventDefault();
      select(shifts[event.key], true);
    }
  });
  select(0);
  controls.hidden = false;
  if (!swipeArea) return;
  let start;
  swipeArea.addEventListener("pointerdown", (event) => {
    start = event.isPrimary && event.pointerType !== "mouse" ? event : null;
  });
  swipeArea.addEventListener("pointercancel", () => {
    start = null;
  });
  swipeArea.addEventListener("pointerup", (event) => {
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.clientX,
      dy = event.clientY - start.clientY;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 2)
      select(active + (dx < 0 ? 1 : -1));
    start = null;
  });
}
choices(document.querySelector(".times"), document.querySelector(".scenes"));
choices(document.querySelector(".views"));
document.body.classList.add("tour-ready");

const toggle = document.querySelector(".menu-toggle");
const navigation = document.querySelector("#navigation");
const openMenuLabel = toggle.getAttribute("aria-label");
function menu(open) {
  navigation.classList.toggle("open", open);
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute(
    "aria-label",
    open ? toggle.dataset.closeLabel : openMenuLabel,
  );
  toggle.querySelector("use").setAttribute("href", open ? "#close" : "#menu");
}
toggle.addEventListener("click", () => {
  const open = !navigation.classList.contains("open");
  menu(open);
  if (open) navigation.querySelector("a").focus({ preventScroll: true });
});
document.addEventListener("click", (event) => {
  if (!toggle.contains(event.target)) menu(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && navigation.classList.contains("open")) {
    menu(false);
    toggle.focus();
  }
});
const desktop = window.matchMedia("(min-width: 821px)");
desktop.addEventListener?.("change", () => menu(false));
document.body.classList.add("nav-ready");
toggle.hidden = false;

const languageMenu = document.querySelector(".language");
function closeLanguages(event) {
  if (!languageMenu.contains(event.target)) languageMenu.open = false;
}
document.addEventListener("click", closeLanguages);
document.addEventListener("focusin", closeLanguages);
languageMenu.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && languageMenu.open) {
    languageMenu.open = false;
    languageMenu.querySelector("summary").focus();
  }
});
languageMenu.addEventListener("toggle", () => {
  if (languageMenu.open) menu(false);
});
for (const link of languageMenu.querySelectorAll("a")) {
  link.addEventListener("click", () => {
    const hash = location.hash;
    if (["#tour", "#local", "#connections", "#get"].includes(hash))
      link.hash = hash;
    else link.hash = "";
  });
}

const dialog = document.querySelector("dialog");
if (dialog.showModal) {
  const image = dialog.querySelector("img");
  for (const link of document.querySelectorAll(".screenshot")) {
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.shiftKey || event.ctrlKey || event.altKey)
        return;
      event.preventDefault();
      const shot = link.querySelector("img");
      image.src = shot.currentSrc || shot.src;
      image.alt = shot.alt;
      dialog.showModal();
    });
  }
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}
