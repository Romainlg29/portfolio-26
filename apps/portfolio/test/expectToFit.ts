import { expect } from "vitest";
import type { Board } from "@/deck/board";
import { layOutBoard, type Room } from "@/jet/cockpit/pages/boardLayout";

/** Every key within the room, and none over another. */
export const expectToFit = (board: Board, room: Room): void => {
  const { title, steps, keys, lines, entries, figures } = layOutBoard(
    board,
    room,
  );
  const letters = room.scale ?? (board.isCompact ? 0.8 : 1);
  const bottom = room.y + room.height + 0.01;

  for (const { key, box } of keys) {
    expect(box.x, key.id).toBeGreaterThanOrEqual(room.x);
    expect(box.x + box.width, key.id).toBeLessThanOrEqual(
      room.x + room.width + 0.01,
    );
    expect(box.y + box.height, key.id).toBeLessThanOrEqual(bottom);
    expect(box.height, key.id).toBeGreaterThan(15);
  }
  for (const [index, { key, box }] of keys.entries()) {
    for (const { key: other, box: beside } of keys.slice(index + 1)) {
      const isApart =
        beside.x >= box.x + box.width ||
        box.x >= beside.x + beside.width ||
        beside.y >= box.y + box.height ||
        box.y >= beside.y + beside.height;

      expect(isApart, `${key.id} and ${other.id}`).toBe(true);
    }
  }
  // By the widest that its letters are on average
  const end = title.x + board.title.length * 17 * 0.56 * letters;
  const marks = steps ? 70 * letters : 0;

  expect(end, board.title).toBeLessThan(room.x + room.width - marks);
  for (const { y } of lines) expect(y).toBeLessThan(bottom);
  for (const { box } of [...entries, ...figures]) {
    expect(box.y + box.height).toBeLessThanOrEqual(bottom);
  }
};
