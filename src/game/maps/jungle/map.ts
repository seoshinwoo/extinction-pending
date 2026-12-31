import type { MapDefinition } from "../../MapDefinition";
import artwork from "./jungle.webp";
import rain from "./rain.m4a";

export default {
  title: "Jungle",
  artwork,
  order: 30,
  ambience: { url: rain, volume: 0.25 },
  sunlightDirection: [0.46, -0.87, 0.54],
  backgroundShade: "rgb(1 26 30 / 30%)",
  theme: {
    accent: "#8ef6be",
    title: "#b5ff92",
    buttonText: "#063629",
    buttonBorder: "#dcffc3",
    buttonBackground: "linear-gradient(#bdff91, #45d8a1)",
    buttonHover: "#d6ffaf",
  },
  async create(context) {
    const { createJungle } = await import("./Jungle");
    return createJungle(context);
  },
} satisfies MapDefinition;
