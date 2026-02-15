import React, { useState, useEffect, useCallback, useRef } from 'react';
import { SignedIn, SignedOut, SignInButton, UserButton, useUser } from '@clerk/clerk-react';
import { Terminal, Code2, Wifi, WifiOff, Play, Loader2, LayoutDashboard, Share2, Keyboard } from 'lucide-react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import EditorComponent, { EditorHandle } from './components/Editor';
import TerminalComponent from './components/Terminal';
import FileExplorer from './components/FileExplorer'; // NEW
import RoomDialog from './components/RoomDialog';
import Dashboard from './components/Dashboard';
import { executeCode, createRoom } from './services/api';
import { Peer, FileNode } from './types';

type Language = 'python' | 'javascript';
type ViewState = 'dashboard' | 'editor' | 'create' | 'join';

const WEBSOCKET_ENDPOINT = 'ws://localhost:4000';

const USER_COLORS = [
  '#f87171', '#fb923c', '#fbbf24', '#a3e635', '#34d399', 
  '#22d3ee', '#818cf8', '#e879f9', '#f472b6', '#f43f5e', 
  '#0ea5e9', '#8b5cf6', '#d946ef'
];

const getUserColor = (username: string) => {
    let hash = 0;
    for (let i = 0; i < username.length; i++) {
        hash = username.charCodeAt(i) + ((hash << 5) - hash);
    }
    return USER_COLORS[Math.abs(hash) % USER_COLORS.length];
};

