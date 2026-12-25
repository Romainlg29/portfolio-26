import { type FC, useEffect, useState } from "react";
import { useDogfight } from "../combat/useDogfight";
import { fetchLeaderboard, type Standing } from "../net/fetchLeaderboard";
import { serverAddress } from "../serverAddress";

/** Reads it anew each time that it is shown, or none if there is trouble. */
const useLeaderboard = (address: string | null): readonly Standing[] | null => {
  const [standings, setStandings] = useState<readonly Standing[] | null>(null);

  useEffect(() => {
    if (address === null) return;

    const stopping = new AbortController();

    fetchLeaderboard(address, stopping.signal).then(setStandings, () => {
      // Without it there is still a fight to be had
    });

    return () => stopping.abort();
  }, [address]);

  return standings;
};

/** Who flies best, by ranked fights. */
export const Leaderboard: FC = () => {
  const standings = useLeaderboard(serverAddress());
  const callsign = useDogfight((state) => state.pilot?.callsign);

  if (!standings) return null;

  return (
    <section>
      <h2>Best pilots</h2>
      {standings.length === 0 ? (
        <p>Nobody has flown a ranked fight yet. The first place is free.</p>
      ) : (
        <table className="standings">
          <thead>
            <tr>
              <th scope="col">Pilot</th>
              <th scope="col">Won</th>
              <th scope="col">Lost</th>
              <th scope="col">Rating</th>
            </tr>
          </thead>
          <tbody>
            {standings.map(({ callsign: name, wins, losses, rating }) => (
              <tr key={name} data-own={name === callsign || undefined}>
                <th scope="row">{name}</th>
                <td>{wins}</td>
                <td>{losses}</td>
                <td>{Math.round(rating)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
};
