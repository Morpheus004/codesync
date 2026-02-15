import express from 'express';
import cors from 'cors';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type']
}));

app.options('*', cors());
app.use(express.json() as any);

const TEMP_DIR = path.join(__dirname, '../temp'); 

if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
}

interface File {
    name: string;
    content: string;
}

interface ExecuteRequest {
    language: 'python' | 'javascript';
    files?: File[];
    entryPoint?: string;
    code?: string;
    stdin?: string;
}

const DOCKER_IMAGES: Record<string, string> = {
    python: 'python:3.10-slim',
    javascript: 'node:18-alpine'
};

const EXECUTION_COMMANDS: Record<string, string> = {
    python: 'python',
    javascript: 'node'
};

app.post('/execute', async (req, res) => {
    const { language, stdin } = req.body as ExecuteRequest;
    let { files, entryPoint, code } = req.body as ExecuteRequest;

    if (!files || files.length === 0) {
        if (code) {
            const ext = language === 'python' ? 'py' : 'js';
            files = [{ name: `main.${ext}`, content: code }];
            entryPoint = `main.${ext}`;
        } else {
            return res.status(400).json({ error: 'No code or files provided' });
        }
    }

    if (!entryPoint) {
         // Filter out folders (names ending in /) when picking default entry
         const validFiles = files.filter(f => !f.name.endsWith('/'));
         entryPoint = validFiles.length > 0 ? validFiles[0].name : 'main.py';
    }

    if (!DOCKER_IMAGES[language]) {
        return res.status(400).json({ error: 'Unsupported language' });
    }

    const jobID = uuidv4();
    const jobDir = path.join(TEMP_DIR, jobID); 

    try {
        await fs.promises.mkdir(jobDir, { recursive: true });
        
        for (const file of files) {
            const filePath = path.join(jobDir, file.name);
            const resolvedPath = path.resolve(filePath);
            
            // Security Check
            if (!resolvedPath.startsWith(path.resolve(jobDir))) {
                 throw new Error(`Security Error: Invalid file path ${file.name}`);
            }

            // Create parent directories recursively
            const dirName = path.dirname(filePath);
            await fs.promises.mkdir(dirName, { recursive: true });

            // Only write content if it's a file (not a folder key ending in /)
            if (!file.name.endsWith('/')) {
                await fs.promises.writeFile(filePath, file.content);
            }
        }
    } catch (err) {
        console.error("File write error:", err);
        return res.status(500).json({ error: 'Failed to write code to disk' });
    }

    const absoluteJobDir = path.resolve(jobDir).replace(/\\/g, '/');
    
    const dockerArgs = [
        'run',
        '--rm',
        '-i',
        '--network', 'none',
        '--memory', '128m',
        '--cpus', '0.5',
        '-v', `${absoluteJobDir}:/app/code:ro`,
        '-w', '/app/code',
        DOCKER_IMAGES[language],
        EXECUTION_COMMANDS[language],
        entryPoint
    ];

    console.log(`[Job ${jobID}] Executing ${language} (Entry: ${entryPoint})`);

    const child = spawn('docker', dockerArgs);

    if (stdin) {
        const inputToSend = stdin.endsWith('\n') ? stdin : stdin + '\n';
        child.stdin.write(inputToSend);
    }
    child.stdin.end();

    let stdout = '';
    let stderr = '';

    const timeout = setTimeout(() => {
        child.kill();
        stdout += '\n[System]: Execution timed out (10s limit).';
    }, 10000);

    child.stdout.on('data', (data) => { stdout += data.toString(); });
    child.stderr.on('data', (data) => { stderr += data.toString(); });

    child.on('close', async (code) => {
        clearTimeout(timeout);
        try {
            await fs.promises.rm(jobDir, { recursive: true, force: true });
        } catch (e) {
            console.error("Cleanup error:", e);
        }

        if (!res.headersSent) {
            res.json({ output: stdout, error: stderr, exitCode: code });
        }
    });
});

app.listen(PORT, () => {
    console.log(`Execution Engine (Multi-File + Folders) running on port ${PORT}`);
});