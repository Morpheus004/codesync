import React, { useState } from 'react';
import { ArrowRight, Hash, FileText } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { useUser } from '@clerk/clerk-react';

interface RoomDialogProps {
  onJoin: (roomId: string, title?: string) => void;
  isCreating?: boolean;
}

const RoomDialog: React.FC<RoomDialogProps> = ({ onJoin, isCreating = false }) => {
  const { isSignedIn } = useUser();
  const [inputRoomId, setInputRoomId] = useState('');
  const [inputTitle, setInputTitle] = useState('');

  const createNewRoom = () => {
    const newId = uuidv4().substring(0, 8);
    // If signed in, we pass the title from state (or default)
    // If not signed in, title is undefined (backend handles default)
    const title = inputTitle.trim() || undefined; 
    onJoin(newId, title);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputRoomId.trim()) {
      onJoin(inputRoomId.trim());
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full animate-in fade-in zoom-in duration-300">
      <div className="w-full max-w-md p-8 bg-dark-800 rounded-2xl border border-dark-700 shadow-2xl">
        <h2 className="text-2xl font-bold text-white mb-6 text-center">
            {isCreating ? "Create New Project" : "Join Workspace"}
        </h2>
        
        {!isCreating ? (
            /* Join Existing Room Flow */
            <form onSubmit={handleJoin} className="space-y-4">
            <div>
                <label className="block text-sm font-medium text-slate-400 mb-1">
                Room ID
                </label>
                <div className="relative">
                <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                    type="text"
                    value={inputRoomId}
                    onChange={(e) => setInputRoomId(e.target.value)}
                    placeholder="Enter existing room ID..."
                    className="w-full pl-10 pr-4 py-2 bg-dark-900 border border-dark-700 rounded-lg text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                />
                </div>
            </div>
            
            <button
                type="submit"
                disabled={!inputRoomId.trim()}
                className="w-full py-2 px-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded-lg transition-colors flex items-center justify-center gap-2"
            >
                Join Room <ArrowRight className="w-4 h-4" />
            </button>
            </form>
        ) : (
            /* Create New Room Flow (Dashboard Mode) */
            <div className="space-y-4">
                 <div>
                    <label className="block text-sm font-medium text-slate-400 mb-1">
                    Project Title
                    </label>
                    <div className="relative">
                    <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                    <input
                        type="text"
                        value={inputTitle}
                        onChange={(e) => setInputTitle(e.target.value)}
                        placeholder="My Awesome Project"
                        className="w-full pl-10 pr-4 py-2 bg-dark-900 border border-dark-700 rounded-lg text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                    />
                    </div>
                </div>
                <button
                    onClick={createNewRoom}
                    className="w-full py-2 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-medium rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                    Create Project <ArrowRight className="w-4 h-4" />
                </button>
            </div>
        )}

        {!isCreating && (
            <>
                <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-dark-700"></div>
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-dark-800 px-2 text-slate-500">Or start fresh</span>
                </div>
                </div>

                <button
                onClick={createNewRoom}
                className="w-full py-2 px-4 bg-dark-700 hover:bg-dark-600 text-white font-medium rounded-lg transition-colors border border-dark-600"
                >
                Create New Room
                </button>
            </>
        )}
      </div>
    </div>
  );
};

export default RoomDialog;