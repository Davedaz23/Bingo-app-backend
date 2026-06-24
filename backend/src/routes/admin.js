const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/adminController');
const { protect, adminOnly } = require('../middleware/auth');

router.use(protect, adminOnly);
router.get('/config', ctrl.getConfig);
router.patch('/config', ctrl.updateConfig);
router.get('/players', ctrl.getPlayers);
router.patch('/players/ban', ctrl.banPlayer);
router.patch('/players/balance', ctrl.adjustBalance);
router.get('/stats', ctrl.getStats);
router.post('/game/start', ctrl.startGame);
router.post('/game/reset', ctrl.resetGame);
router.post('/game/call', ctrl.callNumber);

module.exports = router;
