import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDB } from './config/db.js';

import authRoutes from './routes/auth.js';
import photoRoutes from './routes/photos.js';
import pptRoutes from './routes/ppt.js';
import resumeRoutes from './routes/resumes.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

if (!process.env.VERCEL) {
  app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

  const projectRoot = path.resolve(__dirname, '..');
  const clientDistPath = path.join(projectRoot, 'client', 'dist');
  const clientIndexPath = path.join(clientDistPath, 'index.html');

  if (fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));
    app.get(/^\/(?!api(?:\/|$)).*/, (req, res) => {
      res.sendFile(clientIndexPath);
    });
  }
}

app.use('/api', async (req, res, next) => {
  if (req.originalUrl.startsWith('/api/photos/upload-token') && req.body?.type === 'blob.upload-completed') {
    return next();
  }

  try {
    await connectDB();
    next();
  } catch (error) {
    console.error('Database connection unavailable:', error.message || error);
    res.status(503).json({ message: 'Database unavailable. Check the MONGODB_URI environment variable.' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/photos', photoRoutes);
app.use('/api/ppt', pptRoutes);
app.use('/api/resumes', resumeRoutes);

app.get('/', (req, res) => {
  res.json({ status: 'online', message: 'MERN Multi-Tool Application API running successfully.' });
});

app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err.stack || err);
  const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : (err.message?.startsWith('Only JPG') ? 400 : 500);
  res.status(status).json({
    message: err.code === 'LIMIT_FILE_SIZE'
      ? 'Image uploads are limited to 10 MB.'
      : (err.message || 'An unexpected internal server error occurred.')
  });
});

export default app;
