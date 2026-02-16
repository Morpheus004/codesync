import React, { useState, useMemo, useRef } from 'react';
import { FileCode, FilePlus, Trash2, Folder, FolderOpen, ChevronRight, ChevronDown, FolderPlus, FileJson, Upload } from 'lucide-react';

interface FileExplorerProps {
  files: string[];
  activeFile: string;
  onSelectFile: (fileName: string) => void;
  onCreateNode: (path: string, isFolder: boolean) => void;
  onDeleteNode: (path: string) => void;
  onUpload?: (files: FileList) => void;
}

// Helper to build tree structure from paths
interface TreeNode {
    name: string;
    path: string;
    type: 'file' | 'folder';
    children: Record<string, TreeNode>;
}

const buildTree = (paths: string[]): TreeNode => {
    const root: TreeNode = { name: 'root', path: '', type: 'folder', children: {} };
    
    paths.sort().forEach(path => {
        const parts = path.split('/');
        let current = root;
        
        parts.forEach((part, index) => {
            if (!part) return; // Skip empty parts (trailing slash)
            
            if (!current.children[part]) {
                const isFolder = index < parts.length - 1 || path.endsWith('/');
                current.children[part] = {
                    name: part,
                    path: isFolder ? path.substring(0, path.indexOf(part) + part.length) + '/' : path,
                    type: isFolder ? 'folder' : 'file',
                    children: {}
                };
            }
            current = current.children[part];
        });
    });
    return root;
};

const FileIcon = ({ name }: { name: string }) => {
    if (name.endsWith('.json')) return <FileJson className="w-4 h-4 text-yellow-500" />;
    if (name.endsWith('.py')) return <FileCode className="w-4 h-4 text-blue-400" />;
    if (name.endsWith('.js') || name.endsWith('.ts')) return <FileCode className="w-4 h-4 text-yellow-400" />;
    if (name.endsWith('.cpp') || name.endsWith('.h')) return <FileCode className="w-4 h-4 text-blue-600" />;
    if (name.endsWith('.java')) return <FileCode className="w-4 h-4 text-orange-500" />;
    return <FileCode className="w-4 h-4 text-slate-400" />;
};

