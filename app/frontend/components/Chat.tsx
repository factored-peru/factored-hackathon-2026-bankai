'use client';

import React, { useState, useRef, useEffect } from 'react';
import { ConversationMessage } from '../lib/types';

interface ChatProps {
  messages: ConversationMessage[];
  onSendMessage: (text: string) => void;
  isTyping?: boolean;
  systemAlert?: string | null;
  problemAlert?: string | null;
  placeholder?: string;
  isRealMode?: boolean;
  disabled?: boolean;
}

export const Chat: React.FC<ChatProps> = ({
  messages,
  onSendMessage,
  isTyping = false,
  systemAlert = null,
  problemAlert = null,
  placeholder = 'Escribe tu mensaje aquí... (Enter para enviar, Shift+Enter para nueva línea)',
  isRealMode = true,
  disabled = false,
}) => {
  const [inputText, setInputText] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping, systemAlert, problemAlert]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (disabled) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSend = () => {
    if (disabled) return;
    const trimmed = inputText.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setInputText('');
  };

  const suggestions = [
    '💳 Tengo un cobro no reconocido de 450 USD',
    '🚨 Solicito disputar la transacción rechazada',
    '🔒 Solicitar escalamiento a un operador humano',
    '📋 Consultar estado de mi caso de disputa',
  ];

  return (
    <div className="chat-container">
      <div className="chat-messages" role="log" aria-label="Mensajes de conversación">
        {messages.length === 0 && (
          <div style={{ padding: '2.5rem 1rem', textAlign: 'center' }}>
            <h3 style={{ fontSize: '1.15rem', color: 'var(--text-ink)', marginBottom: '0.5rem', fontWeight: 700 }}>
              💬 Atención al Cliente Bankai
            </h3>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              Inicia la conversación escribiendo tu consulta a continuación...
            </p>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === 'customer';
          const isBackoffice = msg.role === 'backoffice';

          let bubbleClass = 'assistant';
          if (isUser) bubbleClass = 'customer';
          if (isBackoffice) bubbleClass = 'backoffice';

          const displayContent =
            isUser && msg.content?.includes('[Mensaje de cliente recibido')
              ? 'Consulta de soporte enviada'
              : msg.content;

          return (
            <div key={msg.messageId} className={`chat-bubble ${bubbleClass}`}>
              <div style={{ fontSize: '0.72rem', opacity: 0.9, marginBottom: '0.25rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                {isUser
                  ? 'Cliente'
                  : isBackoffice
                  ? 'Operador de Backoffice'
                  : 'Asistente'}
              </div>

              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>{displayContent}</div>

              <div style={{ fontSize: '0.68rem', opacity: 0.65, marginTop: '0.3rem', textAlign: 'right' }}>
                {msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
              </div>
            </div>
          );
        })}

        {systemAlert && (
          <div className="chat-bubble system">
            <strong>Aviso:</strong> {systemAlert}
          </div>
        )}

        {problemAlert && (
          <div className="chat-bubble system-problem">
            <strong>Error:</strong> {problemAlert}
          </div>
        )}

        {isTyping && (
          <div className="typing-indicator">
            <span>El asistente está procesando tu solicitud...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className="chat-input-area">
        <div className="chat-form">
          <textarea
            className="chat-input"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            rows={1}
            disabled={disabled}
          />

          <button
            className="btn-primary"
            onClick={handleSend}
            disabled={disabled || !inputText.trim()}
            type="button"
            style={{ padding: '0.65rem 1.2rem', height: '42px' }}
          >
            Enviar
          </button>
        </div>
      </div>
    </div>
  );
};
