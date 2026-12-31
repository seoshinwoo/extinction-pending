import {
  defaultAppearance, readAppearance, saveAppearance, trexFiles, type Appearance,
} from "./game/Appearance";
import { hats } from "./game/HatCatalog";
import "./custom.css";

// Row order in custom-items.webp, independent of the display order in the catalogs.
const thumbnails = [
  "default", "tangerine", "reef", "milkshake", "basalt", "corsair", "matcha", "stardust", "domino", "dune",
  "regent", "soda", "melon", "tide", "bolt", "crocodile", "frost", "koi", "honey", "space",
  "mechanic", "wizard", "cowboy", "gat", "pirate", "bob", "straw", "snapback", "cupcake", "chef",
  "crown", "viking", "frog", "bunny", "berry", "daisy", "sushi", "ufo", "fire", "aviator", "beanie",
  "mushroom", "shark", "tophat", "egg", "volcano", "pot", "norse", "mohawk", "apple",
];

export function createCustomMenu() {
  const menu = document.querySelector<HTMLElement>(".front-menu")!;
  const panel = document.querySelector<HTMLElement>(".custom-panel")!;
  const view = document.querySelector<HTMLElement>(".dino-preview")!;
  const openButton = document.querySelector<HTMLButtonElement>("#open-custom")!;
  const apply = panel.querySelector<HTMLButtonElement>("#apply-custom")!;
  const status = panel.querySelector<HTMLElement>("#custom-status")!;
  const tabs = panel.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  const grids = {
    skin: panel.querySelector<HTMLElement>("#skin-grid")!,
    hat: panel.querySelector<HTMLElement>("#hat-grid")!,
  };
  let saved = defaultAppearance;
  let draft = saved;
  let revision = 0;

  function addItem(kind: keyof Appearance, id: string, label: string) {
    const button = document.createElement("button");
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.value = id;
    const index = thumbnails.indexOf(kind === "skin" && !id ? "default" : id);
    if (index >= 0) {
      const image = document.createElement("span");
      image.style.backgroundPosition = `${index % 10 * 100 / 9}% ${Math.floor(index / 10) * 25}%`;
      button.append(image);
    } else if (!id) {
      button.className = "no-hat";
    } else {
      button.textContent = label;
    }
    button.addEventListener("click", () => {
      draft = { ...draft, [kind]: id };
      void update();
    });
    grids[kind].append(button);
  }

  const catalog = trexFiles.catalog().then((data) => {
    saved = draft = readAppearance(data);
    addItem("skin", "", "Default");
    for (const { id, name } of data.skins) addItem("skin", id, name);
    addItem("hat", "", "No hat");
    for (const [id, label] of hats) addItem("hat", id, label);
    return data;
  }).catch((error) => {
    console.error("Could not load the skin catalog.", error);
    return undefined;
  });

  const preview = Promise.all([import("./DinoPreview"), catalog]).then(([module, data]) => {
    if (!data) throw new Error("Missing skin catalog");
    return module.createDinoPreview(view, data);
  });

  async function update() {
    const current = ++revision;
    apply.disabled = true;
    status.textContent = "";
    await catalog;
    if (current !== revision) return;
    for (const kind of ["skin", "hat"] as const) {
      for (const item of grids[kind].querySelectorAll("button")) {
        item.setAttribute("aria-pressed", String(item.value === draft[kind]));
      }
    }
    try {
      const show = await preview;
      if (current !== revision) return;
      await show(draft, !panel.hidden);
      if (current === revision) {
        apply.disabled = draft.skin === saved.skin && draft.hat === saved.hat;
      }
    } catch (error) {
      console.error("Could not display the dinosaur.", error);
      if (current === revision) status.textContent = "Could not load preview.";
    }
  }

  function selectTab(index: number) {
    tabs.forEach((tab, i) => {
      tab.tabIndex = i === index ? 0 : -1;
      tab.setAttribute("aria-selected", String(i === index));
    });
    grids.skin.hidden = index !== 0;
    grids.hat.hidden = index !== 1;
    tabs[index].focus({ preventScroll: true });
    panel.querySelector('.custom-grid:not([hidden]) [aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => selectTab(i));
    tab.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        selectTab(1 - i);
      }
    });
  });

  function showCustom(open: boolean) {
    draft = saved;
    menu.hidden = open;
    panel.hidden = !open;
    document.getElementById(open ? "custom-preview" : "home-preview")!.append(view);
    if (open) {
      selectTab(0);
    } else {
      openButton.focus({ preventScroll: true });
    }
    void update();
  }
  openButton.addEventListener("click", () => showCustom(true));
  panel.querySelector("#close-custom")!.addEventListener("click", () => showCustom(false));
  window.addEventListener("keydown", (event) => {
    if (!panel.hidden && event.key === "Escape") showCustom(false);
  });
  panel.querySelector("#reset-custom")!.addEventListener("click", () => {
    draft = defaultAppearance;
    grids.skin.scrollTop = grids.hat.scrollTop = 0;
    void update();
  });
  apply.addEventListener("click", () => {
    saved = draft;
    apply.disabled = true;
    status.textContent = saveAppearance(saved) ? "Saved" : "Applied for this session only";
  });
  void update();

  return {
    openButton,
    async selection() {
      const data = await catalog;
      return data && { appearance: saved, catalog: data };
    },
  };
}
