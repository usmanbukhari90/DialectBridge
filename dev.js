// Runs the site on this computer: npm run dev. Vercel does not use this file.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import urduAudio from './api/urdu-audio.js';
import dialectAudio from './api/dialect-audio.js';
import punjabiScript from './api/punjabi-script.js';

const API = { '/api/urdu-audio': urduAudio, '/api/dialect-audio': dialectAudio, '/api/punjabi-script': punjabiScript };

const FILES = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/intro.js': ['intro.js', 'text/javascript'], '/gate-developers.png': ['gate-developers.png', 'image/png'] };
const port = process.env.PORT || 3000;

http.createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
  try {
    if (API[path]) {
      let body = '';
      for await (const c of req) body += c;
      try { req.body = JSON.parse(body || '{}'); } catch { return res.status(400).json({ error: 'Invalid request.' }); }
      return await API[path](req, res);
    }
    if (!FILES[path]) return res.status(404).end('Not found');
    const [file, type] = FILES[path];
    res.setHeader('Content-Type', type + '; charset=utf-8');
    res.end(await readFile(new URL('./public/' + file, import.meta.url)));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.status(500).json({ error: 'Server error.' });
  }
}).listen(port, '127.0.0.1', () => console.log(`Dialect Bridge: http://localhost:${port}  |  Gemini key: ${process.env.GEMINI_API_KEY ? 'found' : 'missing, add it to .env'}`));
