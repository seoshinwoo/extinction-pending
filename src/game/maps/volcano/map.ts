import type { MapDefinition } from "../../MapDefinition";
import artwork from "../../../assets/title-splash.webp";
import portraitArtwork from "./title-splash-portrait.webp";

export default {
  title: "Original",
  artwork,
  portraitArtwork,
  order: 0,
  ambience: { url: `${import.meta.env.BASE_URL}sounds/volcano_erupting.wav`, volume: 0.2 },
  async create(context) {
    const { createVolcano } = await import("./Volcano");
    return createVolcano(context);
  },
} satisfies MapDefinition;
