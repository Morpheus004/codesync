import { Worker } from 'bullmq';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

const redisOptions = {
    host: 'localhost',
    port: 6379,
    maxRetriesPerRequest: null
};

const TEMP_DIR = path.join(__dirname, '../temp');
if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });

// Helper to determine image
function getImage(lang: string) {
    if (lang === 'python') return 'python:3.10-slim';
    if (lang === 'javascript') return 'node:18-alpine';
    if (lang === 'cpp') return 'gcc:latest';
    if (lang === 'java') return 'eclipse-temurin:17-jdk';
    return 'python:3.10-slim';
}

const worker = new Worker('execution-queue', async (job) => {
    const { jobID, language, files, entryPoint, stdin } = job.data;
    console.log(`[Worker] 🚀 Starting Job ${jobID} (${language})`);

    const jobDir = path.join(TEMP_DIR, jobID);
    
    // 1. Setup Files
    try {
        await fs.promises.mkdir(jobDir, { recursive: true });
        for (const file of files) {
            const filePath = path.join(jobDir, file.name);
            await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
            if (!file.name.endsWith('/')) {
                await fs.promises.writeFile(filePath, file.content);
            }
        }
    } catch (e) {
        console.error(`[Worker] ❌ File Write Error for ${jobID}:`, e);
        throw e;
    }

    // 2. Build Command
    const absoluteJobDir = path.resolve(jobDir).replace(/\\/g, '/');
    let runCommand: string[] = [];
    
    if (language === 'python') runCommand = ['python', entryPoint];
    else if (language === 'javascript') runCommand = ['node', entryPoint];
    else if (language === 'cpp') runCommand = ['/bin/sh', '-c', `g++ -o out "${entryPoint}" && ./out`];
    else if (language === 'java') {
        const className = entryPoint.replace('.java', '');
        runCommand = ['/bin/sh', '-c', `javac "${entryPoint}" && java "${className}"`];
    }

    const dockerArgs = [
        'run', '--rm', '-i', '--network', 'none', '--memory', '128m', '--cpus', '0.5',
        '-v', `${absoluteJobDir}:/app/code`, '-w', '/app/code',
        getImage(language), ...runCommand
    ];

    // 3. Execute
    return new Promise((resolve, reject) => {
        const child = spawn('docker', dockerArgs);
        let stdout = '', stderr = '';
        
        if (stdin) {
            child.stdin.write(stdin.endsWith('\n') ? stdin : stdin + '\n');
        }
        child.stdin.end();

        const timeout = setTimeout(() => {
            console.log(`[Worker] ⚠️ Job ${jobID} Timed Out`);
            child.kill();
            resolve({ output: stdout + '\n[System]: Execution timed out.', error: stderr, exitCode: -1 });
        }, 15000); // 15s Docker Timeout

        child.stdout.on('data', d => stdout += d);
        child.stderr.on('data', d => stderr += d);
        
        child.on('close', async (code) => {
            clearTimeout(timeout);
            console.log(`[Worker] ✅ Job ${jobID} Finished (Exit Code: ${code})`);
            
            try { await fs.promises.rm(jobDir, { recursive: true, force: true }); } catch {}
            
            resolve({ output: stdout, error: stderr, exitCode: code });
        });
        
        child.on('error', (err) => {
            clearTimeout(timeout);
            console.error(`[Worker] ❌ Job ${jobID} Docker Error:`, err);
            resolve({ output: stdout, error: `Docker Error: ${err.message}`, exitCode: 1 });
        });
    });

}, { connection: redisOptions, concurrency: 5 });

console.log("[Worker] Listening for jobs...");