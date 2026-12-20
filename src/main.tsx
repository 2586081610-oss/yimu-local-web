import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { installStandaloneMockApi } from './mock/standaloneApi';
import './index.css';

installStandaloneMockApi();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
