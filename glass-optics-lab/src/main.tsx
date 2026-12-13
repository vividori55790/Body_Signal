import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/optics.css';
import { GlassLabApp } from './GlassLabApp';
import { applyGlassTokensToDocument, DEFAULT_GLASS_TOKENS } from './engine/glassTokens';

applyGlassTokensToDocument(DEFAULT_GLASS_TOKENS);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <GlassLabApp />
  </React.StrictMode>
);
