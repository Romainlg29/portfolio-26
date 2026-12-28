import type { FC } from "react";

/** Where the fight is, and the notices that the heights and pictures come with. */
export const GroundCredits: FC = () => (
  <details>
    <summary>Where this is</summary>
    <p>
      Over the Gulf of Porto, in Corsica, and all of the island is there to fly
      over. The mountains hide you from radar and missiles, and stop both.
    </p>
    <p>
      Heights produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and ©
      Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the
      European Union and ESA; all rights reserved. The organisations in charge
      of the Copernicus programme by law or by delegation do not incur any
      liability for any use of the Copernicus WorldDEM-30.
    </p>
    <p>
      Photographs of the ground: IGN, BD ORTHO, flown on 10 and 17 July 2024,
      under the Licence Ouverte 2.0. They were resampled and relit.
    </p>
  </details>
);
