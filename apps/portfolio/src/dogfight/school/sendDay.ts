import type { Flights } from "../flights/Flights";
import { sendDaily } from "../net/dailyServer";
import { readToken } from "../net/ServerLine";
import { type DayResult, useSchool } from "./useSchool";

/**
 * Has the server time the challenge that was just flown, and say who was faster.
 * @param address The server's, or null for a site without one
 */
export const sendDay = async (
  address: string | null,
  flights: Flights,
): Promise<void> => {
  const { day: flown } = useSchool.getState();
  const { last } = flights;
  const token = readToken();

  if (flown?.isPassed !== true) return;
  if (address === null || token === null || !last) return;

  let told = flown;
  const tell = (standing: DayResult["standing"]): void => {
    // Another one may be flown by then
    if (useSchool.getState().day !== told) return;

    told = { ...flown, standing };
    useSchool.setState({ day: told });
  };

  tell("asking");
  try {
    const file = new Uint8Array(await flights.read(last));

    tell(await sendDaily(address, { day: flown.day, token, file }));
  } catch {
    tell("failed");
  }
};
