"use client";

import { useEffect, useState } from "react";

/** Largeur de téléphone (moins de 640 px, sous le palier `sm` de Tailwind). */
export const PHONE_MEDIA_QUERY = "(max-width: 639px)";

/** Vrai sur téléphone : les fenêtres s'y ouvrent en feuille depuis le bas de l'écran. */
export function useIsPhone() {
  const [isPhone, setIsPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(PHONE_MEDIA_QUERY);
    const update = () => setIsPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return isPhone;
}
