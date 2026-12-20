import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "Niblie",
    short_name: "Niblie",
    description: "See your pets’ daily activity and review saved moments.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#faf9f5",
    theme_color: "#faf9f5",
    icons: [192, 512].map((size) => ({
      src: `/brand/niblie-cat-${size}.png`,
      sizes: `${size}x${size}`,
      type: "image/png",
    })),
    shortcuts: [
      { name: "Pets", url: "/app/pets" },
      { name: "Devices", url: "/app/devices" },
      { name: "AI Training", url: "/app/training" },
    ],
  };
}
