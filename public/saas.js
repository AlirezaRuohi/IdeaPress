const $ = selector => document.querySelector(selector);
const main = $('#saas-main');
const header = $('#header-actions');
const params = new URL(location.href).searchParams;
const adminMode = location.pathname.startsWith('/admin');
const statuses = {
  active: 'فعال', suspended: 'تعلیق‌شده',
  pending: 'منتظر بررسی', approved: 'تأییدشده', rejected: 'ردشده'
};
const eventLabels = {
  active: 'فعال‌سازی حساب', suspended: 'تعلیق حساب',
  domain_approved: 'تأیید دامنه', domain_rejected: 'رد دامنه'
};
const number = new Intl.NumberFormat('fa-IR');
const dates = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });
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
}

async function api(path, data, method = data === undefined ? 'GET' : 'POST') {
  const result = await fetch(path, {
    method,
    ...(data === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
  });
  const value = await result.json();
  if (!result.ok) throw new Error(value.error || 'درخواست انجام نشد.');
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
  $(selector).addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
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
  const label = element('span', statuses[value] || value, 'saas-status');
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
    for (const content of cells) {
      const cell = row.insertCell();
      if (content instanceof Node) cell.append(content);
      else cell.textContent = content;
    }
  }
  wrapper.append(table);
  target.replaceChildren(wrapper);
}

function continueTo(workspace) {
  try {
    const next = new URL(params.get('next') || '', location.origin);
    if (next.origin === location.origin && next.pathname === workspace) return next.href;
  } catch { /* Ignore invalid return paths. */ }
  const site = params.get('connect_site');
  return site ? '/account?' + new URLSearchParams({ connect_site: site }) : '/account';
}

function openOwnerAuth() {
  render('signup');
  let register;
  const setMode = value => {
    register = value;
    $('#auth-heading').textContent = value ? 'ساخت حساب' : 'ورود به حساب';
    $('#auth-submit').textContent = value ? 'ساخت حساب' : 'ورود';
    $('#auth-name').hidden = !value;
    $('#auth-name input').disabled = !value;
    $('#password-help').hidden = !value;
    $('#owner-auth [name=password]').autocomplete = value ? 'new-password' : 'current-password';
    $('#show-register').setAttribute('aria-pressed', String(value));
    $('#show-login').setAttribute('aria-pressed', String(!value));
    $('#owner-auth .saas-error').textContent = '';
  };
  $('#show-register').onclick = () => setMode(true);
  $('#show-login').onclick = () => setMode(false);
  setMode(location.pathname !== '/signin');
  onForm('#owner-auth', async fields => {
    const { workspace } = await api(register ? '/account/register' : '/account/login', fields);
    location.assign(continueTo(workspace));
  });
}

function renderAccount(data) {
  render('account-view');
  header.replaceChildren(button('خروج', async () => {
    await api('/account/logout', {});
    location.assign('/signin');
  }));
  $('#account-email').textContent = data.user.email;
  const workspaceButton = $('#workspace-link');
  const workspaceNote = $('#workspace-access-note');
  let workspaceTarget = '';

  const refreshWorkspaceAccess = domains => {
    const approvedDomain = domains.find(item => item.status === 'approved');
    const pendingDomain = domains.some(item => item.status === 'pending');
    const rejectedDomain = domains.some(item => item.status === 'rejected');
    workspaceButton.disabled = !approvedDomain;
    workspaceTarget = '';

    if (approvedDomain) {
      workspaceTarget = data.workspace;
      workspaceNote.textContent = 'دامنهٔ ' + approvedDomain.host + ' تأیید شده است؛ اکنون می‌توانی وارد فضای کاری شوی.';
    } else if (pendingDomain) {
      workspaceNote.textContent = 'درخواست دامنه در انتظار بررسی مدیر است. پس از تأیید، دکمهٔ ورود فعال می‌شود.';
    } else if (rejectedDomain) {
      workspaceNote.textContent = 'دامنهٔ ثبت‌شده تأیید نشده است. دامنهٔ دیگری ثبت کن یا با مدیریت پیگیری کن.';
    } else {
      workspaceNote.textContent = 'ابتدا دامنهٔ وردپرسی خودت را ثبت کن. پس از تأیید حداقل یک دامنه توسط مدیر، دکمهٔ ورود فعال می‌شود.';
    }
  };

  const domainRows = rows => table($('#account-domains'), ['دامنه', 'وضعیت', 'تاریخ'],
    rows.map(item => [element('bdi', item.host), badge(item.status), date(item.created)]), 'هنوز دامنه‌ای ثبت نشده است.');
  domainRows(data.domains);
  const site = params.get('connect_site');
  if (site) {
    try {
      const url = new URL(site);
      const domain = data.domains.find(item => item.host === url.hostname && item.status === 'approved');
      if (domain) workspaceTarget = data.workspace + '?' + new URLSearchParams({ connect_site: url.href }) + '#sites';
      else $('#request-domain [name=host]').value = url.hostname;
    } catch { /* The owner can input the domain manually. */ }
  }
  refreshWorkspaceAccess(data.domains);
  if (site) {
    try {
      const url = new URL(site);
      if (data.domains.some(item => item.host === url.hostname && item.status === 'approved')) {
        workspaceTarget = data.workspace + '?' + new URLSearchParams({ connect_site: url.href }) + '#sites';
      }
    } catch { /* The owner can input the domain manually. */ }
  }
  workspaceButton.addEventListener('click', () => {
    if (!workspaceButton.disabled && workspaceTarget) location.assign(workspaceTarget);
  });

  onForm('#request-domain', async (fields, form) => {
    await api('/account/domains', fields);
    form.reset();
    const account = await api('/account/me');
    domainRows(account.domains);
    refreshWorkspaceAccess(account.domains);
    notice('درخواست بررسی دامنه ثبت شد.');
  });
}

