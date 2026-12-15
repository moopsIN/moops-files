// Moops, the mascot: a small, calm companion in the bottom-right card.
// Idle: breathes, sways its sprout, blinks now and then, dozes after a quiet spell.
// Reacts to hover, click and file actions through the reaction queue (mascot-queue.ts).
// Anything in the app can trigger a reaction with `moops("copy")` — no import of the app needed.
import { createReactionQueue, type Reaction } from "./mascot-queue";

const EVENT = "moops:react";
const DOZE_AFTER_MS = 75_000;

/** Ask Moops to react. Safe to call even if the mascot is hidden or not mounted. */
export function moops(r: Reaction): void {
  document.dispatchEvent(new CustomEvent<Reaction>(EVENT, { detail: r }));
}

/** Mascot colours (curated like folder colours, decided 2026-12-15). Olive is Moops' own. */
export const MOOPS_COLOURS: { name: string; hex: string }[] = [
  { name: "Olive", hex: "#5f7d3a" }, { name: "Forest", hex: "#3f6b45" }, { name: "Sage", hex: "#7f9d62" },
  { name: "Teal", hex: "#2f8379" }, { name: "Sky", hex: "#4a83c4" }, { name: "Plum", hex: "#7f5aa8" },
  { name: "Berry", hex: "#b4506f" }, { name: "Coral", hex: "#d06a52" }, { name: "Honey", hex: "#c6952f" },
  { name: "Slate", hex: "#56607a" },
];

/** The drawing: separate groups so each part can move on its own. */
export const MOOPS_SVG = `<svg class="mo" viewBox="0 0 120 124" aria-hidden="true">
  <ellipse class="mo-shadow" cx="60" cy="116" rx="27" ry="4.5"/>
  <g class="mo-all">
    <g class="mo-feet">
      <ellipse class="mo-dark" cx="49" cy="109" rx="8" ry="5"/>
      <ellipse class="mo-dark" cx="71" cy="109" rx="8" ry="5"/>
    </g>
    <g class="mo-arm mo-arm-l"><path class="mo-limb" d="M24 76 L14 85"/><circle class="mo-dark" cx="13" cy="86" r="4.2"/></g>
    <g class="mo-arm mo-arm-r"><path class="mo-limb" d="M96 76 L106 85"/><circle class="mo-dark" cx="107" cy="86" r="4.2"/></g>
    <g class="mo-sprout">
      <path class="mo-stem" d="M60 25 C60 18 61 13 64 8"/>
      <path class="mo-leaf" d="M63 9 C56 3 49 4 47 9 C52 13 58 13 63 9 Z"/>
      <path class="mo-leaf" d="M64 9 C70 2 78 2 81 6 C76 11 69 12 64 9 Z"/>
    </g>
    <g class="mo-body">
      <path class="mo-skin" d="M60 24 C87 24 100 46 100 70 C100 95 83 108 60 108 C37 108 20 95 20 70 C20 46 33 24 60 24 Z"/>
      <ellipse class="mo-belly" cx="60" cy="90" rx="27" ry="13"/>
      <ellipse class="mo-gloss" cx="41" cy="42" rx="12" ry="6" transform="rotate(-24 41 42)"/>
      <circle class="mo-gloss" cx="54" cy="33" r="2.6"/>
      <g class="mo-face">
        <ellipse class="mo-cheek" cx="37" cy="77" rx="7" ry="4"/>
        <ellipse class="mo-cheek" cx="83" cy="77" rx="7" ry="4"/>
        <g class="mo-eyes">
          <g class="mo-eye"><circle cx="47" cy="64" r="7"/><circle class="mo-shine" cx="49.5" cy="61" r="2.4"/><circle class="mo-shine" cx="44.6" cy="67" r="1.1"/></g>
          <g class="mo-eye"><circle cx="73" cy="64" r="7"/><circle class="mo-shine" cx="75.5" cy="61" r="2.4"/><circle class="mo-shine" cx="70.6" cy="67" r="1.1"/></g>
        </g>
        <path class="mo-mouth mo-mouth-w" d="M54 75 q3 3.4 6 0 q3 3.4 6 0"/>
        <ellipse class="mo-mouth mo-mouth-o" cx="60" cy="77" rx="3.2" ry="3.8"/>
        <path class="mo-mouth mo-mouth-sad" d="M55 79 q5 -4 10 0"/>
        <path class="mo-sleep-eyes" d="M41 65 q6 4 12 0 M67 65 q6 4 12 0"/>
      </g>
    </g>
    <path class="mo-sweat" d="M95 46 c3 4 4 7 1.5 8.6 c-2.4 1.5 -5 -0.5 -4.3 -3 c0.4 -1.6 1.5 -3.4 2.8 -5.6 Z"/>
    <g class="mo-sparkles"><path d="M101 30 l1.4 3.6 3.6 1.4 -3.6 1.4 -1.4 3.6 -1.4 -3.6 -3.6 -1.4 3.6 -1.4 Z"/><path d="M16 40 l1 2.6 2.6 1 -2.6 1 -1 2.6 -1 -2.6 -2.6 -1 2.6 -1 Z"/></g>
    <g class="mo-zzz"><text x="94" y="30">z</text><text x="102" y="20">z</text></g>
  </g>
</svg>`;

