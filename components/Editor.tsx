import React, { useEffect, useState, useRef, useImperativeHandle, forwardRef } from 'react';
import Editor, { OnMount } from '@monaco-editor/react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { MonacoBinding } from 'y-monaco';
import { editor, languages, KeyMod, KeyCode } from 'monaco-editor';
import { Peer } from '../types';

interface EditorProps {
  yDoc: Y.Doc; // Received from parent
  provider: WebsocketProvider; // Received from parent
  activeFile: string; // The file currently selected
  language: string;
  onCodeChange: (code: string) => void;
  onRunCode: () => void;
}

export interface EditorHandle {
    scrollToCursor: (peerId: number) => void;
}

const PYTHON_KEYWORDS = [
    'def', 'class', 'if', 'else', 'elif', 'for', 'while', 'try', 'except', 
    'import', 'from', 'return', 'print', 'len', 'range', 'str', 'int', 
    'list', 'dict', 'set', 'input', 'open', 'with', 'as', 'True', 'False', 
    'None', 'break', 'continue', 'pass', 'lambda', 'yield', 'global'
];

const EditorComponent = forwardRef<EditorHandle, EditorProps>(({ 
  yDoc,
  provider,
  activeFile,
  language, 
  onCodeChange,
  onRunCode
}, ref) => {
  const [editorInstance, setEditorInstance] = useState<editor.IStandaloneCodeEditor | null>(null);
  const bindingRef = useRef<MonacoBinding | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout>();
  const completionDisposableRef = useRef<languages.IDisposable | null>(null);

  useImperativeHandle(ref, () => ({
    scrollToCursor: (peerId: number) => {
      console.log("Jump to cursor requested for:", peerId);
    }
  }));

  // Bind Editor to the Active File in Yjs
  useEffect(() => {
    if (!editorInstance || !yDoc || !provider || !activeFile) return;

    // 1. Get the Y.Text for the specific file
    const fileMap = yDoc.getMap('files');
    
    // Safety check: ensure file exists
    if (!fileMap.has(activeFile)) {
        console.warn(`File ${activeFile} not found in Y.Doc`);
        return;
    }
    
    const yText = fileMap.get(activeFile) as Y.Text;

    // 2. Destroy old binding
    if (bindingRef.current) bindingRef.current.destroy();

    // 3. Create new binding
    const binding = new MonacoBinding(
        yText,
        editorInstance.getModel()!,
        new Set([editorInstance]),
        provider.awareness
    );
    bindingRef.current = binding;
    
    // 4. Update local state
    onCodeChange(editorInstance.getValue());

    return () => {
        bindingRef.current?.destroy();
    };
  }, [yDoc, provider, editorInstance, activeFile]);

  const handleEditorDidMount: OnMount = (editor, monaco) => {
    setEditorInstance(editor);

    // Python IntelliSense
    if (completionDisposableRef.current) completionDisposableRef.current.dispose();
    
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
    
    // Shortcuts
    editor.addCommand(KeyMod.CtrlCmd | KeyCode.Enter, () => {
        setTimeout(() => onRunCode(), 0);
    });

    // Typing Indicator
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

  useEffect(() => {
      return () => {
          if (completionDisposableRef.current) completionDisposableRef.current.dispose();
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
        suggest: { showKeywords: true, showSnippets: true }
      }}
      onMount={handleEditorDidMount}
      loading={<div className="text-white p-4">Loading Editor...</div>}
    />
  );
});

export default EditorComponent;