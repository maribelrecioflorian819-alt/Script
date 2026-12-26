import React, { useState } from 'react';
import { marked } from 'marked';
import { Copy, Check, PanelRightOpen } from 'lucide-react';

/**
 * Splits markdown content into alternating prose and fenced code blocks
 * so code blocks get interactive Copy + Open in Artifact controls.
 */
function parseSegments(text) {
  const segments = [];
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'markdown',
        content: text.slice(lastIndex, match.index),
      });
    }
    segments.push({
      type: 'code',
      lang: match[1] || 'lua',
      code: match[2].trimEnd(),
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({
      type: 'markdown',
      content: text.slice(lastIndex),
    });
  }

  return segments;
}

function CodeBlock({ lang, code, onOpenArtifact }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="code-block-wrap">
      <div className="code-block-header">
        <span>{lang || 'luau'}</span>
        <div className="code-block-actions">
          <button type="button" className="code-action-btn" onClick={handleCopy}>
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>
          <button
            type="button"
            className="code-action-btn primary"
            onClick={() =>
              onOpenArtifact({
                title: `Script.${lang === 'lua' || lang === 'luau' ? 'luau' : lang || 'luau'}`,
                lang,
                code,
              })
            }
          >
            <PanelRightOpen size={12} />
            <span>Artefacto</span>
          </button>
        </div>
      </div>
      <pre className="code-block-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default function MarkdownMessage({ content, onOpenArtifact }) {
  const segments = parseSegments(content || '');

  return (
    <div>
      {segments.map((seg, i) => {
        if (seg.type === 'code') {
          return (
            <CodeBlock
              key={i}
              lang={seg.lang}
              code={seg.code}
              onOpenArtifact={onOpenArtifact}
            />
          );
        }
        const html = marked.parse(seg.content, { breaks: true });
        return <div key={i} dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </div>
  );
}
