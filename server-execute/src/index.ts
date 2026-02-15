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

// We now create a 'jobs' directory to hold sub-folders for each execution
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
    // New: Multi-file support
    files?: File[];
    entryPoint?: string;
    // Legacy: Single file support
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
    // 1. Parse Request
    const { language, stdin } = req.body as ExecuteRequest;
    let { files, entryPoint, code } = req.body as ExecuteRequest;

    // 2. Normalization (Handle Legacy Frontend)
    if (!files || files.length === 0) {
        if (code) {
            // Convert legacy single-code request to multi-file format
            const ext = language === 'python' ? 'py' : 'js';
            files = [{ name: `main.${ext}`, content: code }];
            entryPoint = `main.${ext}`;
        } else {
            return res.status(400).json({ error: 'No code or files provided' });
        }
    }

    if (!entryPoint) {
         // Default to the first file if not specified
         entryPoint = files[0].name;
    }

    // 3. Validation
    if (!DOCKER_IMAGES[language]) {
        return res.status(400).json({ error: 'Unsupported language' });
    }

    // 4. Job Setup (Create unique folder)
    const jobID = uuidv4();
    const jobDir = path.join(TEMP_DIR, jobID); 

    try {
        await fs.promises.mkdir(jobDir, { recursive: true });
        
        // Write all files to the job directory
        for (const file of files) {
            const filePath = path.join(jobDir, file.name);
            
            // Security: Prevent directory traversal (e.g. name: "../../hack.txt")
            const resolvedPath = path.resolve(filePath);
            if (!resolvedPath.startsWith(path.resolve(jobDir))) {
                 throw new Error(`Security Error: Invalid file path ${file.name}`);
            }
            
            await fs.promises.writeFile(filePath, file.content);
        }
    } catch (err) {
        console.error("File write error:", err);
        return res.status(500).json({ error: 'Failed to write code to disk' });
    }

    // 5. Docker Execution
    // Windows Compatibility: Force forward slashes for Docker mounts
    const absoluteJobDir = path.resolve(jobDir).replace(/\\/g, '/');
    
    const dockerArgs = [
        'run',
        '--rm',
        '-i',                // Interactive stdin
        '--network', 'none', // Isolation
        '--memory', '128m',  // Quota
        '--cpus', '0.5',
        '-v', `${absoluteJobDir}:/app/code:ro`, // Mount the WHOLE folder
        '-w', '/app/code',                      // Set working directory inside container
        DOCKER_IMAGES[language],
        EXECUTION_COMMANDS[language],
        entryPoint           // Run the specific entry file
    ];

    console.log(`[Job ${jobID}] Executing ${language} (Entry: ${entryPoint})`);

    const child = spawn('docker', dockerArgs);

    // Handle Input
    if (stdin) {
        const inputToSend = stdin.endsWith('\n') ? stdin : stdin + '\n';
        child.stdin.write(inputToSend);
    }
    child.stdin.end();

    let stdout = '';
    let stderr = '';
    let isTimedOut = false;

    const timeout = setTimeout(() => {
        isTimedOut = true;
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
        
        // Cleanup: Remove the entire job directory
        try {
            await fs.promises.rm(jobDir, { recursive: true, force: true });
        } catch (e) {
            console.error("Cleanup error:", e);
        }

        if (!res.headersSent) {
            res.json({
                output: stdout,
                error: stderr,
                exitCode: code
            });
        }
    });
});

app.listen(PORT, () => {
    console.log(`Execution Engine (Multi-File Ready) running on port ${PORT}`);
});