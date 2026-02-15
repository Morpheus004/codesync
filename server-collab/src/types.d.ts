declare module 'y-websocket/bin/utils' {
  import * as Y from 'yjs';
  
  // The setupWSConnection function handles the websocket connection protocol
  export const setupWSConnection: (
    conn: any,
    req: any,
    options?: { docName?: string; gc?: boolean }
  ) => void;

  // The docs map is the central registry for active Yjs documents in the server
  // We need to access this to inject our persisted documents so setupWSConnection uses them
  export const docs: Map<string, Y.Doc>;
}