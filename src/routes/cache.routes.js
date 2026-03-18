const { Router } = require('express');
const { getStatus, flushAll, invalidateOne } = require('../controllers/cache.controller');

const router = Router();

router.get('/cache', getStatus);
router.delete('/cache', flushAll);
router.delete('/cache/entry', invalidateOne);

module.exports = router;
