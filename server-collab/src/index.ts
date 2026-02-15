import express from 'express';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync'; 
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import http from 'http';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Room from './models/Room';
import { Buffer } from 'buffer';

dotenv.config();

const PORT = process.env.PORT || 4000;
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/codesync';

// --- Constants for Yjs Protocol ---
const messageSync = 0;
const messageAwareness = 1;

// --- Database Connection ---
mongoose.connect(MONGO_URI)
  .then(() => console.log('Connected to MongoDB'))
  .catch(err => console.error('MongoDB connection error:', err));

// --- Express Setup ---
const app = express();
app.use(cors({ origin: '*' }) as any);
app.use(express.json());

// 1. Create Room Endpoint
app.post('/rooms', async (req, res) => {
    try {
        const { roomId, title, ownerId } = req.body;
        if (!roomId) return res.status(400).json({ error: 'Room ID is required' });

        let room = await Room.findOne({ roomId });
        if (room) {
            return res.json(room);
        }

        room = new Room({
            roomId,
            title: title || 'Untitled Project',
            ownerId: ownerId || null,
            data: Buffer.from([])
        });

        await room.save();
        res.status(201).json(room);
    } catch (error) {
        console.error('Error creating room:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// 2. Get User Rooms Endpoint
app.get('/rooms', async (req, res) => {
    try {
        const { userId } = req.query;
        if (!userId) return res.status(400).json({ error: 'User ID is required' });

        const rooms = await Room.find({ ownerId: userId })
            .sort({ updatedAt: -1 })
            .select('roomId title updatedAt activeUsers');

        res.json(rooms);
    } catch (error) {
        console.error('Error fetching rooms:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// --- WebSocket Logic ---

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const docs = new Map<string, Y.Doc>();
const timers = new Map<string, NodeJS.Timeout>();

const saveDebounced = (docname: string, doc: Y.Doc) => {
    if (timers.has(docname)) clearTimeout(timers.get(docname)!);
    
    timers.set(docname, setTimeout(async () => {
        const update = Y.encodeStateAsUpdate(doc);
        try {
            await Room.findOneAndUpdate(
                { roomId: docname },
                { 
                    roomId: docname, 
                    data: Buffer.from(update),
                    activeUsers: (doc as any).conns ? (doc as any).conns.size : 0
                },
                { upsert: true, new: true }
            );
            console.log(`Saved room ${docname} to DB`);
        } catch (err) {
            console.error(`Failed to save room ${docname}:`, err);
        }
        timers.delete(docname);
    }, 2000));
};

const getYDoc = async (docname: string): Promise<Y.Doc> => {
  let doc = docs.get(docname);

  if (doc === undefined) {
    doc = new Y.Doc();
    doc.gc = true;
    
    (doc as any).conns = new Map<WebSocket, Set<number>>();
    (doc as any).awareness = new awarenessProtocol.Awareness(doc);
    
    docs.set(docname, doc);
    
    try {
        const room = await Room.findOne({ roomId: docname });
        if (room && room.data && room.data.length > 0) {
            Y.applyUpdate(doc, room.data);
        }
    } catch (err) {
        console.error("Error loading room data:", err);
    }

    // Manual Broadcast Listener (Content)
    doc.on('update', (update: Uint8Array, origin: any, doc: Y.Doc) => {
        saveDebounced(docname, doc);

        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, messageSync); // 0
        syncProtocol.writeUpdate(encoder, update);
        const message = encoding.toUint8Array(encoder);

        const conns = (doc as any).conns as Map<WebSocket, Set<number>>;
        conns.forEach((_, conn) => {
            if (origin !== conn && conn.readyState === WebSocket.OPEN) {
                conn.send(message);
            }
        });
    });

    // Manual Broadcast Listener (Awareness/Cursors)
    (doc as any).awareness.on('update', ({ added, updated, removed }: any, origin: any) => {
        const changedClients = added.concat(updated).concat(removed);
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, messageAwareness); // 1
        encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate((doc as any).awareness, changedClients));
        const buff = encoding.toUint8Array(encoder);

        const conns = (doc as any).conns as Map<WebSocket, Set<number>>;
        conns.forEach((_, conn) => {
            if (origin !== conn && conn.readyState === WebSocket.OPEN) {
                conn.send(buff);
            }
        });
    });
  }
  return doc;
};

wss.on('connection', async (conn, req) => {
  const url = req.url;
  if (!url) return conn.close();
  const docName = url.slice(1).split('?')[0];
  if (!docName) return conn.close();

  const doc = await getYDoc(docName);
  const conns = (doc as any).conns as Map<WebSocket, Set<number>>;
  conns.set(conn, new Set());

  conn.on('message', (message: Buffer) => {
    try {
        const encoder = encoding.createEncoder();
        const decoder = decoding.createDecoder(new Uint8Array(message));
        const messageType = decoding.readVarUint(decoder);

        switch (messageType) {
            case messageSync: // 0
                encoding.writeVarUint(encoder, messageSync);
                syncProtocol.readSyncMessage(decoder, encoder, doc, conn);
                if (encoding.length(encoder) > 1) {
                    conn.send(encoding.toUint8Array(encoder));
                }
                break;
            case messageAwareness: // 1
                awarenessProtocol.applyAwarenessUpdate((doc as any).awareness, decoding.readVarUint8Array(decoder), conn);
                break;
        }
    } catch (err) {
        console.error("Error processing message:", err);
    }
  });

  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, messageSync);
  syncProtocol.writeSyncStep1(encoder, doc);
  conn.send(encoding.toUint8Array(encoder));

  const awarenessStates = (doc as any).awareness.getStates();
  if (awarenessStates.size > 0) {
      const awarenessEncoder = encoding.createEncoder();
      encoding.writeVarUint(awarenessEncoder, messageAwareness);
      encoding.writeVarUint8Array(awarenessEncoder, awarenessProtocol.encodeAwarenessUpdate((doc as any).awareness, Array.from(awarenessStates.keys())));
      conn.send(encoding.toUint8Array(awarenessEncoder));
  }

  conn.on('close', () => {
    const controlledIds = conns.get(conn);
    if (controlledIds) {
        awarenessProtocol.removeAwarenessStates((doc as any).awareness, Array.from(controlledIds), null);
    }
    conns.delete(conn);
  });
});

server.listen(PORT, () => {
  console.log(`Collab Server (API + WS) running on port ${PORT}`);
});