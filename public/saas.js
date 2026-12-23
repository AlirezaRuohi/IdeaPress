import { setupLanguage, t, language } from './language.js';
import { setupTheme } from './theme.js';
import { startChoices, syncChoices } from './selects.js';

const $ = selector => document.querySelector(selector);
const main = $('#saas-main');
const header = $('#header-actions');
const params = new URL(location.href).searchParams;
const adminMode = !['/', '/signin', '/account'].includes(location.pathname);
const adminPath = adminMode ? location.pathname.replace(/\/+$/, '') : '';
const adminApi = path => adminPath + '/api' + path;
const statuses = {
  active: 'adminStatsActive', suspended: 'adminStatsSuspended',
  pending: 'domainPendingShort', approved: 'domainApprovedShort', rejected: 'domainRejectedShort'
};
const eventLabels = {
  active: 'adminActivate', suspended: 'adminSuspend',
  domain_approved: 'domainApprovedToast', domain_rejected: 'domainRejectedToast',
  domain_added: 'domainAdded', password_changed: 'passwordChanged'
};
const errors = {
  400: 'invalidInput', 401: 'invalidCredentials', 403: 'accessDenied', 404: 'notFound',
  409: 'conflict', 415: 'jsonRequired', 429: 'tooManyRequests', 500: 'serviceUnavailable',
  503: 'serviceUnavailable'
};
const number = new Intl.NumberFormat(language);
const dates = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
const date = value => value ? dates.format(value) : '—';

function element(name, text, className) {
  const node = document.createElement(name);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function render(id) {
  main.replaceChildren(document.getElementById(id).content.cloneNode(true));
  main.setAttribute('aria-busy', 'false');
  setupLanguage();
  syncChoices(main);
}

async function api(path, data, method = data === undefined ? 'GET' : 'POST') {
  const result = await fetch(path, {
    method,
    ...(data === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
  });
  const value = await result.json().catch(() => ({}));
  if (!result.ok) throw new Error(t(errors[result.status] || 'requestFailed'));
  return value;
}

function notice(message) {
  const panel = $('#saas-notice');
  panel.textContent = message;
  panel.hidden = false;
  clearTimeout(notice.timer);
  notice.timer = setTimeout(() => { panel.hidden = true; }, 5500);
}

function button(text, action, style = 'secondary') {
  const control = element('button', text, style);
  control.type = 'button';
  control.addEventListener('click', async () => {
    control.disabled = true;
    try { await action(); }
    catch (failure) { notice(failure.message); }
    finally { control.disabled = false; }
  });
  return control;
}

function link(text, href, className = 'secondary') {
  const anchor = element('a', text, className);
  anchor.href = href;
  return anchor;
}

function onForm(selector, action) {
  const form = $(selector);
  if (!form) return;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const alert = form.querySelector('.saas-error');
    const submit = event.submitter || form.querySelector('button');
    alert.textContent = '';
    submit.disabled = true;
    try { await action(Object.fromEntries(new FormData(form)), form); }
    catch (failure) { alert.textContent = failure.message; }
    finally { submit.disabled = false; }
  });
}

function badge(value) {
  const label = element('span', t(statuses[value] || value), 'saas-status');
  label.dataset.status = value;
  return label;
}

function table(target, columns, rows, empty) {
  if (!rows.length) {
    target.replaceChildren(element('p', empty, 'muted'));
    return;
  }
  const wrapper = element('div', undefined, 'saas-table');
  const table = element('table');
  const row = table.createTHead().insertRow();
  for (const title of columns) {
    const heading = element('th', title);
    heading.scope = 'col';
    row.append(heading);
  }
  const body = table.createTBody();
  for (const cells of rows) {
    const row = body.insertRow();
    cells.forEach((content, index) => {
      const cell = row.insertCell();
      cell.dataset.label = columns[index];
      if (content instanceof Node) cell.append(content);
      else cell.textContent = content;
    });
  }
  wrapper.append(table);
  target.replaceChildren(wrapper);
}

// A connect_site value carried across sign-in is only a form prefill for the account
// page: an HTTPS URL with a normal hostname and no credentials. Whether that host may
// really be connected is still decided by the worker against approved domains.
function connectSiteTarget() {
  const site = params.get('connect_site');
  if (!site) return null;
  try {
    const url = new URL(site);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(host)) return null;
    return '/account?' + new URLSearchParams({ connect_site: url.href });
  } catch { return null; }
}

