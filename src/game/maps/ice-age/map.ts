import type { MapDefinition } from "../../MapDefinition";
import artwork from "./ice-age.webp";

export default {
  title: "Ice Age",
  artwork,
  order: 10,
  sunlightDirection: [0.75, -0.85, 0.38],
  theme: {
    accent: "#81edff",
    title: "#8eeaff",
    buttonText: "#082539",
    buttonBorder: "#c3faff",
    buttonBackground: "linear-gradient(#a3f3ff, #53bce9)",
    buttonHover: "#c3faff",
  },
  async create(context) {
    const { createIceAge } = await import("./IceAge");
    return createIceAge(context);
  },
} satisfies MapDefinition;
