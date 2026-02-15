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

interface ExecuteRequest {
    language: 'python' | 'javascript';
    code: string;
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
    const { language, code, stdin } = req.body as ExecuteRequest;

    if (!code || !language || !DOCKER_IMAGES[language]) {
        return res.status(400).json({ error: 'Invalid language or empty code' });
    }

    const jobID = uuidv4();
    const fileName = `${jobID}.${language === 'python' ? 'py' : 'js'}`;
    const filePath = path.join(TEMP_DIR, fileName);

    try {
        await fs.promises.writeFile(filePath, code);
    } catch (err) {
        console.error("File write error:", err);
        return res.status(500).json({ error: 'Failed to write code to disk' });
    }

    const absolutePath = path.resolve(filePath).replace(/\\/g, '/');

    const dockerArgs = [
        'run',
        '--rm',
        '-i',
        '--network', 'none',
        '--memory', '128m',
        '--cpus', '0.5',
        '-v', `${absolutePath}:/app/code.${language === 'python' ? 'py' : 'js'}:ro`,
        DOCKER_IMAGES[language],
        EXECUTION_COMMANDS[language],
        `/app/code.${language === 'python' ? 'py' : 'js'}`
    ];

    console.log(`Executing job ${jobID} in ${language}`);

    const child = spawn('docker', dockerArgs);

    // --- FIX APPLIED HERE ---
    if (stdin) {
        const inputToSend = stdin.endsWith('\n') ? stdin : stdin + '\n';
        child.stdin.write(inputToSend);
    }
    child.stdin.end();
    // ------------------------

    let stdout = '';
    let stderr = '';

    const timeout = setTimeout(() => {
        child.kill();
        stdout += '\n[System]: Execution timed out (10s limit).';
    }, 10000);

    child.stdout.on('data', (data) => {
        stdout += data.toString();
    });

    child.stderr.on('data', (data) => {
        stderr += data.toString();
    });

    child.on('close', async (code) => {
        clearTimeout(timeout);
        try {
            await fs.promises.unlink(filePath);
        } catch (e) {
            console.error("Cleanup error:", e);
        }

        res.json({
            output: stdout,
            error: stderr,
            exitCode: code
        });
    });
});

app.listen(PORT, () => {
    console.log(`Execution Engine running on port ${PORT}`);
});