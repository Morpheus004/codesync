export interface ExecuteResponse {
    output: string;
    error?: string;
    exitCode?: number;
}

export type CodeLanguage = 'python' | 'javascript' | 'cpp' | 'java';

export interface UserCursor {
    name: string;
    color: string;
}

export interface Peer {
  id: number;
  name: string;
  color: string;
  isTyping?: boolean; 
}

export interface RoomInfo {
    _id: string;
    roomId: string;
    title: string;
    updatedAt: string;
    activeUsers: number;
}

// NEW: File Interface
export interface FileNode {
    name: string;
    language: string; // 'python' | 'javascript' | 'json', etc.
    content?: string; // Optional because Yjs holds the real content
}