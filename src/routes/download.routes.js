const { Router } = require('express');
const { handleDownload } = require('../controllers/download.controller');

const router = Router();

router.get('/download', handleDownload);

module.exports = router;
