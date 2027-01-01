import type { MapDefinition } from "../../MapDefinition";
import artwork from "./cover.webp";
import "./card.css";

export default {
  title: "Munchkinland",
  artwork,
  order: 40,
  backgroundShade: "rgb(26 9 48 / 32%)",
  sunlightDirection: [0.52, -0.8, -0.64],
  theme: {
    accent: "#ffe689",
    title: "#ffe68a",
    buttonText: "#35204d",
    buttonBorder: "#ffeaba",
    buttonBackground: "linear-gradient(#fee698, #ffb457)",
    buttonHover: "#fff3b3",
  },
  async create(context) {
    const { createMunchkinland } = await import("./Munchkinland");
    return createMunchkinland(context);
  },
} satisfies MapDefinition;
