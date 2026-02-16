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
    language: 'python' | 'javascript' | 'cpp' | 'java';
    files?: File[];
    entryPoint?: string;
    code?: string;
    stdin?: string;
}

// FIX: Use active, maintained Docker images
const DOCKER_IMAGES: Record<string, string> = {
    python: 'python:3.10-slim',
    javascript: 'node:18-alpine',
    cpp: 'gcc:latest',              // Standard GCC image
    java: 'eclipse-temurin:17-jdk'  // Reliable JDK 17 image
};

// FIX: Dynamic command generation for Compiled vs Interpreted languages
const getRunCommand = (language: string, entryPoint: string): string[] => {
    switch (language) {
        case 'python':
            return ['python', entryPoint];
        case 'javascript':
            return ['node', entryPoint];
        case 'cpp':
            // 1. Compile (g++ -o out main.cpp) 
            // 2. Run (./out)
            return ['/bin/sh', '-c', `g++ -o out "${entryPoint}" && ./out`];
        case 'java':
            // 1. Compile (javac Main.java)
            // 2. Run (java Main) - Note: remove .java extension for execution
            const className = entryPoint.replace('.java', '');
            return ['/bin/sh', '-c', `javac "${entryPoint}" && java "${className}"`];
        default:
            return [];
    }
};

app.post('/execute', async (req, res) => {
    const { language, stdin } = req.body as ExecuteRequest;
    let { files, entryPoint, code } = req.body as ExecuteRequest;

    if (!files || files.length === 0) {
        if (code) {
            // Default extensions for single-file mode
            const extensions: Record<string, string> = {
                python: 'py', javascript: 'js', cpp: 'cpp', java: 'java'
            };
            const ext = extensions[language] || 'txt';
            
            // Java requires class name to match file name. We default to 'Main'.
            const fileName = language === 'java' ? 'Main.java' : `main.${ext}`;
            
            files = [{ name: fileName, content: code }];
            entryPoint = fileName;
        } else {
            return res.status(400).json({ error: 'No code or files provided' });
        }
    }

    if (!entryPoint) {
         const validFiles = files.filter(f => !f.name.endsWith('/'));
         entryPoint = validFiles.length > 0 ? validFiles[0].name : 'main.txt';
    }

    if (!DOCKER_IMAGES[language]) {
        return res.status(400).json({ error: `Unsupported language: ${language}` });
    }

    const jobID = uuidv4();
    const jobDir = path.join(TEMP_DIR, jobID); 

    try {
        await fs.promises.mkdir(jobDir, { recursive: true });
        
        for (const file of files) {
            const filePath = path.join(jobDir, file.name);
            const resolvedPath = path.resolve(filePath);
            
            if (!resolvedPath.startsWith(path.resolve(jobDir))) {
                 throw new Error(`Security Error: Invalid file path ${file.name}`);
            }

            const dirName = path.dirname(filePath);
            await fs.promises.mkdir(dirName, { recursive: true });

            if (!file.name.endsWith('/')) {
                await fs.promises.writeFile(filePath, file.content);
            }
        }
    } catch (err) {
        console.error("File write error:", err);
        return res.status(500).json({ error: 'Failed to write code to disk' });
    }

    const absoluteJobDir = path.resolve(jobDir).replace(/\\/g, '/');
    const runCommand = getRunCommand(language, entryPoint);
    
    const dockerArgs = [
        'run',
        '--rm',
        '-i',
        '--network', 'none',
        '--memory', '256m', // Increased for Java JVM/GCC compilation
        '--cpus', '1.0',    // Increased CPU for compilation
        '-v', `${absoluteJobDir}:/app/code`, 
        '-w', '/app/code',
        DOCKER_IMAGES[language],
        ...runCommand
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
        stdout += '\n[System]: Execution timed out (15s limit).';
    }, 15000); // Increased timeout for compilation time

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
    console.log(`Execution Engine (Polyglot) running on port ${PORT}`);
});