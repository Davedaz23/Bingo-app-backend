const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/gameController');
const { protect } = require('../middleware/auth');

router.use(protect);
router.get('/cards', ctrl.getCards);
router.get('/cards/:cardNumber', ctrl.getCard);
router.post('/cards/select', ctrl.selectCard);
router.post('/cards/release', ctrl.releaseCard);
router.get('/current', ctrl.getCurrentGame);

module.exports = router;
