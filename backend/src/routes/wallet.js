const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/walletController');
const { protect } = require('../middleware/auth');

router.use(protect);
router.get('/balance', ctrl.getBalance);
router.get('/transactions', ctrl.getTransactions);
router.post('/deposit', ctrl.deposit);
router.post('/withdraw', ctrl.withdraw);
router.post('/transfer', ctrl.transfer);

module.exports = router;
