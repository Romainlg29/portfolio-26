import { useEffect } from "react";
import { VISOR_COLORS } from "@/deck/lookColors";
import { followLook, useLook, wornVisor } from "@/deck/useLook";
import { wearVisor } from "./Scope";

/** Has the helmet write in the colour that the visitor has chosen. */
export const useVisor = (): void => {
  const visor = useLook(wornVisor);

  useEffect(() => wearVisor(VISOR_COLORS[visor]), [visor]);
  useEffect(() => {
    addEventListener("storage", followLook);

    return () => removeEventListener("storage", followLook);
  }, []);
};