// Signing in lands on the account page. Only a same-origin path that belongs to
// this very workspace is accepted from ?next; a safe ?connect_site then prefills
// the account page, and anything else falls back to plain /account.
function signInTarget(workspace) {
  try {
    const next = new URL(params.get('next') || '', location.origin);
    if (next.origin === location.origin && (next.pathname === workspace || next.pathname === workspace.replace(/\/$/, ''))) return next.href;
  } catch { /* Ignore invalid return paths. */ }
  return connectSiteTarget() || '/account';
}

// Signing up always lands on /account: a ?next or ?connect_site in the URL never
// moves a brand-new account straight into a workspace.
function signUpTarget() {
  return '/account';
}

function openOwnerAuth() {
  render('signup');
  let register;
  const setMode = value => {
    register = value;
    $('#auth-heading').textContent = t(value ? 'authHeadingRegister' : 'authHeadingLogin');
    $('#auth-submit').textContent = t(value ? 'authSubmitRegister' : 'authSubmitLogin');
    $('#auth-name').hidden = !value;
    $('#auth-name input').disabled = !value;
    $('#password-help').hidden = !value;
    const password = $('#owner-auth [name=password]');
    password.autocomplete = value ? 'new-password' : 'current-password';
    // The hint and the twelve-character rule only apply while creating an account:
    // an existing owner signing in may have a shorter password and gets no rule.
    password.minLength = value ? 12 : 0;
    if (value) password.setAttribute('aria-describedby', 'password-help');
    else password.removeAttribute('aria-describedby');
    $('#show-register').setAttribute('aria-pressed', String(value));
    $('#show-login').setAttribute('aria-pressed', String(!value));
    $('#owner-auth .saas-error').textContent = '';
  };
  $('#show-register').onclick = () => setMode(true);
  $('#show-login').onclick = () => setMode(false);
  setMode(location.pathname !== '/signin');
  onForm('#owner-auth', async fields => {
    const { workspace } = await api(register ? '/account/register' : '/account/login', fields);
    // The account page is the entry point to the workspace for both paths; a
    // sign-in keeps a safe same-workspace ?next, a sign-up always lands on /account.
    location.assign(register ? signUpTarget() : signInTarget(workspace));
  });
}

function renderAccount(data) {
  render('account-view');
  header.replaceChildren(button(t('logout'), async () => {
    await api('/account/logout', {});
    location.assign('/signin');
  }));
  $('#account-email').textContent = data.user.email;
  const workspaceButton = $('#workspace-link');
  const workspaceNote = $('#workspace-access-note');
  // The workspace of the signed-in owner is always reachable; a WordPress domain only
  // decides which hostnames may be connected from inside it. A connect_site link is
  // honoured only for an approved host and otherwise becomes a prefilled form value.
  let workspaceTarget = data.workspace;
  let accountDomains = data.domains;
  const refreshWorkspaceAccess = domains => {
    accountDomains = domains;
    const approvedDomain = domains.find(item => item.status === 'approved');
    const pendingDomain = domains.some(item => item.status === 'pending');
    const rejectedDomain = domains.some(item => item.status === 'rejected');
    workspaceButton.disabled = false;
    workspaceTarget = data.workspace;
    if (approvedDomain) {
      workspaceNote.textContent = t('domainApprovedNote').replace('{host}', approvedDomain.host);
    } else if (rejectedDomain) {
      workspaceNote.textContent = t('domainRejectedNote');
    } else if (pendingDomain) {
      workspaceNote.textContent = t('domainPendingNote');
    } else {
      workspaceNote.textContent = t('domainNoneNote');
    }
  };

  const domainRows = rows => table($('#account-domains'), [t('domainName'), t('statusFilter'), t('adminTableJoined')],
    rows.map(item => [element('bdi', item.host), badge(item.status), date(item.created)]), t('adminNoDomains'));
  domainRows(data.domains);
  refreshWorkspaceAccess(data.domains);
  const site = params.get('connect_site');
  if (site) {
    try {
      const url = new URL(site);
      const domain = data.domains.find(item => item.host === url.hostname && item.status === 'approved');
      if (domain) workspaceTarget = data.workspace + '?' + new URLSearchParams({ connect_site: url.href }) + '#sites';
      else $('#request-domain [name=host]').value = url.hostname;
    } catch { /* The owner can input the domain manually. */ }
  }
  // An approval made by the admin in another tab must update the domain list and its
  // note without a manual reload.
  const syncDomains = async () => {
    if (document.visibilityState === 'hidden' || !document.body.contains(workspaceButton)) return;
    try {
      const latest = await api('/account/me');
      if (!latest.user) return;
      if (JSON.stringify(latest.domains) !== JSON.stringify(accountDomains)) {
        domainRows(latest.domains);
        refreshWorkspaceAccess(latest.domains);
      }
    } catch { /* The next focus or reload retries. */ }
  };
  document.addEventListener('visibilitychange', syncDomains);
  window.addEventListener('focus', syncDomains);
  workspaceButton.addEventListener('click', () => {
    if (!workspaceButton.disabled && workspaceTarget) location.assign(workspaceTarget);
  });

  onForm('#request-domain', async (fields, form) => {
    await api('/account/domains', fields);
    form.reset();
    const account = await api('/account/me');
    domainRows(account.domains);
    refreshWorkspaceAccess(account.domains);
    notice(t('domainRequested'));
  });

  onForm('#change-password', async (fields, form) => {
    await api('/account/password', { current: fields.current, password: fields.password });
    form.reset();
    notice(t('passwordChanged'));
  });

  $('#sign-out-all').onclick = async () => {
    if (!await confirmAction(t('confirmSignOutAll'), t('signOutAll'))) return;
    try {
      await api('/account/sessions', {}, 'DELETE');
      notice(t('signedOutEverywhere'));
      location.assign('/signin');
    } catch (failure) { notice(failure.message); }
  };

  $('#delete-account').onclick = () => {
    const dialog = $('#delete-dialog');
    const form = $('#delete-account-form');
    form.reset();
    form.querySelector('.saas-error').textContent = '';
    dialog.showModal();
  };
  $('#delete-dialog [data-close]').onclick = () => $('#delete-dialog').close();
  onForm('#delete-account-form', async ({ password }) => {
    await api('/account', { password }, 'DELETE');
    $('#delete-dialog').close();
    notice(t('accountDeleted'));
    location.assign('/signin');
  });
}

