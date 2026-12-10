const match = /^\/w\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?=\/|$)/.exec(location.pathname);
export const workspacePath = match?.[0] || '';
export const workspaceUrl = suffix => workspacePath + suffix;
export const apiPath = suffix => workspaceUrl('/api' + suffix);
export const siteStorageKey = 'ideapress_site' + workspacePath;
