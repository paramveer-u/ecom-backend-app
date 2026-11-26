const ApiError = require('../utils/ApiError');

/**
 * Restricts route access to users with ADMIN role.
 */
const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return next(new ApiError(401, 'Authentication required.'));
  }
  if (req.user.role !== 'ADMIN') {
    return next(new ApiError(403, 'Forbidden: Admin access required.'));
  }
  return next();
};

module.exports = {
  requireAdmin,
};
