import express from 'express';
import cors from 'cors';
import { Queue } from 'bullmq';
import { v4 as uuidv4 } from 'uuid';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({ origin: '*' }));
app.use(express.json());

// Redis Queue Connection
const jobQueue = new Queue('execution-queue', {
    connection: {
        host: 'localhost',
        port: 6379
    }
});

app.post('/execute', async (req, res) => {
    const { language, files, entryPoint, stdin } = req.body;
    
    // Validation
    if (!files || files.length === 0) return res.status(400).json({ error: "No files provided" });

    const jobID = uuidv4();

    // Add to Redis Queue
    await jobQueue.add('execute-job', {
        jobID, 
        language, 
        files, 
        entryPoint, 
        stdin
    }, {
        jobId: jobID // <--- CRITICAL FIX: Force BullMQ to use our UUID
    });

    // Return Job ID immediately
    res.json({ jobID, status: 'queued' });
});

// Polling Endpoint
app.get('/status/:jobId', async (req, res) => {
    const jobId = req.params.jobId;
    
    try {
        const job = await jobQueue.getJob(jobId);

        if (!job) {
            return res.status(404).json({ error: 'Job not found' });
        }

        const state = await job.getState();
        const result = job.returnvalue;

        if (state === 'completed') {
            res.json({ status: 'success', output: result.output, error: result.error });
        } else if (state === 'failed') {
            res.json({ status: 'error', error: job.failedReason || 'Job failed' });
        } else {
            res.json({ status: 'pending' });
        }
    } catch (err) {
        console.error("Status Check Error:", err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

app.listen(PORT, () => {
    console.log(`API Server running on port ${PORT}`);
});