function App() {
  const { user, isLoaded } = useUser();
  const [roomId, setRoomId] = useState<string | null>(null);
  const [output, setOutput] = useState<string>('Ready to execute...');
  const [isExecuting, setIsExecuting] = useState(false);
  const [language, setLanguage] = useState<Language>('python');
  const [isConnected, setIsConnected] = useState(false);
  const [connectedPeers, setConnectedPeers] = useState<Peer[]>([]);
  
  // Yjs State
  const [yDoc, setYDoc] = useState<Y.Doc | null>(null);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);

  // File System State
  const [files, setFiles] = useState<string[]>([]);
  const [activeFile, setActiveFile] = useState<string>('');
  
  // Layout State
  const [stdin, setStdin] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'output' | 'input'>('output');
  const [viewState, setViewState] = useState<ViewState>('dashboard');
  const [terminalWidth, setTerminalWidth] = useState(400);
  const [isResizing, setIsResizing] = useState(false);

  // Initialize Yjs when Room ID is set
  useEffect(() => {
    if (!roomId) return;

    // Cleanup old connections
    if (provider) provider.destroy();
    if (yDoc) yDoc.destroy();

    const doc = new Y.Doc();
    const wsProvider = new WebsocketProvider(WEBSOCKET_ENDPOINT, roomId, doc);

    wsProvider.on('status', (event: any) => {
        setIsConnected(event.status === 'connected');
    });

    // Awareness Setup
    const awareness = wsProvider.awareness;
    const username = user?.fullName || user?.username || "Anonymous";
    awareness.setLocalStateField('user', {
        name: username,
        color: getUserColor(username)
    });

    awareness.on('change', () => {
        const states = awareness.getStates();
        const peers: Peer[] = [];
        states.forEach((state: any, clientId: number) => {
            if (state.user && clientId !== doc.clientID) {
                peers.push({
                    id: clientId,
                    name: state.user.name,
                    color: state.user.color,
                    isTyping: state.isTyping
                });
            }
        });
        setConnectedPeers(peers);
    });

    // File System Sync Logic
    const fileMap = doc.getMap('files');
    
    // Observer: Update React state when Yjs map changes
    fileMap.observe(() => {
        setFiles(Array.from(fileMap.keys()));
    });

    // Wait for sync to ensure we have data or initialize default
    wsProvider.on('sync', (isSynced: boolean) => {
        if (isSynced && fileMap.size === 0) {
            // Initialize default file if empty
            fileMap.set('main.py', new Y.Text('print("Hello CodeSync!")\n'));
        }
        
        // Set initial active file
        const keys = Array.from(fileMap.keys());
        if (keys.length > 0) {
            setFiles(keys);
            if (!activeFile || !fileMap.has(activeFile)) {
                setActiveFile(keys[0]);
            }
        }
    });

    setYDoc(doc);
    setProvider(wsProvider);

    return () => {
        wsProvider.destroy();
        doc.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, user]); // Re-run if room or user changes

  // URL Param Logic
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      setRoomId(roomParam);
      setViewState('editor');
    }
  }, []);

  const handleCreateFile = (name: string) => {
      if (!yDoc) return;
      const fileMap = yDoc.getMap('files');
      if (!fileMap.has(name)) {
          fileMap.set(name, new Y.Text(''));
          setActiveFile(name);
      }
  };

  const handleDeleteFile = (name: string) => {
      if (!yDoc) return;
      const fileMap = yDoc.getMap('files');
      fileMap.delete(name);
      
      // If we deleted the active file, switch to another
      if (activeFile === name) {
          const remaining = Array.from(fileMap.keys());
          if (remaining.length > 0) setActiveFile(remaining[0]);
      }
  };

  const handleRunCode = async () => {
    if (!yDoc) return;
    setIsExecuting(true);
    setOutput('Bundling files & running container...');
    setActiveTab('output'); 
    
    // Bundle all files from Yjs
    const fileMap = yDoc.getMap('files');
    const filesPayload: FileNode[] = [];
    
    fileMap.forEach((content: any, name: string) => {
        filesPayload.push({
            name,
            language: name.endsWith('.js') ? 'javascript' : 'python',
            content: (content as Y.Text).toString()
        });
    });

    try {
      const result = await executeCode(language, filesPayload, activeFile, stdin);
      if (result.error) {
         setOutput(`Error:\n${result.error}`);
      } else {
         setOutput(result.output || 'No output returned.');
      }
    } catch (err) {
      setOutput(`System Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setIsExecuting(false);
    }
  };

  // Layout Resizing Logic
  const startResizing = useCallback((e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation(); setIsResizing(true);
  }, []);
  const stopResizing = useCallback(() => setIsResizing(false), []);
  const resize = useCallback((e: MouseEvent) => {
    if (isResizing) {
        const newWidth = window.innerWidth - e.clientX;
        if (newWidth > 200 && newWidth < window.innerWidth * 0.6) setTerminalWidth(newWidth);
    }
  }, [isResizing]);

  useEffect(() => {
    if (isResizing) {
        window.addEventListener('mousemove', resize);
        window.addEventListener('mouseup', stopResizing);
        document.body.style.cursor = 'col-resize';
    } else {
        document.body.style.cursor = '';
    }
    return () => {
        window.removeEventListener('mousemove', resize);
        window.removeEventListener('mouseup', stopResizing);
        document.body.style.cursor = '';
    };
  }, [isResizing, resize, stopResizing]);

  const handleJoinOrCreate = async (id: string, title?: string) => {
    if (user && title) {
        try { await createRoom(id, title, user.id); } catch (e) { console.error(e); }
    }
    setRoomId(id);
    setViewState('editor');
    window.history.pushState({}, '', `?room=${id}`);
  };

  // NEW: Handle creating nodes with paths
  const handleCreateNode = (path: string, isFolder: boolean) => {
      if (!yDoc) return;
      const fileMap = yDoc.getMap('files');
      
      if (fileMap.has(path)) return; // Prevent duplicates

      if (isFolder) {
          // Folders are just keys ending in '/' with empty content
          if (!path.endsWith('/')) path += '/';
          fileMap.set(path, new Y.Text('')); 
      } else {
          fileMap.set(path, new Y.Text(''));
          setActiveFile(path);
      }
  };

  // NEW: Handle recursive delete
  const handleDeleteNode = (path: string) => {
      if (!yDoc) return;
      const fileMap = yDoc.getMap('files');
      
      // Delete the node itself
      fileMap.delete(path);

      // If it's a folder, delete all children starting with that path
      if (path.endsWith('/')) {
          Array.from(fileMap.keys()).forEach(key => {
              if (key.startsWith(path)) {
                  fileMap.delete(key);
              }
          });
      }

      // If active file was deleted, switch to another
      if (activeFile === path || activeFile.startsWith(path)) {
          const remaining = Array.from(fileMap.keys()).filter(k => !k.endsWith('/'));
          setActiveFile(remaining.length > 0 ? remaining[0] : '');
      }
  };

  const renderContent = () => {
    if (!isLoaded) return <div className="flex h-full items-center justify-center"><Loader2 className="animate-spin text-white"/></div>;

    if (user) {
        if (viewState === 'editor' && roomId) return renderEditor();
        if (viewState === 'create') return <RoomDialog onJoin={handleJoinOrCreate} isCreating={true} />;
        if (viewState === 'join') return <RoomDialog onJoin={handleJoinOrCreate} isCreating={false} />;
        return (
            <Dashboard 
                onOpenRoom={(id) => { setRoomId(id); setViewState('editor'); window.history.pushState({}, '', `?room=${id}`); }}
                onCreateNew={() => setViewState('create')} 
                onJoinRoom={() => setViewState('join')}
            />
        );
    }

    if (roomId) return renderEditor();
    return <RoomDialog onJoin={(id) => { setRoomId(id); setViewState('editor'); window.history.pushState({}, '', `?room=${id}`); }} />;
  };

  const renderEditor = () => (
    <div className="flex w-full h-full animate-in fade-in duration-300 relative">
      {isResizing && <div className="absolute inset-0 z-50 cursor-col-resize bg-transparent" />}
      
      {/* 1. File Explorer Sidebar */}
      <FileExplorer 
          files={files} 
          activeFile={activeFile} 
          onSelectFile={setActiveFile} 
          onCreateNode={handleCreateNode} // Updated prop
          onDeleteNode={handleDeleteNode} // Updated prop
      />

      {/* 2. Main Editor Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2 bg-dark-800 border-b border-dark-700">
          <div className="flex items-center gap-3">
             <button 
                onClick={() => navigator.clipboard.writeText(window.location.href)}
                className="flex items-center gap-1.5 px-2 py-1 hover:bg-dark-700 rounded text-xs text-indigo-400 font-mono border border-indigo-500/20 transition-colors"
                title="Copy Link"
             >
                <Share2 className="w-3 h-3" /> {roomId}
             </button>
             <div className="h-4 w-px bg-dark-600 mx-2"></div>
             {/* Current File Display */}
             <span className="text-sm font-medium text-slate-300 flex items-center gap-2">
                <Code2 className="w-4 h-4 text-indigo-400" />
                {activeFile}
             </span>
          </div>
          <button
            onClick={handleRunCode}
            disabled={isExecuting || !isConnected}
            className={`flex items-center gap-2 px-4 py-1.5 rounded text-sm font-medium transition-colors ${
              isExecuting ? 'bg-indigo-500/20 text-indigo-300 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            {isExecuting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
            Run Code
          </button>
        </div>
        
        {/* Editor Instance */}
        <div className="flex-1 relative">
           {yDoc && provider && activeFile && (
              <EditorComponent 
                yDoc={yDoc}
                provider={provider}
                activeFile={activeFile}
                language={activeFile.endsWith('.js') ? 'javascript' : 'python'}
                onCodeChange={() => {}} // Yjs handles this, we might not need local state anymore
                onRunCode={handleRunCode}
              />
           )}
        </div>
      </div>

      <div className={`resizer-handle flex-shrink-0 ${isResizing ? 'active' : ''}`} onMouseDown={startResizing} />

      {/* 3. Terminal Pane */}
      <div className="flex-shrink-0 bg-dark-900 flex flex-col border-l border-dark-700 shadow-xl z-20" style={{ width: terminalWidth }}>
        <div className="flex items-center bg-dark-800 border-b border-dark-700">
           <button onClick={() => setActiveTab('output')} className={`flex-1 px-4 py-2 text-sm font-medium flex items-center justify-center gap-2 transition-colors border-b-2 ${activeTab === 'output' ? 'text-white bg-dark-700/50 border-indigo-500' : 'text-slate-400 hover:text-slate-200 hover:bg-dark-700/30 border-transparent'}`}> <Terminal className="w-4 h-4" /> Output </button>
           <button onClick={() => setActiveTab('input')} className={`flex-1 px-4 py-2 text-sm font-medium flex items-center justify-center gap-2 transition-colors border-b-2 ${activeTab === 'input' ? 'text-white bg-dark-700/50 border-indigo-500' : 'text-slate-400 hover:text-slate-200 hover:bg-dark-700/30 border-transparent'}`}> <Keyboard className="w-4 h-4" /> Input </button>
        </div>
        <div className="flex-1 p-0 overflow-hidden relative">
          {activeTab === 'output' ? <TerminalComponent content={output} /> : <textarea value={stdin} onChange={(e) => setStdin(e.target.value)} className="w-full h-full bg-[#0f172a] text-slate-300 p-4 font-mono text-sm resize-none focus:outline-none" placeholder="Enter standard input (stdin) here..." spellCheck={false} />}
        </div>
      </div>
    </div>
  );

  return (
    <div className={`flex flex-col h-screen bg-dark-900 text-slate-300 ${isResizing ? 'cursor-col-resize select-none' : ''}`}>
      {/* Header (Same as before but stripped for brevity) */}
      <header className="flex items-center justify-between px-6 py-3 bg-dark-800 border-b border-dark-700">
         <div className="flex items-center gap-3 cursor-pointer" onClick={() => { if (user) { setViewState('dashboard'); window.history.pushState({}, '', window.location.pathname); setRoomId(null); }}}>
            <div className="p-2 bg-indigo-600 rounded-lg"><Code2 className="w-5 h-5 text-white" /></div>
            <h1 className="text-xl font-bold text-white tracking-tight">CodeSync</h1>
            {user && viewState === 'dashboard' && <span className="text-xs text-slate-500 border-l border-dark-600 pl-3 ml-1">Dashboard</span>}
         </div>
         <div className="flex items-center gap-4">
            {viewState === 'editor' && <div className="flex items-center gap-2 text-sm">{isConnected ? <Wifi className="w-4 h-4 text-emerald-500" /> : <WifiOff className="w-4 h-4 text-red-500" />}<span className={isConnected ? "text-emerald-500" : "text-red-500"}>{isConnected ? "Connected" : "Disconnected"}</span></div>}
            <SignedOut><SignInButton mode="modal"><button className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-500 transition-colors">Sign In</button></SignInButton></SignedOut>
            <SignedIn>
                <div className="flex items-center gap-4">
                    {viewState === 'editor' && <div className="flex -space-x-2">{connectedPeers.map((peer) => (<div key={peer.id} className="relative group cursor-help"><div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white border-2 border-dark-800 shadow-sm" style={{ backgroundColor: peer.color }}>{peer.name.charAt(0).toUpperCase()}</div><div className="absolute top-10 left-1/2 -translate-x-1/2 bg-black/90 text-white text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-50">{peer.name}</div></div>))}</div>}
                    {viewState !== 'dashboard' && <button onClick={() => { setViewState('dashboard'); window.history.pushState({}, '', window.location.pathname); setRoomId(null); }} className="p-2 hover:bg-dark-700 rounded-lg text-slate-400 hover:text-white transition-colors" title="Back to Dashboard"><LayoutDashboard className="w-5 h-5" /></button>}
                    <UserButton />
                </div>
            </SignedIn>
         </div>
      </header>
      <main className="flex-1 overflow-hidden relative flex">{renderContent()}</main>
    </div>
  );
}

export default App;