import type { MapDefinition } from "../../MapDefinition";
import artwork from "./desert.webp";

export default {
  title: "Desert",
  artwork,
  order: 20,
  backgroundShade: "rgb(55 22 6 / 38%)",
  theme: {
    accent: "#ffde78",
    title: "#ffde78",
    buttonText: "#40220e",
    buttonBorder: "#fff0ad",
    buttonBackground: "linear-gradient(#ffe784, #f4ac38)",
    buttonHover: "#ffe794",
  },
  async create(context) {
    const { createDesert } = await import("./Desert");
    return createDesert(context);
  },
} satisfies MapDefinition;
