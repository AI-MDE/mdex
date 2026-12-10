// RuntimeApp drawn against a runtime at /rt: the browser tests answer its requests (test/ui/runtime-menu.test.mjs).
import { createRoot } from 'react-dom/client';
import { RuntimeApp } from '../src/react/RuntimeApp.jsx';
import './page.css';

createRoot(document.getElementById('root')).render(<RuntimeApp origin="/rt" />);
