import React from 'react';

interface TerminalProps {
    content: string;
}

const TerminalComponent: React.FC<TerminalProps> = ({ content }) => {
    return (
        <div className="h-full w-full bg-[#0f172a] p-4 font-mono text-sm overflow-auto text-slate-300 whitespace-pre-wrap">
            <div className="flex gap-2 mb-2 opacity-50">
                <div className="w-2.5 h-2.5 rounded-full bg-red-500"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-yellow-500"></div>
                <div className="w-2.5 h-2.5 rounded-full bg-green-500"></div>
            </div>
            {content ? (
                <span>{content}</span>
            ) : (
                <span className="text-slate-600 italic">No output to display.</span>
            )}
            <div className="animate-pulse inline-block w-2 h-4 bg-slate-500 ml-1 align-middle"></div>
        </div>
    );
};

export default TerminalComponent;