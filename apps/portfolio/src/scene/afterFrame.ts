/**
 * Does something with the picture as soon as the code of its frame is over, while the
 * canvas still has it. Safari never shows a frame whose canvas was read before that: the
 * page goes on drawing, and what is seen stands still.
 */
export const afterFrame = (work: () => void): void => queueMicrotask(work);
