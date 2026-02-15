import { ExecuteResponse, CodeLanguage, RoomInfo, FileNode } from '../types';

const EXECUTE_API_URL = 'http://localhost:5000';
const COLLAB_API_URL = 'http://localhost:4000';

export const executeCode = async (
    language: CodeLanguage, 
    files: FileNode[], 
    entryPoint: string, 
    stdin?: string
): Promise<ExecuteResponse> => {
    try {
        const response = await fetch(`${EXECUTE_API_URL}/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                language, 
                files, 
                entryPoint, 
                stdin 
            }),
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Execution failed: ${response.status} ${response.statusText} - ${errorText}`);
        }

        return await response.json();
    } catch (error) {
        console.error("Execute API Error:", error);
        return {
            output: '',
            error: error instanceof Error ? error.message : 'Network Error',
            exitCode: -1
        };
    }
};

export const createRoom = async (roomId: string, title: string, ownerId?: string): Promise<RoomInfo> => {
    const response = await fetch(`${COLLAB_API_URL}/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, title, ownerId }),
    });

    if (!response.ok) throw new Error('Failed to create room');
    return await response.json();
};

export const getUserRooms = async (userId: string): Promise<RoomInfo[]> => {
    const response = await fetch(`${COLLAB_API_URL}/rooms?userId=${userId}`);
    if (!response.ok) throw new Error('Failed to fetch rooms');
    return await response.json();
};