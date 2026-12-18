// Presentation only. Never use these labels as account role values, API payloads,
// permission keys, or ticket source filters.
export const displayStaffRole=role=>role==='Staff'?'IT Admin':role;
export const accountRoleLabel=role=>role==='Admin'?'Administrator':displayStaffRole(role);

// Recycle bin user summaries contain the actual role as their final token.
export const userSummaryLabel=summary=>typeof summary==='string'?summary.replace(/(^| · )Staff$/,'$1IT Admin'):summary;

// The legacy search API labels all non-Admin user results "Staff", including
// Managers. Omit that ambiguous suffix rather than display an incorrect role.
export const userSearchSubtitle=subtitle=>typeof subtitle==='string'?subtitle.replace(/ · Staff$/,''):subtitle;

// Only rewrite the known user creation audit message; never replace arbitrary
// user comments, item names, or ticket descriptions.
export function notificationMessageLabel(notification){
  return notification?.entity==='User'&&notification.action==='created'&&typeof notification.message==='string'
    ?notification.message.replace(' created Staff login for ',' created IT Admin login for ')
    :notification?.message;
}
