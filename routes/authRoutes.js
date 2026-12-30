const express = require('express');
const {
  register,
  login,
  getMe,
  listUsers,
  updateUserRole,
  updateUserAccountStatus,
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const {
  validateRegister,
  validateLogin,
  validateRoleUpdate,
  validateAccountStatusUpdate,
  validateObjectIdParam,
} = require('../middleware/validateMiddleware');

const router = express.Router();

router.post('/register', validateRegister, register);
router.post('/login', validateLogin, login);
router.get('/me', protect, getMe);
router.get('/users', protect, authorizeRoles('admin'), listUsers);
router.patch(
  '/users/:id/role',
  protect,
  authorizeRoles('admin'),
  validateObjectIdParam('id'),
  validateRoleUpdate,
  updateUserRole
);
router.patch(
  '/users/:id/status',
  protect,
  authorizeRoles('admin'),
  validateObjectIdParam('id'),
  validateAccountStatusUpdate,
  updateUserAccountStatus
);

module.exports = router;
