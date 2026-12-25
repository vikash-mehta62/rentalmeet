const PERMISSION_FALLBACKS = {
  addVenue: 'venues',
  addVendorService: 'vendorServices',
  offlineBookings: 'bookings',
  serviceSubscriptions: 'subscriptions',
  emailMarketing: 'notifications',
  finance: 'expenses'
};

// Check if user has permission to access a specific page
const evalSinglePerm = (perms, perm) => {
  const fallback = PERMISSION_FALLBACKS[perm];
  if (fallback && typeof perms?.[perm] !== 'boolean') {
    return perms?.[fallback] === true;
  }
  return perms?.[perm] === true;
};

export const hasPermission = (user, permission) => {
  // Main admin has all permissions
  if (user?.role === 'admin') {
    return true;
  }
  
  // Check subadmin permissions
  if (user?.role === 'subadmin') {
    const perms = user?.permissions || {};
    const list = Array.isArray(permission) ? permission : [permission];
    return list.some((p) => evalSinglePerm(perms, p));
  }
  
  return false;
};

// Get accessible navigation items based on user permissions
export const getAccessibleNavigation = (user, allNavigation) => {
  if (user?.role === 'admin') {
    return allNavigation;
  }
  
  if (user?.role === 'subadmin') {
    const perms = user?.permissions || {};
    return allNavigation.filter(item => evalSinglePerm(perms, item.permission));
  }
  
  return [];
};