export interface Mascot {
  setVisible: (on: boolean) => void;
  destroy: () => void;
}

export function mountMascot(card: HTMLElement): Mascot {
  card.innerHTML = `<button type="button" class="mo-btn" aria-label="Moops, say hi" title="Moops">${MOOPS_SVG}</button>`;
  const btn = card.querySelector<HTMLButtonElement>(".mo-btn")!;
  const svg = card.querySelector<SVGSVGElement>(".mo")!;

  let dozing = false;
  let lastActive = Date.now();
  const queue = createReactionQueue({
    apply: (r) => {
      if (r) svg.dataset.act = r;
      else delete svg.dataset.act;
    },
  });
  const react = (r: Reaction) => {
    lastActive = Date.now();
    if (dozing) {
      dozing = false;
      svg.classList.remove("dozing");
      queue.play("wake");
    }
    queue.play(r);
  };

  // Blink at random, a little irregular, like a living thing.
  let blinkTimer = 0;
  const blink = () => {
    if (!dozing) {
      svg.classList.add("blink");
      setTimeout(() => svg.classList.remove("blink"), 160);
    }
    blinkTimer = window.setTimeout(blink, 2800 + Math.random() * 3600);
  };
  blinkTimer = window.setTimeout(blink, 1800);

  // Doze after a quiet spell; any activity in the window wakes it up.
  const dozeTimer = window.setInterval(() => {
    if (!dozing && !queue.playing && Date.now() - lastActive > DOZE_AFTER_MS) {
      dozing = true;
      svg.classList.add("dozing");
    }
  }, 5000);
  const wakeOnActivity = () => {
    lastActive = Date.now();
    if (dozing) {
      dozing = false;
      svg.classList.remove("dozing");
      queue.play("wake");
    }
  };
  addEventListener("pointerdown", wakeOnActivity, true);
  addEventListener("keydown", wakeOnActivity, true);

  const onReact = (e: Event) => react((e as CustomEvent<Reaction>).detail);
  document.addEventListener(EVENT, onReact);
  btn.addEventListener("pointerenter", () => react("hover"));
  btn.addEventListener("click", () => react("click"));

  return {
    setVisible(on) { card.hidden = !on; },
    destroy() {
      clearTimeout(blinkTimer);
      clearInterval(dozeTimer);
      document.removeEventListener(EVENT, onReact);
      removeEventListener("pointerdown", wakeOnActivity, true);
      removeEventListener("keydown", wakeOnActivity, true);
    },
  };
}
