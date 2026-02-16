import { ExecuteResponse, CodeLanguage, RoomInfo, FileNode } from '../types';

const EXECUTE_API_URL = 'http://localhost:5000';
const COLLAB_API_URL = 'http://localhost:4000';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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
            body: JSON.stringify({ language, files, entryPoint, stdin }),
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Submission failed: ${response.status} ${errorText}`);
        }

        const { jobID } = await response.json();
        
        // Poll for results (Increased to 60s for local Docker compilation)
        let attempts = 0;
        const MAX_ATTEMPTS = 60; 

        while (attempts < MAX_ATTEMPTS) {
            await sleep(1000); // Wait 1s
            attempts++;

            try {
                const statusRes = await fetch(`${EXECUTE_API_URL}/status/${jobID}`);
                if (!statusRes.ok) continue;

                const result = await statusRes.json();

                if (result.status === 'success') {
                    return { output: result.output, error: result.error, exitCode: 0 };
                } else if (result.status === 'error' || result.status === 'failed') {
                    return { output: result.output || '', error: result.error || 'Job Failed', exitCode: 1 };
                }
                // If status is 'pending' or 'active', keep waiting...
            } catch (err) {
                // Ignore network blips during polling
                console.warn("Polling error:", err);
            }
        }

        throw new Error('Execution timed out. The server might be overloaded or Docker is slow.');

    } catch (error) {
        console.error("Execute API Error:", error);
        return {
            output: '',
            error: error instanceof Error ? error.message : 'Network Error',
            exitCode: -1
        };
    }
};

// ... keep createRoom and getUserRooms as is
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