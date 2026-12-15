// Check if user has permission to access a specific page
const evalSinglePerm = (perms, perm) => {
  if (perm === 'addVenue') {
    return typeof perms?.addVenue === 'boolean' ? perms.addVenue : perms?.venues === true;
  }
  if (perm === 'addVendorService') {
    return typeof perms?.addVendorService === 'boolean' ? perms.addVendorService : perms?.vendorServices === true;
  }
  if (perm === 'offlineBookings') {
    return typeof perms?.offlineBookings === 'boolean' ? perms.offlineBookings : perms?.bookings === true;
  }
  if (perm === 'serviceSubscriptions') {
    return typeof perms?.serviceSubscriptions === 'boolean' ? perms.serviceSubscriptions : perms?.subscriptions === true;
  }
  if (perm === 'emailMarketing') {
    return typeof perms?.emailMarketing === 'boolean' ? perms.emailMarketing : perms?.notifications === true;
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
