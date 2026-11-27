import express from 'express';
import { del } from '@vercel/blob';
import { handleUpload } from '@vercel/blob/client';
import authMiddleware from '../middleware/authMiddleware.js';
import { PhotoStore } from '../models/PhotoProject.js';

const router = express.Router();
const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxImageSize = 10 * 1024 * 1024;

const isBlobUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.endsWith('.public.blob.vercel-storage.com');
  } catch {
    return false;
  }
};

const authorizeUploadRequest = (req, res, next) => {
  if (req.body?.type === 'blob.upload-completed') {
    return next();
  }
  return authMiddleware(req, res, next);
};

router.post('/upload-token', authorizeUploadRequest, async (req, res) => {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(503).json({ message: 'Photo uploads are unavailable. Configure a Vercel Blob read-write token.' });
  }

  try {
    const response = await handleUpload({
      body: req.body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith('photos/')) {
          throw new Error('Photo uploads must use the photos path.');
        }

        return {
          allowedContentTypes: allowedImageTypes,
          maximumSizeInBytes: maxImageSize,
          addRandomSuffix: true
        };
      }
    });
    res.json(response);
  } catch (error) {
    console.error('Photo upload token error:', error);
    res.status(400).json({ message: error.message || 'Could not authorize photo upload.' });
  }
});

router.post('/', authMiddleware, async (req, res) => {
  const { name, originalUrl, width, height } = req.body;
  if (!isBlobUrl(originalUrl)) {
    return res.status(400).json({ message: 'A valid Vercel Blob image URL is required.' });
  }

  try {
    const project = await PhotoStore.create({
      userId: req.user.id,
      name: name || 'Untitled Photo',
      originalUrl,
      editedUrl: originalUrl,
      width: Number(width) || 800,
      height: Number(height) || 600,
      filters: {}
    });
    res.status(201).json(project);
  } catch (error) {
    try {
      await del(originalUrl);
    } catch (cleanupError) {
      console.error('Could not remove unreferenced photo upload:', cleanupError);
    }
    console.error('Photo project creation error:', error);
    res.status(500).json({ message: 'Server error creating photo project.' });
  }
});

router.get('/', authMiddleware, async (req, res) => {
  try {
    const projects = await PhotoStore.findByUser(req.user.id);
    res.json(projects);
  } catch (error) {
    console.error('Fetch photos error:', error);
    res.status(500).json({ message: 'Server error retrieving photo projects.' });
  }
});

router.put('/:id/edited', authMiddleware, async (req, res) => {
  const { editedUrl, name, width, height, filters } = req.body;
  if (!isBlobUrl(editedUrl)) {
    return res.status(400).json({ message: 'A valid Vercel Blob image URL is required.' });
  }

  try {
    const project = await PhotoStore.findById(req.params.id);
    if (!project) {
      return res.status(404).json({ message: 'Photo project not found.' });
    }
    if (project.userId !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized to modify this project.' });
    }

    const updated = await PhotoStore.update(req.params.id, {
      name: name || project.name,
      editedUrl,
      width: Number(width) || project.width,
      height: Number(height) || project.height,
      filters: filters || project.filters
    });

    if (isBlobUrl(project.editedUrl) && project.editedUrl !== project.originalUrl && project.editedUrl !== editedUrl) {
      try {
        await del(project.editedUrl);
      } catch (error) {
        console.error('Could not remove replaced photo edit:', error);
      }
    }
    res.json(updated);
  } catch (error) {
    try {
      await del(editedUrl);
    } catch (cleanupError) {
      console.error('Could not remove unreferenced edited photo:', cleanupError);
    }
    console.error('Save edited photo error:', error);
    res.status(500).json({ message: 'Server error saving edited photo.' });
  }
});

router.put('/:id', authMiddleware, async (req, res) => {
  const { name, editedUrl, filters, width, height } = req.body;
  if (editedUrl !== undefined && !isBlobUrl(editedUrl)) {
    return res.status(400).json({ message: 'A valid Vercel Blob image URL is required.' });
  }

  try {
    const project = await PhotoStore.findById(req.params.id);
    if (!project) {
      return res.status(404).json({ message: 'Photo project not found.' });
    }
    if (project.userId !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized to modify this project.' });
    }

    const updateData = {};
    if (name) updateData.name = name;
    if (editedUrl) updateData.editedUrl = editedUrl;
    if (filters) updateData.filters = filters;
    if (width) updateData.width = width;
    if (height) updateData.height = height;

    res.json(await PhotoStore.update(req.params.id, updateData));
  } catch (error) {
    console.error('Update photo project error:', error);
    res.status(500).json({ message: 'Server error saving photo project.' });
  }
});

router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const project = await PhotoStore.findById(req.params.id);
    if (!project) {
      return res.status(404).json({ message: 'Photo project not found.' });
    }
    if (project.userId !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized to delete this project.' });
    }

    const imageUrls = [...new Set([project.originalUrl, project.editedUrl].filter(isBlobUrl))];
    if (imageUrls.length) {
      await del(imageUrls);
    }
    await PhotoStore.delete(req.params.id);
    res.json({ message: 'Project successfully deleted.' });
  } catch (error) {
    console.error('Delete photo project error:', error);
    res.status(500).json({ message: 'Server error deleting photo project.' });
  }
});

export default router;
