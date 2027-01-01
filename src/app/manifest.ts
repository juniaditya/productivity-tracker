import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/constants";

const icon = "/icons/icon-192.png";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: APP_NAME,
    short_name: APP_NAME,
    description: "Catatan waktu, kebiasaan, dan produktivitas.",
    lang: "id",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f9fafb",
    theme_color: "#f9fafb",
    icons: [
      { src: icon, sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Isi Timeline", url: "/timeline", icons: [{ src: icon, sizes: "192x192" }] },
      { name: "Habits", url: "/habits", icons: [{ src: icon, sizes: "192x192" }] },
    ],
  };
}
