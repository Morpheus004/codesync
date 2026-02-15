import React, { useState, useEffect, useCallback } from 'react';
import { SignedIn, SignedOut, SignInButton, UserButton, useUser } from '@clerk/clerk-react';
import { Terminal, Code2, Wifi, WifiOff, Play, Loader2, LayoutDashboard, Share2, Keyboard } from 'lucide-react';
import EditorComponent, { EditorHandle } from './components/Editor';
import TerminalComponent from './components/Terminal';
import RoomDialog from './components/RoomDialog';
import Dashboard from './components/Dashboard';
import { executeCode, createRoom } from './services/api';
import { Peer } from './types';

type Language = 'python' | 'javascript';
type ViewState = 'dashboard' | 'editor' | 'create' | 'join';

function App() {
  const { user, isLoaded } = useUser();
  const [roomId, setRoomId] = useState<string | null>(null);
  const [output, setOutput] = useState<string>('Ready to execute...');
  const [isExecuting, setIsExecuting] = useState(false);
  const [language, setLanguage] = useState<Language>('python');
  const [code, setCode] = useState<string>(''); 
  const [connectedPeers, setConnectedPeers] = useState<Peer[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  
  // Standard Input State
  const [stdin, setStdin] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'output' | 'input'>('output');
  
  const [viewState, setViewState] = useState<ViewState>('dashboard');

  // --- Resizable Terminal State ---
  const [terminalWidth, setTerminalWidth] = useState(400);
  const [isResizing, setIsResizing] = useState(false);

  // Handle URL Params on Load (e.g. ?room=123)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      setRoomId(roomParam);
      setViewState('editor');
    }
  }, []);

  const handleRunCode = async () => {
    if (!code) return;
    setIsExecuting(true);
    setOutput('Running container...');
    setActiveTab('output'); 
    
    try {
      const result = await executeCode(language, code, stdin);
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

  const handleJoinOrCreate = async (id: string, title?: string) => {
    if (user && title) {
        try {
            await createRoom(id, title, user.id);
        } catch (e) {
            console.error("Failed to register room:", e);
        }
    }
    setRoomId(id);
    setViewState('editor');
    window.history.pushState({}, '', `?room=${id}`);
  };

  // --- Resizing Logic ---
  const startResizing = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation(); // Stop event bubbling
    setIsResizing(true);
  }, []);

  const stopResizing = useCallback(() => {
    setIsResizing(false);
  }, []);

  const resize = useCallback((e: MouseEvent) => {
    if (isResizing) {
        // Calculate new width from right edge of screen
        const newWidth = window.innerWidth - e.clientX;
        // Constraints: Min 200px, Max 60% of screen
        if (newWidth > 200 && newWidth < window.innerWidth * 0.6) {
            setTerminalWidth(newWidth);
        }
    }
  }, [isResizing]);

  useEffect(() => {
    if (isResizing) {
        window.addEventListener('mousemove', resize);
        window.addEventListener('mouseup', stopResizing);
        // Add a global cursor style to body to prevent flickering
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


  const renderContent = () => {
    if (!isLoaded) return <div className="flex h-full items-center justify-center"><Loader2 className="animate-spin text-white"/></div>;

    if (user) {
        if (viewState === 'editor' && roomId) return renderEditor();
        if (viewState === 'create') return <RoomDialog onJoin={handleJoinOrCreate} isCreating={true} />;
        if (viewState === 'join') return <RoomDialog onJoin={handleJoinOrCreate} isCreating={false} />;
        
        return (
            <Dashboard 
                onOpenRoom={(id) => { 
                    setRoomId(id); 
                    setViewState('editor'); 
                    window.history.pushState({}, '', `?room=${id}`);
                }}
                onCreateNew={() => setViewState('create')} 
                onJoinRoom={() => setViewState('join')}
            />
        );
    }

    if (roomId) return renderEditor();
    
    return <RoomDialog onJoin={(id) => { 
        setRoomId(id); 
        setViewState('editor');
        window.history.pushState({}, '', `?room=${id}`);
    }} />;
  };

  const renderEditor = () => (
    <div className="flex w-full h-full animate-in fade-in duration-300 relative">
      
      {/* Resizing Overlay: Covers iframe/editor to capture mouse events smoothly */}
      {isResizing && (
        <div className="absolute inset-0 z-50 cursor-col-resize bg-transparent" />
      )}

      {/* Editor Pane (Flex Grow) */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2 bg-dark-800 border-b border-dark-700">
          <div className="flex items-center gap-3">
             <button 
                onClick={() => {
                    navigator.clipboard.writeText(window.location.href);
                }}
                className="flex items-center gap-1.5 px-2 py-1 hover:bg-dark-700 rounded text-xs text-indigo-400 font-mono border border-indigo-500/20 transition-colors"
                title="Copy Link"
             >
                <Share2 className="w-3 h-3" />
                {roomId}
             </button>
            <select 
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="bg-dark-900 border border-dark-700 text-sm rounded px-2 py-1 outline-none focus:border-indigo-500"
            >
              <option value="python">Python 3.10</option>
              <option value="javascript">Node.js 18</option>
            </select>
            <div className="text-xs text-slate-500 hidden md:block">
                Press <kbd className="bg-dark-700 px-1 rounded text-slate-300">Ctrl</kbd> + <kbd className="bg-dark-700 px-1 rounded text-slate-300">Enter</kbd> to run
            </div>
          </div>
          <button
            onClick={handleRunCode}
            disabled={isExecuting || !isConnected}
            className={`flex items-center gap-2 px-4 py-1.5 rounded text-sm font-medium transition-colors ${
              isExecuting 
                ? 'bg-indigo-500/20 text-indigo-300 cursor-not-allowed' 
                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            {isExecuting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
            Run Code
          </button>
        </div>
        <div className="flex-1 relative">
          <EditorComponent 
            roomId={roomId!} 
            username={user?.fullName || user?.username || "Anonymous"} 
            language={language}
            onCodeChange={setCode}
            onConnectionStatusChange={setIsConnected}
            onPeersChange={setConnectedPeers}
            onRunCode={handleRunCode}
          />
        </div>
      </div>

      {/* Resizer Handle */}
      <div 
        className={`resizer-handle flex-shrink-0 ${isResizing ? 'active' : ''}`}
        onMouseDown={startResizing}
      />

      {/* Terminal Pane (Resizable Width) */}
      <div 
        className="flex-shrink-0 bg-dark-900 flex flex-col border-l border-dark-700 shadow-xl z-20"
        style={{ width: terminalWidth }}
      >
        {/* Tabs */}
        <div className="flex items-center bg-dark-800 border-b border-dark-700">
           <button 
             onClick={() => setActiveTab('output')}
             className={`flex-1 px-4 py-2 text-sm font-medium flex items-center justify-center gap-2 transition-colors border-b-2 ${
                activeTab === 'output' 
                ? 'text-white bg-dark-700/50 border-indigo-500' 
                : 'text-slate-400 hover:text-slate-200 hover:bg-dark-700/30 border-transparent'
             }`}
           >
             <Terminal className="w-4 h-4" /> Output
           </button>
           <button 
             onClick={() => setActiveTab('input')}
             className={`flex-1 px-4 py-2 text-sm font-medium flex items-center justify-center gap-2 transition-colors border-b-2 ${
                activeTab === 'input' 
                ? 'text-white bg-dark-700/50 border-indigo-500' 
                : 'text-slate-400 hover:text-slate-200 hover:bg-dark-700/30 border-transparent'
             }`}
           >
             <Keyboard className="w-4 h-4" /> Input
           </button>
        </div>
        
        {/* Content Area */}
        <div className="flex-1 p-0 overflow-hidden relative">
          {activeTab === 'output' ? (
             <TerminalComponent content={output} />
          ) : (
             <textarea 
               value={stdin}
               onChange={(e) => setStdin(e.target.value)}
               className="w-full h-full bg-[#0f172a] text-slate-300 p-4 font-mono text-sm resize-none focus:outline-none"
               placeholder="Enter standard input (stdin) here..."
               spellCheck={false}
             />
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className={`flex flex-col h-screen bg-dark-900 text-slate-300 ${isResizing ? 'cursor-col-resize select-none' : ''}`}>
      <header className="flex items-center justify-between px-6 py-3 bg-dark-800 border-b border-dark-700">
        <div className="flex items-center gap-3 cursor-pointer" onClick={() => {
            if (user) {
                setViewState('dashboard');
                window.history.pushState({}, '', window.location.pathname);
                setRoomId(null);
            }
        }}>
          <div className="p-2 bg-indigo-600 rounded-lg">
            <Code2 className="w-5 h-5 text-white" />
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">CodeSync</h1>
          {user && viewState === 'dashboard' && (
             <span className="text-xs text-slate-500 border-l border-dark-600 pl-3 ml-1">Dashboard</span>
          )}
        </div>

        <div className="flex items-center gap-4">
          {viewState === 'editor' && (
            <div className="flex items-center gap-2 text-sm">
                {isConnected ? <Wifi className="w-4 h-4 text-emerald-500" /> : <WifiOff className="w-4 h-4 text-red-500" />}
                <span className={isConnected ? "text-emerald-500" : "text-red-500"}>
                {isConnected ? "Connected" : "Disconnected"}
                </span>
            </div>
          )}

          <div className="h-6 w-px bg-dark-700 mx-2" />

          <SignedOut>
            <SignInButton mode="modal">
              <button className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-500 transition-colors">
                Sign In
              </button>
            </SignInButton>
          </SignedOut>
          
          <SignedIn>
            <div className="flex items-center gap-4">
              {viewState === 'editor' && (
                <div className="flex -space-x-2">
                    {connectedPeers.map((peer) => (
                    <div key={peer.id} className="relative group cursor-help">
                        <div 
                            className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white border-2 border-dark-800 shadow-sm"
                            style={{ backgroundColor: peer.color }}
                        >
                        {peer.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="absolute top-10 left-1/2 -translate-x-1/2 bg-black/90 text-white text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-50">
                            {peer.name}
                        </div>
                    </div>
                    ))}
                </div>
              )}
              
              {viewState !== 'dashboard' && (
                  <button 
                    onClick={() => {
                        setViewState('dashboard');
                        window.history.pushState({}, '', window.location.pathname);
                        setRoomId(null);
                    }}
                    className="p-2 hover:bg-dark-700 rounded-lg text-slate-400 hover:text-white transition-colors"
                    title="Back to Dashboard"
                  >
                    <LayoutDashboard className="w-5 h-5" />
                  </button>
              )}
              <UserButton />
            </div>
          </SignedIn>
        </div>
      </header>

      <main className="flex-1 overflow-hidden relative flex">
         {renderContent()}
      </main>
    </div>
  );
}

export default App;