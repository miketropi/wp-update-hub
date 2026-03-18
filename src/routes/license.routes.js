const { Router } = require('express');
const { handleGenerateToken } = require('../controllers/license.controller');

const router = Router();

router.post('/generate-download-token', handleGenerateToken);

module.exports = router;
