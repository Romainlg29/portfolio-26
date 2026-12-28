/**
 * Where the server that is played on at an address answers without a socket.
 * @param path What is asked for, from its slash on
 */
export const httpAddress = (serverAddress: string, path: string): string =>
  serverAddress.replace(/^ws/, "http").replace(/\/play$/, path);
