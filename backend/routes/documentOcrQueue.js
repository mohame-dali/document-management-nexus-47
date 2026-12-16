const express = require('express');
const { protect } = require('../middleware/auth');
const { getOcrQueueStatus } = require('../jobs/ocrQueue');

const router = express.Router();

/**
 * GET /api/documents/ocr-queue/status
 * Lightweight background-OCR progress for the UI (counts + active jobs).
 * @access Private (any authenticated user)
 */
router.get('/ocr-queue/status', protect, async (req, res) => {
  try {
    const status = await getOcrQueueStatus();
    return res.status(200).json({ success: true, ...status });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'Impossible de lire le statut de la file OCR.',
    });
  }
});

module.exports = router;
