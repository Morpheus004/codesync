import React, { useState } from 'react';
import { FileCode, FilePlus, Trash2, FolderOpen, FileJson } from 'lucide-react';

interface FileExplorerProps {
  files: string[];
  activeFile: string;
  onSelectFile: (fileName: string) => void;
  onCreateFile: (fileName: string) => void;
  onDeleteFile: (fileName: string) => void;
}

const FileExplorer: React.FC<FileExplorerProps> = ({ 
  files, 
  activeFile, 
  onSelectFile, 
  onCreateFile, 
  onDeleteFile 
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [newFileName, setNewFileName] = useState('');

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newFileName.trim()) {
        onCreateFile(newFileName.trim());
        setNewFileName('');
        setIsCreating(false);
    }
  };

  const getFileIcon = (name: string) => {
      if (name.endsWith('.json')) return <FileJson className="w-4 h-4 text-yellow-500" />;
      if (name.endsWith('.py')) return <FileCode className="w-4 h-4 text-blue-400" />;
      if (name.endsWith('.js') || name.endsWith('.ts')) return <FileCode className="w-4 h-4 text-yellow-400" />;
      return <FileCode className="w-4 h-4 text-slate-400" />;
  };

  return (
    <div className="flex flex-col h-full bg-dark-900 border-r border-dark-700 w-60 flex-shrink-0">
      <div className="flex items-center justify-between px-4 py-3 border-b border-dark-700 bg-dark-800">
        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
            <FolderOpen className="w-4 h-4" /> Explorer
        </span>
        <button 
            onClick={() => setIsCreating(true)}
            className="p-1 hover:bg-dark-700 rounded text-slate-400 hover:text-white transition-colors"
            title="New File"
        >
            <FilePlus className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-2">
        {files.map((file) => (
            <div 
                key={file}
                className={`group flex items-center justify-between px-4 py-2 cursor-pointer transition-colors ${
                    activeFile === file 
                    ? 'bg-indigo-600/10 text-indigo-400 border-r-2 border-indigo-500' 
                    : 'text-slate-400 hover:bg-dark-800 hover:text-slate-200'
                }`}
                onClick={() => onSelectFile(file)}
            >
                <div className="flex items-center gap-2 text-sm truncate">
                    {getFileIcon(file)}
                    <span className="truncate">{file}</span>
                </div>
                
                {/* Prevent deleting the last file or main entry points if you want constraints */}
                {files.length > 1 && (
                    <button 
                        onClick={(e) => {
                            e.stopPropagation();
                            onDeleteFile(file);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-500/20 hover:text-red-400 rounded transition-all"
                        title="Delete File"
                    >
                        <Trash2 className="w-3.5 h-3.5" />
                    </button>
                )}
            </div>
        ))}

        {isCreating && (
            <form onSubmit={handleCreateSubmit} className="px-3 py-2">
                <div className="flex items-center gap-2 bg-dark-800 border border-indigo-500/50 rounded px-2 py-1">
                    <FileCode className="w-4 h-4 text-indigo-400" />
                    <input 
                        autoFocus
                        type="text"
                        value={newFileName}
                        onChange={(e) => setNewFileName(e.target.value)}
                        onBlur={() => setIsCreating(false)}
                        placeholder="filename.py"
                        className="bg-transparent border-none outline-none text-sm text-white w-full placeholder-slate-600"
                    />
                </div>
            </form>
        )}
      </div>
    </div>
  );
};

export default FileExplorer;