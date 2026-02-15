import React, { useEffect, useState, useRef, useImperativeHandle, forwardRef } from 'react';
import Editor, { OnMount } from '@monaco-editor/react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { MonacoBinding } from 'y-monaco';
import { editor, languages, KeyMod, KeyCode } from 'monaco-editor';
import { Peer } from '../types';

interface EditorProps {
  roomId: string;
  username: string;
  language: string;
  onCodeChange: (code: string) => void;
  onConnectionStatusChange: (status: boolean) => void;
  onPeersChange: (peers: Peer[]) => void;
  onRunCode: () => void; // New Prop for Shortcut
}

export interface EditorHandle {
    scrollToCursor: (peerId: number) => void;
}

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
    const index = Math.abs(hash) % USER_COLORS.length;
    return USER_COLORS[index];
};

const PYTHON_KEYWORDS = [
    'def', 'class', 'if', 'else', 'elif', 'for', 'while', 'try', 'except', 
    'import', 'from', 'return', 'print', 'len', 'range', 'str', 'int', 
    'list', 'dict', 'set', 'input', 'open', 'with', 'as', 'True', 'False', 
    'None', 'break', 'continue', 'pass', 'lambda', 'yield', 'global'
];

const EditorComponent = forwardRef<EditorHandle, EditorProps>(({ 
  roomId, 
  username, 
  language, 
  onCodeChange,
  onConnectionStatusChange,
  onPeersChange,
  onRunCode
}, ref) => {
  const [editorInstance, setEditorInstance] = useState<editor.IStandaloneCodeEditor | null>(null);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);
  const [yDoc, setYDoc] = useState<Y.Doc | null>(null);
  const bindingRef = useRef<MonacoBinding | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout>();
  const completionDisposableRef = useRef<languages.IDisposable | null>(null);

  useImperativeHandle(ref, () => ({
    scrollToCursor: (peerId: number) => {
      // Future implementation for jumping to peer
      console.log("Jump to cursor requested for:", peerId);
    }
  }));

  const updateCursorStyles = (peers: Peer[]) => {
    const styleId = 'yjs-cursor-styles';
    let styleSheet = document.getElementById(styleId);
    if (!styleSheet) {
        styleSheet = document.createElement('style');
        styleSheet.id = styleId;
        document.head.appendChild(styleSheet);
    }
    
    const css = peers.map(peer => `
        .yRemoteSelectionHead-${peer.id} {
            border-left: 2px solid ${peer.color};
        }
        .yRemoteSelectionHead-${peer.id}::after {
            content: "${peer.name}";
            position: absolute;
            top: -20px;
            left: -2px;
            background: ${peer.color};
            color: #1e1e1e;
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: bold;
            pointer-events: none;
            z-index: 100;
            white-space: nowrap;
        }
        .yRemoteSelection-${peer.id} {
            background-color: ${peer.color}40;
        }
    `).join('\n');
    
    styleSheet.innerHTML = css;
  };

  useEffect(() => {
    if (!roomId) return;

    if (provider) provider.destroy();
    if (yDoc) yDoc.destroy();

    const doc = new Y.Doc();
    setYDoc(doc);

    const wsProvider = new WebsocketProvider(WEBSOCKET_ENDPOINT, roomId, doc);

    wsProvider.on('status', (event: any) => {
      onConnectionStatusChange(event.status === 'connected');
    });

    const awareness = wsProvider.awareness;
    const color = getUserColor(username);
    
    awareness.setLocalStateField('user', {
      name: username,
      color: color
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
      
      onPeersChange(peers);
      updateCursorStyles(peers);
    });

    setProvider(wsProvider);

    return () => {
      wsProvider.destroy();
      doc.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  useEffect(() => {
    if (!editorInstance || !yDoc || !provider) return;
    const type = yDoc.getText('monaco');

    if (bindingRef.current) bindingRef.current.destroy();

    const binding = new MonacoBinding(
        type,
        editorInstance.getModel()!,
        new Set([editorInstance]),
        provider.awareness
    );
    bindingRef.current = binding;
    onCodeChange(editorInstance.getValue());

    return () => {
        bindingRef.current?.destroy();
    };
  }, [yDoc, provider, editorInstance]);

  const handleEditorDidMount: OnMount = (editor, monaco) => {
    setEditorInstance(editor);

    // 1. Register Custom Python IntelliSense
    // Ensure we don't register duplicate providers if component re-mounts
    if (completionDisposableRef.current) {
        completionDisposableRef.current.dispose();
    }

    completionDisposableRef.current = monaco.languages.registerCompletionItemProvider('python', {
        provideCompletionItems: (model, position) => {
            const word = model.getWordUntilPosition(position);
            const range = {
                startLineNumber: position.lineNumber,
                endLineNumber: position.lineNumber,
                startColumn: word.startColumn,
                endColumn: word.endColumn,
            };

            const suggestions = PYTHON_KEYWORDS.map(keyword => ({
                label: keyword,
                kind: monaco.languages.CompletionItemKind.Keyword,
                insertText: keyword,
                range: range,
            }));

            return { suggestions: suggestions };
        }
    });
    
    // 2. Bind Shortcuts (Ctrl+Enter to Run)
    editor.addCommand(KeyMod.CtrlCmd | KeyCode.Enter, () => {
        console.log("Shortcut Triggered: Run Code");
        // We use a timeout to break out of the editor's execution stack
        setTimeout(() => {
            onRunCode();
        }, 0);
    });

    // 3. Typing Indicator
    editor.onDidChangeModelContent(() => {
        onCodeChange(editor.getValue());
        if (provider) {
            provider.awareness.setLocalStateField('isTyping', true);
            if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
            typingTimeoutRef.current = setTimeout(() => {
                provider.awareness.setLocalStateField('isTyping', false);
            }, 1000);
        }
    });
  };

  // Cleanup provider on unmount
  useEffect(() => {
      return () => {
          if (completionDisposableRef.current) {
              completionDisposableRef.current.dispose();
          }
      };
  }, []);

  return (
    <Editor
      height="100%"
      language={language}
      theme="vs-dark"
      options={{
        minimap: { enabled: false },
        fontSize: 14,
        fontFamily: "'JetBrains Mono', monospace",
        scrollBeyondLastLine: false,
        automaticLayout: true,
        padding: { top: 16 },
        cursorBlinking: 'smooth',
        cursorSmoothCaretAnimation: 'on',
        suggest: {
            showKeywords: true,
            showSnippets: true,
        }
      }}
      onMount={handleEditorDidMount}
      loading={<div className="text-white p-4">Loading Editor...</div>}
    />
  );
});

export default EditorComponent;