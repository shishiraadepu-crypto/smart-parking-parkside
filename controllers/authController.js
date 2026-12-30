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

    // Public registration always assigns 'user' role and requires admin approval
    const user = await User.create({
      name,
      email,
      passwordHash,
      role: 'user',
      accountStatus: 'pending',
    });

    logActivity('USER_REGISTRATION_PENDING', {
      userId: String(user._id),
      email: user.email,
      role: user.role,
      accountStatus: user.accountStatus,
    });

    return sendResponse(
      res,
      201,
      'Registration submitted. Your account is pending admin approval before you can sign in.',
      {
        user: user.toSafeObject(),
      }
    );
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

    const accountStatus = user.accountStatus || 'approved';
    if (accountStatus === 'pending') {
      throw new ApiError(
        403,
        'Your account is pending admin approval. Please wait for an administrator to grant access.'
      );
    }
    if (accountStatus === 'rejected') {
      throw new ApiError(
        403,
        'Your registration request was declined by an administrator. Please contact support.'
      );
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
const listUsers = async (req, res, next) => {
  try {
    const filter = {};
    const { accountStatus } = req.query;

    if (accountStatus && ['pending', 'approved', 'rejected'].includes(accountStatus)) {
      if (accountStatus === 'approved') {
        // Include legacy user records without an explicit accountStatus field
        filter.$or = [{ accountStatus: 'approved' }, { accountStatus: { $exists: false } }];
      } else {
        filter.accountStatus = accountStatus;
      }
    }

    const users = await User.find(filter)
      .select('-passwordHash')
      .populate('approvedBy', 'name email')
      .sort({ createdAt: -1 });

    // Surface pending access requests first for quicker admin review
    const order = { pending: 0, approved: 1, rejected: 2 };
    const normalized = users
      .map((u) => {
        const obj = u.toObject();
        obj.accountStatus = obj.accountStatus || 'approved';
        return obj;
      })
      .sort((a, b) => {
        const diff = (order[a.accountStatus] ?? 1) - (order[b.accountStatus] ?? 1);
        if (diff !== 0) return diff;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });

    return sendResponse(res, 200, 'Users fetched successfully.', normalized);
  } catch (error) {
    next(error);
  }
};

// PATCH /api/auth/users/:id/status (admin only)
const updateUserAccountStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { accountStatus } = req.body;

    if (String(id) === String(req.user._id) && accountStatus !== 'approved') {
      throw new ApiError(400, 'You cannot revoke or disable your own admin account.');
    }

    const user = await User.findById(id).select('-passwordHash');
    if (!user) {
      throw new ApiError(404, 'User not found.');
    }

    const previousStatus = user.accountStatus || 'approved';
    user.accountStatus = accountStatus;

    if (accountStatus === 'approved') {
      user.approvedBy = req.user._id;
      user.approvedAt = new Date();
    } else if (accountStatus === 'pending') {
      user.approvedBy = null;
      user.approvedAt = null;
    } else {
      user.approvedBy = req.user._id;
      user.approvedAt = new Date();
    }

    await user.save();

    logActivity('USER_ACCESS_UPDATED', {
      targetUserId: String(user._id),
      email: user.email,
      previousStatus,
      newStatus: accountStatus,
      updatedBy: String(req.user._id),
    });

    const messages = {
      approved: `Access granted for ${user.name}.`,
      rejected: `Access declined for ${user.name}.`,
      pending: `${user.name} moved back to pending review.`,
    };

    return sendResponse(res, 200, messages[accountStatus], user.toSafeObject());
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
  updateUserAccountStatus,
};