function openAdminAuth() {
  render('admin-signin');
  onForm('#admin-auth', async fields => {
    await api(adminApi('/login'), fields);
    await renderAdmin();
  });
}

async function renderAdmin() {
  render('admin-view');
  header.replaceChildren(link(t('adminSiteLink'), '/'), button(t('adminSignOut'), async () => {
    await api(adminApi('/logout'), {});
    location.reload();
  }));
  const usersFilter = $('#admin-filter');
  const profile = $('#user-profile');
  let page = 1;
  let domainPage = 1;
  let activeProfile;
  let listGeneration = 0;
  let domainGeneration = 0;

  const updateUsers = async () => {
    const generation = ++listGeneration;
    const filters = new URLSearchParams(new FormData(usersFilter));
    filters.set('page', page);
    const { items, total, page_size: size, stats } = await api(adminApi('/users?') + filters);
    if (generation !== listGeneration) return;
    const max = Math.max(1, Math.ceil(total / size));
    if (page > max) { page = max; return updateUsers(); }
    $('#admin-stats').replaceChildren(...[
      ['adminStatsTotal', stats.total], ['adminStatsActive', stats.active],
      ['adminStatsSuspended', stats.suspended], ['adminStatsPending', stats.pending]
    ].map(([label, count]) => {
      const card = element('div', undefined, 'saas-stat');
      card.append(element('span', t(label)), element('strong', number.format(count)));
      return card;
    }));
    table($('#admin-users'), [t('adminTableIdentity'), t('statusFilter'), t('adminTableDomains'), t('adminTableJoined'), ''],
      items.map(item => {
        const identity = element('div');
        identity.append(element('strong', item.name), element('br'), element('bdi', item.email, 'muted'));
        return [identity, badge(item.status), number.format(item.domains), date(item.created),
          button(t('details'), () => showProfile(item.id))];
      }), t('adminEmptyUsers'));
    $('#users-page').textContent = number.format(page) + ' / ' + number.format(max);
    $('#users-prev').disabled = page <= 1;
    $('#users-next').disabled = page >= max;
  };

  const decision = async (id, host, status, add = false) => {
    const message = t(status === 'approved' ? 'confirmDomainApprove' : 'confirmDomainReject').replace('{host}', host);
    if (!await confirmAction(message, t(status === 'approved' ? 'approve' : 'reject'))) return false;
    await api(adminApi('/users/') + id + '/domains', { host, status, add }, 'PUT');
    return true;
  };

  const updateDomains = async () => {
    const generation = ++domainGeneration;
    const { items } = await api(adminApi('/domains?page=') + domainPage);
    if (generation !== domainGeneration) return;
    if (!items.length && domainPage > 1) { domainPage--; return updateDomains(); }
    table($('#pending-domains'), [t('adminAddDomain'), t('adminTableReview')], items.map(item => {
      const identity = element('div');
      identity.append(element('bdi', item.host), element('br'), element('bdi', item.email, 'muted'));
      const actions = element('div', undefined, 'saas-actions');
      actions.append(...['approved', 'rejected'].map(status => button(status === 'approved' ? t('approve') : t('reject'), async () => {
        if (await decision(item.account_id, item.host, status)) {
          await refresh();
          if (profile.open && activeProfile === item.account_id) await showProfile(activeProfile);
        }
      })));
      return [identity, actions];
    }), t('adminEmptyPending'));
    $('#domains-prev').disabled = domainPage === 1;
    $('#domains-next').disabled = items.length < 25;
  };

  const refresh = () => Promise.all([updateUsers(), updateDomains()]);

  async function showProfile(id) {
    const { user, domains, events } = await api(adminApi('/users/') + id);
    activeProfile = id;
    $('#profile-name').textContent = user.name;
    $('#profile-email').textContent = user.email;
    const profileDetails = element('div', undefined, 'saas-title');
    const summary = element('div');
    summary.append(badge(user.status), element('p', t('adminLastLogin') + ': ' + date(user.last_login), 'muted'));
    profileDetails.append(summary, button(user.status === 'active' ? t('adminSuspend') : t('adminActivate'), async () => {
      const status = user.status === 'active' ? 'suspended' : 'active';
      if (!await confirmAction(t(status === 'suspended' ? 'confirmSuspend' : 'confirmActivate').replace('{email}', user.email), t(status === 'suspended' ? 'adminSuspend' : 'adminActivate'))) return;
      await api(adminApi('/users/') + id + '/status', { status }, 'PUT');
      await refresh();
      if (profile.open) await showProfile(id);
    }, user.status === 'active' ? 'danger' : 'primary'));
    $('#profile-details').replaceChildren(profileDetails);
    table($('#profile-domains'), [t('domainName'), t('statusFilter'), ''], domains.map(item => [
      element('bdi', item.host), badge(item.status),
      button(item.status === 'approved' ? t('adminRevokeDomain') : t('adminAllowDomain'), async () => {
        if (await decision(id, item.host, item.status === 'approved' ? 'rejected' : 'approved')) {
          await refresh();
          if (profile.open) await showProfile(id);
        }
      }, item.status === 'approved' ? 'danger' : 'secondary')
    ]), t('adminNoDomains'));
    $('#profile-events').replaceChildren(...(events.length ? events.map(event => element('div',
      t(eventLabels[event.action] || event.action) + (event.detail ? ' · ' + event.detail : '') + ' · ' + date(event.created)
    )) : [element('p', t('adminNoEvents'), 'muted')]));
    if (!profile.open) profile.showModal();
  }

  onForm('#admin-filter', async () => { page = 1; await updateUsers(); });
  onForm('#admin-domain', async ({ host }, form) => {
    const id = activeProfile;
    if (await decision(id, host, 'approved', true)) {
      form.reset();
      await refresh();
      if (profile.open) await showProfile(id);
    }
  });
  $('#close-profile').onclick = () => profile.close();
  $('#users-prev').onclick = () => { page--; updateUsers().catch(failure => notice(failure.message)); };
  $('#users-next').onclick = () => { page++; updateUsers().catch(failure => notice(failure.message)); };
  $('#domains-prev').onclick = () => { domainPage--; updateDomains().catch(failure => notice(failure.message)); };
  $('#domains-next').onclick = () => { domainPage++; updateDomains().catch(failure => notice(failure.message)); };
  await refresh();
}

