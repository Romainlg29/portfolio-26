import type { ServerMessage } from "../net/messages";
import { useDogfight } from "./useDogfight";

/** Those of a fight, and of the notices. */
const APART = ["matched", "view", "events", "ended", "subscribed"] as const;

type LobbyMessage = Exclude<ServerMessage, { type: (typeof APART)[number] }>;

export const isOfLobby = (message: ServerMessage): message is LobbyMessage =>
  !APART.some((type) => type === message.type);

/** What the server says of the pilot and of who waits, and not of a fight. */
export const hearLobby = (message: LobbyMessage): void => {
  const { pilot } = useDogfight.getState();

  switch (message.type) {
    case "welcome":
      useDogfight.setState({ pilot: message.pilot });
      break;
    case "renamed":
      if (pilot) {
        useDogfight.setState({
          pilot: { ...pilot, callsign: message.callsign },
        });
      }
      break;
    case "queued":
      useDogfight.setState({ queue: message });
      break;
    case "hosting":
      useDogfight.setState({ inviteCode: message.code });
      break;
    case "room":
      useDogfight.setState({
        room: message,
        queue: null,
        inviteCode: null,
        refusal: null,
      });
      break;
    case "rooms":
      useDogfight.setState({ rooms: message.rooms, fights: message.fights });
      break;
    case "opponentAway":
      useDogfight.setState({ isOpponentAway: message.isAway });
      break;
    case "refused":
      useDogfight.setState({
        refusal: message.reason,
        queue: null,
        inviteCode: null,
        room: null,
      });
      break;
    case "cancelled":
    case "closing":
      useDogfight.setState({ queue: null, inviteCode: null, room: null });
  }
};
