const { Router } = require('express');
const { handleUpdate } = require('../controllers/update.controller');

const router = Router();

router.get('/update', handleUpdate);

module.exports = router;
