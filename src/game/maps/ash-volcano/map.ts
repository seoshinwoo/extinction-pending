import type { MapDefinition } from "../../MapDefinition";
import artwork from "./basin.webp";

export default {
  title: "Volcano",
  artwork,
  order: 5,
  ambience: { url: `${import.meta.env.BASE_URL}sounds/volcano_erupting.wav`, volume: 0.2 },
  sunlightDirection: [0.58, -0.78, -0.64],
  backgroundShade: "rgb(24 20 27 / 34%)",
  theme: {
    accent: "#ff9552",
    title: "#ffbd86",
    buttonText: "#32160d",
    buttonBorder: "#ffcf9e",
    buttonBackground: "linear-gradient(#ffbd78, #fa723a)",
    buttonHover: "#ffb16e",
  },
  async create(context) {
    const { createBasin } = await import("./Basin");
    return createBasin(context);
  },
} satisfies MapDefinition;
