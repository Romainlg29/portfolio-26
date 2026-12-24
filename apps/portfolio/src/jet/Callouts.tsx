import type { FC } from "react";
import { useJetSide } from "@/camera";
import { calloutElementId, callouts } from "./calloutPlaces";

/** How far a name's underline runs past where it starts. */
const UNDERLINE = 74;

/**
 * The names of the jet's parts, drawn over it. The scene moves each to its
 * part as the camera moves, without a render: see `CalloutAnchors`.
 */
export const Callouts: FC = () => (
  <svg className="callouts" aria-hidden>
    {callouts[useJetSide((state) => state.side)].map(
      ({ id, label, toLabel: [across, down] }) => (
        <g key={id} id={calloutElementId(id)} visibility="hidden">
          <rect x={-3} y={-3} width={6} height={6} />
          <polyline
            points={`0,0 ${across},${down} ${across + UNDERLINE},${down}`}
          />
          <text x={across + 4} y={down - 7}>
            {label}
          </text>
        </g>
      ),
    )}
  </svg>
);
