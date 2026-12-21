import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as JSXRuntime from 'react/jsx-runtime';
import { createRoot } from 'react-dom/client';
declare global { interface Window { __GLRICH_CUSTOM_REACT__: { React: typeof React; ReactDOM: typeof ReactDOM; JSXRuntime: typeof JSXRuntime; createRoot: typeof createRoot } } }
window.__GLRICH_CUSTOM_REACT__ = { React, ReactDOM, JSXRuntime, createRoot };