export default function FileExplorer({ 
  files, 
  activeFile, 
  onSelectFile, 
  onCreateNode, 
  onDeleteNode,
  onUpload
}: FileExplorerProps) {
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set(['root']));
  const [creatingState, setCreatingState] = useState<{ type: 'file' | 'folder', parentPath: string } | null>(null);
  const [newName, setNewName] = useState('');

  const tree = useMemo(() => buildTree(files), [files]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && onUpload) {
        onUpload(e.target.files);
    }
  };

  const toggleFolder = (path: string) => {
      const next = new Set(expandedFolders);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      setExpandedFolders(next);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!newName.trim() || !creatingState) return;
      
      let fullPath = creatingState.parentPath + newName.trim();
      if (creatingState.type === 'folder' && !fullPath.endsWith('/')) {
          fullPath += '/';
      }
      
      onCreateNode(fullPath, creatingState.type === 'folder');
      setNewName('');
      setCreatingState(null);
  };

  const renderTree = (node: TreeNode, level = 0) => {
      const isRoot = node.name === 'root';
      const isExpanded = expandedFolders.has(node.path || 'root');
      const isCreatingHere = creatingState && creatingState.parentPath === node.path;
      
      const children = Object.values(node.children).sort((a, b) => {
          if (a.type === b.type) return a.name.localeCompare(b.name);
          return a.type === 'folder' ? -1 : 1;
      });

      return (
          <div key={node.path} style={{ paddingLeft: isRoot ? 0 : 12 }}>
             {!isRoot && (
                 <div 
                    className={`group flex items-center justify-between py-1 px-2 rounded cursor-pointer select-none transition-colors ${
                        activeFile === node.path && node.type === 'file'
                        ? 'bg-indigo-600/20 text-indigo-300 border-l-2 border-indigo-500' 
                        : 'hover:bg-dark-800 text-slate-400 hover:text-slate-200 border-l-2 border-transparent'
                    }`}
                    onClick={(e) => {
                        e.stopPropagation();
                        if (node.type === 'folder') toggleFolder(node.path);
                        else onSelectFile(node.path);
                    }}
                 >
                    <div className="flex items-center gap-1.5 overflow-hidden">
                        {node.type === 'folder' && (
                            <span className="opacity-70">
                                {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                            </span>
                        )}
                        {node.type === 'folder' 
                            ? (isExpanded ? <FolderOpen className="w-4 h-4 text-indigo-400" /> : <Folder className="w-4 h-4 text-indigo-400" />)
                            : <FileIcon name={node.name} />
                        }
                        <span className="truncate text-sm">{node.name}</span>
                    </div>

                    <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
                        {node.type === 'folder' && (
                            <>
                                <button onClick={(e) => { e.stopPropagation(); setCreatingState({ type: 'file', parentPath: node.path }); setExpandedFolders(new Set([...expandedFolders, node.path])); }} className="p-1 hover:text-white" title="New File"><FilePlus className="w-3 h-3" /></button>
                                <button onClick={(e) => { e.stopPropagation(); setCreatingState({ type: 'folder', parentPath: node.path }); setExpandedFolders(new Set([...expandedFolders, node.path])); }} className="p-1 hover:text-white" title="New Folder"><FolderPlus className="w-3 h-3" /></button>
                            </>
                        )}
                        <button onClick={(e) => { e.stopPropagation(); onDeleteNode(node.path); }} className="p-1 hover:text-red-400" title="Delete"><Trash2 className="w-3 h-3" /></button>
                    </div>
                 </div>
             )}

             {/* Render Children */}
             {(isExpanded || isRoot) && (
                 <div>
                     {isCreatingHere && (
                        <form onSubmit={handleCreateSubmit} className="pl-4 pr-2 py-1">
                            <div className="flex items-center gap-2 bg-dark-800 border border-indigo-500/50 rounded px-2 py-1">
                                {creatingState.type === 'folder' ? <Folder className="w-3 h-3 text-indigo-400" /> : <FileCode className="w-3 h-3 text-slate-400" />}
                                <input 
                                    autoFocus
                                    type="text" 
                                    value={newName}
                                    onChange={e => setNewName(e.target.value)}
                                    onBlur={() => setCreatingState(null)}
                                    className="bg-transparent border-none outline-none text-xs text-white w-full placeholder-slate-600"
                                    placeholder={creatingState.type === 'folder' ? "folder name" : "file.py"}
                                />
                            </div>
                        </form>
                     )}
                     {children.map(child => renderTree(child, level + 1))}
                 </div>
             )}
          </div>
      );
  };

  return (
    <div className="flex flex-col h-full bg-dark-900 border-r border-dark-700 w-64 flex-shrink-0">
      <div className="flex items-center justify-between px-4 py-3 border-b border-dark-700 bg-dark-800">
        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Explorer</span>
        <div className="flex gap-1">
             <button onClick={handleUploadClick} className="p-1 hover:bg-dark-700 rounded text-slate-400 hover:text-white" title="Upload Folder">
                <Upload className="w-4 h-4" />
             </button>
             <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                onChange={handleFileChange}
                // @ts-ignore
                webkitdirectory="" 
                directory="" 
                multiple
             />
            <button onClick={() => setCreatingState({ type: 'folder', parentPath: '' })} className="p-1 hover:bg-dark-700 rounded text-slate-400 hover:text-white" title="New Folder"><FolderPlus className="w-4 h-4" /></button>
            <button onClick={() => setCreatingState({ type: 'file', parentPath: '' })} className="p-1 hover:bg-dark-700 rounded text-slate-400 hover:text-white" title="New File"><FilePlus className="w-4 h-4" /></button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto py-2">
        {renderTree(tree)}
      </div>
    </div>
  );
}