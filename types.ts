export interface ExecuteResponse {
    output: string;
    error?: string;
    exitCode?: number;
}

export type CodeLanguage = 'python' | 'javascript';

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