function openAdminAuth() {
  render('admin-signin');
  onForm('#admin-auth', async fields => {
    await api('/admin/api/login', fields);
    await renderAdmin();
  });
}

async function renderAdmin() {
  render('admin-view');
  header.replaceChildren(link('سایت IdeaPress', '/'), button('خروج مدیریت', async () => {
    await api('/admin/api/logout', {});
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
    const { items, total, page_size: size, stats } = await api('/admin/api/users?' + filters);
    if (generation !== listGeneration) return;
    const max = Math.max(1, Math.ceil(total / size));
    if (page > max) { page = max; return updateUsers(); }
    $('#admin-stats').replaceChildren(...[
      ['همهٔ کاربران', stats.total], ['فعال', stats.active],
      ['تعلیق‌شده', stats.suspended], ['دامنه‌های منتظر', stats.pending]
    ].map(([label, count]) => {
      const card = element('div', undefined, 'saas-stat');
      card.append(element('span', label), element('strong', number.format(count)));
      return card;
    }));
    table($('#admin-users'), ['نام و ایمیل', 'وضعیت', 'دامنهٔ مجاز', 'عضویت', ''],
      items.map(item => {
        const identity = element('div');
        identity.append(element('strong', item.name), element('br'), element('bdi', item.email, 'muted'));
        return [identity, badge(item.status), number.format(item.domains), date(item.created),
          button('جزئیات', () => showProfile(item.id))];
      }), 'حسابی با این فیلتر پیدا نشد.');
    $('#users-page').textContent = 'صفحهٔ ' + number.format(page) + ' از ' + number.format(max);
    $('#users-prev').disabled = page <= 1;
    $('#users-next').disabled = page >= max;
  };

  const decision = async (id, host, status, add = false) => {
    const prompt = status === 'approved' ? 'دامنهٔ «' + host + '» برای این حساب مجاز شود؟' : 'دسترسی به دامنهٔ «' + host + '» رد شود؟';
    if (!window.confirm(prompt)) return false;
    await api('/admin/api/users/' + id + '/domains', { host, status, add }, 'PUT');
    return true;
  };

  const updateDomains = async () => {
    const generation = ++domainGeneration;
    const { items } = await api('/admin/api/domains?page=' + domainPage);
    if (generation !== domainGeneration) return;
    if (!items.length && domainPage > 1) { domainPage--; return updateDomains(); }
    table($('#pending-domains'), ['دامنه و حساب', 'بررسی'], items.map(item => {
      const identity = element('div');
      identity.append(element('bdi', item.host), element('br'), element('bdi', item.email, 'muted'));
      const actions = element('div', undefined, 'saas-actions');
      actions.append(...['approved', 'rejected'].map(status => button(status === 'approved' ? 'تأیید' : 'رد', async () => {
        if (await decision(item.account_id, item.host, status)) await refresh();
      })));
      return [identity, actions];
    }), 'درخواستی در صف نیست.');
    $('#domains-prev').disabled = domainPage === 1;
    $('#domains-next').disabled = items.length < 25;
  };

  const refresh = () => Promise.all([updateUsers(), updateDomains()]);

  async function showProfile(id) {
    const { user, domains, events } = await api('/admin/api/users/' + id);
    activeProfile = id;
    $('#profile-name').textContent = user.name;
    $('#profile-email').textContent = user.email;
    const profileDetails = element('div', undefined, 'saas-title');
    const summary = element('div');
    summary.append(badge(user.status), element('p', 'آخرین ورود  ' + date(user.last_login), 'muted'));
    profileDetails.append(summary, button(user.status === 'active' ? 'تعلیق حساب' : 'فعال‌سازی حساب', async () => {
      const status = user.status === 'active' ? 'suspended' : 'active';
      if (!window.confirm((status === 'suspended' ? 'تعلیق ' : 'فعال‌سازی ') + user.email + ' را تأیید می‌کنی؟')) return;
      await api('/admin/api/users/' + id + '/status', { status }, 'PUT');
      await refresh();
      if (profile.open) await showProfile(id);
    }, user.status === 'active' ? 'danger' : 'primary'));
    $('#profile-details').replaceChildren(profileDetails);
    table($('#profile-domains'), ['دامنه', 'وضعیت', ''], domains.map(item => [
      element('bdi', item.host), badge(item.status),
      button(item.status === 'approved' ? 'لغو دسترسی' : 'اجازهٔ اتصال', async () => {
        if (await decision(id, item.host, item.status === 'approved' ? 'rejected' : 'approved')) {
          await refresh();
          if (profile.open) await showProfile(id);
        }
      })
    ]), 'دامنه‌ای ثبت نشده است.');
    $('#profile-events').replaceChildren(...(events.length ? events.map(event => element('div',
      (eventLabels[event.action] || event.action) + (event.detail ? ' · ' + event.detail : '') + ' · ' + date(event.created)
    )) : [element('p', 'رویدادی ثبت نشده است.', 'muted')]));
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

try {
  if (adminMode) {
    document.title = 'مدیریت کاربران | IdeaPress';
    if ((await api('/admin/api/session')).admin) await renderAdmin();
    else openAdminAuth();
  } else {
    const account = await api('/account/me');
    if (account.user) {
      if (params.has('next')) location.assign(continueTo(account.workspace));
      else renderAccount(account);
    } else openOwnerAuth();
  }
} catch (failure) {
  main.setAttribute('aria-busy', 'false');
  main.replaceChildren(element('p', failure.message, 'saas-error'));
}
