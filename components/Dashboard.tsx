import React, { useEffect, useState } from 'react';
import { useUser } from '@clerk/clerk-react';
import { Plus, Code, Clock, Loader2, FolderOpen, Hash } from 'lucide-react';
import { getUserRooms } from '../services/api';
import { RoomInfo } from '../types';

interface DashboardProps {
    onOpenRoom: (roomId: string) => void;
    onCreateNew: () => void;
    onJoinRoom: () => void; // New Prop
}

const Dashboard: React.FC<DashboardProps> = ({ onOpenRoom, onCreateNew, onJoinRoom }) => {
    const { user } = useUser();
    const [rooms, setRooms] = useState<RoomInfo[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (user) {
            getUserRooms(user.id)
                .then(setRooms)
                .catch(err => console.error(err))
                .finally(() => setLoading(false));
        }
    }, [user]);

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center h-full text-slate-500">
                <Loader2 className="w-8 h-8 animate-spin mb-2" />
                <p>Loading projects...</p>
            </div>
        );
    }

    return (
        <div className="container mx-auto px-6 py-8 h-full overflow-auto">
            <div className="flex items-center justify-between mb-8">
                <div>
                    <h2 className="text-2xl font-bold text-white">My Projects</h2>
                    <p className="text-slate-400 text-sm mt-1">Manage and rejoin your collaborative sessions.</p>
                </div>
                <div className="flex items-center gap-3">
                    <button 
                        onClick={onJoinRoom}
                        className="flex items-center gap-2 bg-dark-800 hover:bg-dark-700 text-slate-300 border border-dark-600 px-4 py-2 rounded-lg font-medium transition-colors"
                    >
                        <Hash className="w-4 h-4" /> Join Room
                    </button>
                    <button 
                        onClick={onCreateNew}
                        className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg font-medium transition-colors shadow-lg shadow-indigo-600/20"
                    >
                        <Plus className="w-4 h-4" /> New Project
                    </button>
                </div>
            </div>

            {rooms.length === 0 ? (
                <div className="text-center py-20 border-2 border-dashed border-dark-700 rounded-xl bg-dark-800/50">
                    <FolderOpen className="w-12 h-12 text-dark-600 mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-slate-300">No projects yet</h3>
                    <p className="text-slate-500 mb-6">Create your first collaborative environment to get started.</p>
                    <button 
                        onClick={onCreateNew}
                        className="text-indigo-400 hover:text-indigo-300 font-medium"
                    >
                        Create a project now &rarr;
                    </button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {rooms.map((room) => (
                        <div 
                            key={room._id}
                            onClick={() => onOpenRoom(room.roomId)}
                            className="group bg-dark-800 border border-dark-700 hover:border-indigo-500/50 rounded-xl p-5 cursor-pointer transition-all hover:shadow-lg hover:shadow-indigo-500/10"
                        >
                            <div className="flex justify-between items-start mb-4">
                                <div className="p-2 bg-dark-900 rounded-lg group-hover:bg-indigo-500/10 transition-colors">
                                    <Code className="w-5 h-5 text-indigo-400" />
                                </div>
                                <span className="text-xs font-mono text-slate-500 bg-dark-900 px-2 py-1 rounded">
                                    {room.roomId}
                                </span>
                            </div>
                            
                            <h3 className="text-lg font-semibold text-white mb-2 truncate pr-2">
                                {room.title || "Untitled Project"}
                            </h3>
                            
                            <div className="flex items-center gap-4 text-xs text-slate-400 mt-4 border-t border-dark-700 pt-4">
                                <div className="flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>{new Date(room.updatedAt).toLocaleDateString()}</span>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default Dashboard;