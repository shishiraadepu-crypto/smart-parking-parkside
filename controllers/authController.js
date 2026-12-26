const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const ApiError = require('../utils/apiError');
const { sendResponse } = require('../utils/response');
const { logActivity } = require('../utils/fileLogger');

const generateToken = (user) => {
  return jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
  );
};

// POST /api/auth/register
const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new ApiError(409, 'An account with this email already exists.');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Public registration always assigns 'user' role to prevent privilege escalation
    const user = await User.create({
      name,
      email,
      passwordHash,
      role: 'user',
    });

    const token = generateToken(user);

    logActivity('USER_REGISTERED', {
      userId: String(user._id),
      email: user.email,
      role: user.role,
    });

    return sendResponse(res, 201, 'User registered successfully.', {
      user: user.toSafeObject(),
      token,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/login
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      throw new ApiError(401, 'Invalid email or password.');
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      throw new ApiError(401, 'Invalid email or password.');
    }

    const token = generateToken(user);

    logActivity('USER_LOGIN', {
      userId: String(user._id),
      email: user.email,
      role: user.role,
    });

    return sendResponse(res, 200, 'Login successful.', {
      user: user.toSafeObject(),
      token,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/auth/me
const getMe = async (req, res, next) => {
  try {
    return sendResponse(res, 200, 'Current user profile fetched.', req.user.toSafeObject());
  } catch (error) {
    next(error);
  }
};

// GET /api/auth/users (admin only)
const listUsers = async (_req, res, next) => {
  try {
    const users = await User.find().select('-passwordHash').sort({ createdAt: -1 });
    return sendResponse(res, 200, 'Users fetched successfully.', users);
  } catch (error) {
    next(error);
  }
};

// PATCH /api/auth/users/:id/role (admin only)
const updateUserRole = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    const user = await User.findById(id).select('-passwordHash');
    if (!user) {
      throw new ApiError(404, 'User not found.');
    }

    const previousRole = user.role;
    user.role = role;
    await user.save();

    logActivity('USER_ROLE_UPDATED', {
      targetUserId: String(user._id),
      previousRole,
      newRole: role,
      updatedBy: String(req.user._id),
    });

    return sendResponse(res, 200, 'User role updated successfully.', user.toSafeObject());
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  getMe,
  listUsers,
  updateUserRole,
};
