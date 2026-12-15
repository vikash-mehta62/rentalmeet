const jwt = require('jsonwebtoken');
const User = require('../models/User');

exports.protect = async (req, res, next) => {
  try {
    let token;
    
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }
    
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Not authorized to access this route'
      });
    }
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(decoded.id);
    
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'User not found'
      });
    }
    
    // Add user.id for consistency
    req.user.id = req.user._id.toString();

    if (req.user.role === 'owner_staff') {
      if (req.user.isDeleted || req.user.isActive === false || !req.user.staffOwner) {
        return res.status(403).json({
          success: false,
          message: 'Your staff account is deactivated. Please contact your Venue Owner.'
        });
      }
      req.isOwnerStaff = true;
      req.isVendorStaff = false;
      req.staffUser = req.user;
      req.ownerPermissions = req.user.permissions || {};
      req.ownerId = req.user.staffOwner;
    } else if (req.user.role === 'vendor_staff') {
      if (req.user.isDeleted || req.user.isActive === false || !req.user.staffOwner) {
        return res.status(403).json({
          success: false,
          message: 'Your staff account is deactivated. Please contact your Service Vendor.'
        });
      }
      req.isOwnerStaff = false;
      req.isVendorStaff = true;
      req.staffUser = req.user;
      req.vendorPermissions = req.user.permissions || {};
      req.vendorId = req.user.staffOwner;
    } else {
      req.isOwnerStaff = false;
      req.isVendorStaff = false;
      req.ownerId = req.user._id;
      req.vendorId = req.user._id;
    }
    
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route',
      error: error.message
    });
  }
};

exports.optionalAuth = async (req, res, next) => {
  try {
    let token;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }
    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.user = await User.findById(decoded.id);
      if (req.user) {
        req.user.id = req.user._id.toString();
      }
    }
    next();
  } catch (error) {
    next();
  }
};

exports.authorize = (...roles) => {
  return (req, res, next) => {
    // If admin is in allowed roles, also allow subadmin
    // If owner is in allowed roles, also allow owner_staff
    const allowedRoles = [...roles];
    if (roles.includes('admin') && !roles.includes('subadmin')) {
      allowedRoles.push('subadmin');
    }
    if (roles.includes('owner') && !roles.includes('owner_staff')) {
      allowedRoles.push('owner_staff');
    }
    if (roles.includes('vendor') && !roles.includes('vendor_staff')) {
      allowedRoles.push('vendor_staff');
    }
    
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `User role ${req.user.role} is not authorized to access this route`
      });
    }
    next();
  };
};

// Check if owner_staff has specific owner-portal page permission
exports.checkOwnerPermission = (permission) => {
  return (req, res, next) => {
    if (!req.isOwnerStaff) {
      return next();
    }
    const perms = req.ownerPermissions || req.staffUser?.permissions || req.user.permissions || {};
    const required = Array.isArray(permission) ? permission : [permission];
    const hasPerm = required.some((perm) => perms[perm] === true);
    if (!hasPerm) {
      return res.status(403).json({
        success: false,
        message: `You don't have permission to access this resource`
      });
    }
    return next();
  };
};

// Resolve in-memory req.user to parent owner for owner-scoped queries while preserving req.staffUser
exports.resolveOwnerScope = (req, res, next) => {
  if (req.isOwnerStaff && req.ownerId) {
    req.user._id = req.ownerId;
    req.user.id = String(req.ownerId);
    req.user.role = 'owner';
  }
  next();
};

exports.checkVendorPermission = (permission) => {
  return (req, res, next) => {
    if (!req.isVendorStaff) return next();
    const perms = req.vendorPermissions || req.staffUser?.permissions || req.user.permissions || {};
    const required = Array.isArray(permission) ? permission : [permission];
    const hasPerm = required.some((perm) => perms[perm] === true);
    if (!hasPerm) {
      return res.status(403).json({
        success: false,
        message: "You don't have permission to access this resource"
      });
    }
    return next();
  };
};

exports.resolveVendorScope = (req, res, next) => {
  if (req.isVendorStaff && req.vendorId) {
    req.user._id = req.vendorId;
    req.user.id = String(req.vendorId);
    req.user.role = 'vendor';
  }
  next();
};

// Check if subadmin has specific permission
exports.checkPermission = (permission) => {
  return (req, res, next) => {
    // Main admin has all permissions
    if (req.user.role === 'admin') {
      return next();
    }
    
    // Check if subadmin has the required permission
    if (req.user.role === 'subadmin') {
      const perms = req.user.permissions || {};
      const required = Array.isArray(permission) ? permission : [permission];
      const hasPerm = required.some((perm) => {
        if (perm === 'addVenue') {
          return typeof perms.addVenue === 'boolean' ? perms.addVenue : perms.venues === true;
        }
        if (perm === 'addVendorService') {
          return typeof perms.addVendorService === 'boolean' ? perms.addVendorService : perms.vendorServices === true;
        }
        if (perm === 'offlineBookings') {
          return typeof perms.offlineBookings === 'boolean' ? perms.offlineBookings : perms.bookings === true;
        }
        if (perm === 'serviceSubscriptions') {
          return typeof perms.serviceSubscriptions === 'boolean' ? perms.serviceSubscriptions : perms.subscriptions === true;
        }
        if (perm === 'emailMarketing') {
          return typeof perms.emailMarketing === 'boolean' ? perms.emailMarketing : perms.notifications === true;
        }
        return perms[perm] === true;
      });

      if (!hasPerm) {
        return res.status(403).json({
          success: false,
          message: `You don't have permission to access this resource`
        });
      }
      return next();
    }
    
    // Other roles are not allowed
    return res.status(403).json({
      success: false,
      message: 'Not authorized to access this route'
    });
  };
};
