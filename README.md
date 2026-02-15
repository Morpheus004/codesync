# CodeSync Setup Guide

## 1. Prerequisites
- Node.js v18+
- Docker Desktop (Running)
- MongoDB (Running locally on default port 27017)
- Clerk Account (for Auth)

## 2. Docker Setup
Run these commands to pull the necessary secure images:
```bash
docker pull python:3.10-slim
docker pull node:18-alpine
```

## 3. Installation

### Root / Client
```bash
npm install
# Dependencies: react, react-dom, @monaco-editor/react, yjs, y-websocket, y-monaco, @clerk/clerk-react, lucide-react, tailwindcss
```

### Server: Execution Engine
```bash
cd server-execute
npm install
# Dependencies: express, cors, body-parser, uuid
```

### Server: Collaboration Engine
```bash
cd server-collab
npm install
# Dependencies: ws, y-websocket, mongoose, dotenv
```

## 4. Environment Variables

Create `.env` files in the respective directories based on the `.env.example` files provided in the code.

## 5. Running the System

Start each service in a separate terminal:

1. **Database**: Ensure MongoDB is running (`mongod`).
2. **Collab Server**: `cd server-collab && npm start` (Port 4000)
3. **Execute Server**: `cd server-execute && npm start` (Port 5000)
4. **Client**: `npm run dev` (Port 5173)

## 6. Access
Open http://localhost:5173
