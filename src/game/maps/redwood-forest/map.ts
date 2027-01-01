import type { MapDefinition } from "../../MapDefinition";
import artwork from "./redwood-forest.webp";

export default {
  title: "Redwood Forest",
  artwork,
  order: 40,
  sunlightDirection: [-0.86, -1, 0.31],
  backgroundShade: "rgb(17 21 33 / 29%)",
  theme: {
    accent: "#ffcb7f",
    title: "#ffdf98",
    buttonText: "#331407",
    buttonBorder: "#ffe8b8",
    buttonBackground: "linear-gradient(#ffdc82, #ef964b)",
    buttonHover: "#ffe4a7",
  },
  async create(context) {
    const { createRedwoodForest } = await import("./RedwoodForest");
    return createRedwoodForest(context);
  },
} satisfies MapDefinition;