setupLanguage();
setupTheme(t);
startChoices();
try {
  if (adminMode) {
    document.title = t('adminTitle') + ' | IdeaPress';
    if ((await api(adminApi('/session'))).admin) await renderAdmin();
    else openAdminAuth();
  } else {
    const account = await api('/account/me');
    if (account.user) {
      if (params.has('next')) location.assign(signInTarget(account.workspace));
      else renderAccount(account);
    } else openOwnerAuth();
  }
} catch (failure) {
  main.setAttribute('aria-busy', 'false');
  main.replaceChildren(element('p', failure.message, 'saas-error'));
}

function confirmAction(message, accept = t('confirmAccept')) {
  return new Promise(resolve => {
    const dialog = $('#confirm-dialog');
    const form = $('#confirm-form');
    $('#confirm-dialog-title').textContent = t('confirmTitle');
    $('#confirm-dialog-message').textContent = message;
    $('#confirm-accept').textContent = accept;
    $('#confirm-cancel').textContent = t('confirmCancel');
    const settle = accepted => { dialog.close(); resolve(accepted); };
    form.onsubmit = event => { event.preventDefault(); settle(true); };
    $('#confirm-cancel').onclick = () => settle(false);
    dialog.oncancel = () => settle(false);
    dialog.showModal();
    $('#confirm-accept').focus();
  });
}
