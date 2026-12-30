(() => {
  const TOKEN_KEY = 'smart_parking_token';
  const state = {
    token: localStorage.getItem(TOKEN_KEY) || '',
    user: null,
    activeView: 'overviewView',
    allSlots: [],
    filteredSlots: [],
    vehicles: [],
    reservations: [],
    transactions: [],
    users: [],
  };

  const $ = (id) => document.getElementById(id);

  const escapeHtml = (value) => {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  const formatDateTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
  };

  const capitalize = (str) => (str ? str.charAt(0).toUpperCase() + str.slice(1) : '');

  let alertTimer = null;
  const showAlert = (message, type = 'success', targetId = 'alertBox') => {
    const box = $(targetId);
    if (!box) return;
    box.textContent = message;
    box.className = `alert alert-${type}`;
    if (alertTimer) clearTimeout(alertTimer);
    alertTimer = setTimeout(() => {
      box.classList.add('hidden');
    }, 5000);
  };

  const apiRequest = async (url, options = {}) => {
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (state.token) {
      headers.Authorization = `Bearer ${state.token}`;
    }

    const response = await fetch(url, { ...options, headers });
    const payload = await response.json().catch(() => ({
      success: false,
      message: `Unexpected response (${response.status})`,
      data: null,
    }));

    if (response.status === 401 && state.token && !url.startsWith('/api/auth/login')) {
      // Token expired or invalid — force back to strict login screen
      clearSession();
    }

    if (!response.ok || payload.success === false) {
      const error = new Error(payload.message || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return payload;
  };

  const isPrivileged = () => state.user && (state.user.role === 'staff' || state.user.role === 'admin');
  const isAdmin = () => state.user && state.user.role === 'admin';

  const setDefaultReservationTimes = () => {
    const toLocalInput = (date) => {
      const offset = date.getTimezoneOffset() * 60000;
      return new Date(date.getTime() - offset).toISOString().slice(0, 16);
    };
    const start = new Date(Date.now() + 15 * 60000);
    const end = new Date(start.getTime() + 120 * 60000);
    $('resStartTime').value = toLocalInput(start);
    $('resEndTime').value = toLocalInput(end);
  };

  const clearForms = () => {
    ['loginForm', 'registerForm', 'vehicleForm', 'reservationForm', 'entryForm', 'addSlotForm', 'slotFilterForm'].forEach(
      (formId) => {
        const form = $(formId);
        if (form) form.reset();
      }
    );
    $('loginEmail').value = '';
    $('loginPassword').value = '';
    $('newSlotFloor').value = '1';
    $('slotSortFilter').value = 'slotCode';
  };

  const clearRenderedData = () => {
    $('slotsTableBody').innerHTML = '<tr><td colspan="6" class="empty-cell">Sign in to view parking slots.</td></tr>';
    $('vehiclesTableBody').innerHTML = '<tr><td colspan="4" class="empty-cell">No vehicles registered yet.</td></tr>';
    $('reservationsTableBody').innerHTML = '<tr><td colspan="5" class="empty-cell">No reservations yet.</td></tr>';
    $('transactionsTableBody').innerHTML = '<tr><td colspan="7" class="empty-cell">No parking transactions yet.</td></tr>';
    $('usersTableBody').innerHTML = '<tr><td colspan="5" class="empty-cell">No users loaded yet.</td></tr>';
    $('pendingUsersBadge').classList.add('hidden');
    $('pendingUsersBadge').textContent = '0';
    $('pendingCountPill').textContent = '0 pending';
    $('zoneSummaryList').innerHTML = '<p class="empty-note">Loading zone availability...</p>';
    $('resVehicleId').innerHTML = '';
    $('resSlotId').innerHTML = '';
    $('entryVehicleId').innerHTML = '';
    $('entrySlotId').innerHTML = '';
    $('entryReservationId').innerHTML = '<option value="">Walk-in / Auto-link</option>';
    ['statTotal', 'statAvailable', 'statReserved', 'statOccupied', 'statMaintenance'].forEach((id) => {
      $(id).textContent = '0';
    });
  };

  const refreshViewData = async (viewId) => {
    if (!state.user) return;
    try {
      if (viewId === 'overviewView') {
        const tasks = [loadAllSlots()];
        if (isAdmin()) tasks.push(loadUsers());
        await Promise.all(tasks);
      } else if (viewId === 'slotsView') {
        await Promise.all([loadAllSlots(), loadFilteredSlots()]);
      } else if (viewId === 'vehiclesView') {
        await loadVehicles();
      } else if (viewId === 'reservationsView') {
        await Promise.all([loadReservations(), loadAllSlots(), loadVehicles()]);
      } else if (viewId === 'entryExitView' && isPrivileged()) {
        // Always fetch fresh vehicles, slots, reservations & transactions for gate entry/exit
        await Promise.all([loadVehicles(), loadAllSlots(), loadReservations(), loadTransactions()]);
      } else if (viewId === 'manageView' && isAdmin()) {
        await Promise.all([loadUsers(), loadSummaryReport(), loadAllSlots()]);
      }
    } catch (err) {
      if (state.user) showAlert(err.message, 'error');
    }
  };

  const switchView = (viewId, shouldRefresh = false) => {
    const role = state.user ? state.user.role : 'user';
    const allowedByRole = {
      user: new Set(['overviewView', 'slotsView', 'vehiclesView', 'reservationsView']),
      staff: new Set(['overviewView', 'slotsView', 'entryExitView']),
      admin: new Set([
        'overviewView',
        'slotsView',
        'vehiclesView',
        'reservationsView',
        'entryExitView',
        'manageView',
      ]),
    };
    const allowed = allowedByRole[role] || allowedByRole.user;
    if (!allowed.has(viewId)) viewId = 'overviewView';

    state.activeView = viewId;

    document.querySelectorAll('.view').forEach((v) => {
      v.classList.toggle('active', v.id === viewId);
    });
    document.querySelectorAll('.nav-item').forEach((item) => {
      item.classList.toggle('active', item.dataset.view === viewId);
    });

    $('sidebar').classList.remove('open');

    if (shouldRefresh && state.user) {
      refreshViewData(viewId);
    }
  };

  const updateAuthUI = () => {
    const loggedIn = Boolean(state.user);

    // Strict login gate: auth screen and app shell are mutually exclusive
    $('authScreen').classList.toggle('hidden', loggedIn);
    $('appShell').classList.toggle('hidden', !loggedIn);

    if (!loggedIn) {
      $('alertBox').classList.add('hidden');
      return;
    }

    $('authAlert').classList.add('hidden');

    const role = state.user.role;
    const isUser = role === 'user';
    const isStaff = role === 'staff';
    const priv = isPrivileged();
    const admin = isAdmin();

    const initials = (state.user.name || 'U')
      .trim()
      .split(/\s+/)
      .slice(0, 1)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');

    $('profileAvatar').textContent = initials || 'U';
    $('profileName').textContent = state.user.name;
    $('profileRole').textContent = capitalize(role);

    // Portal badge
    const portalBadge = $('portalBadge');
    const portalMeta = {
      user: { label: 'USER PORTAL', cls: 'portal-user' },
      staff: { label: 'STAFF PORTAL', cls: 'portal-staff' },
      admin: { label: 'ADMIN PORTAL', cls: 'portal-admin' },
    }[role] || { label: 'USER PORTAL', cls: 'portal-user' };
    portalBadge.textContent = portalMeta.label;
    portalBadge.className = `portal-badge ${portalMeta.cls}`;

    // Sidebar tab visibility & role-specific labels
    $('navVehicles').classList.toggle('hidden', isStaff);
    $('navReservations').classList.toggle('hidden', isStaff);
    $('navEntryExit').classList.toggle('hidden', !priv);
    $('navManage').classList.toggle('hidden', !admin);
    $('slotActionsHeader').classList.toggle('hidden', !priv);

    $('navVehiclesLabel').textContent = admin ? 'All vehicles' : 'My vehicles';
    $('navReservationsLabel').textContent = admin ? 'All reservations' : 'Reservations';

    // Overview quick action tiles per role
    $('quickReserve').classList.toggle('hidden', isStaff);
    $('quickVehicles').classList.toggle('hidden', isStaff);
    $('quickEntryExit').classList.toggle('hidden', !priv);
    $('quickManage').classList.toggle('hidden', !admin);

    if (admin) {
      $('quickReserveTitle').textContent = 'View all reservations';
      $('quickReserveDesc').textContent = 'Monitor and manage user bookings';
      $('quickVehiclesTitle').textContent = 'View all vehicles';
      $('quickVehiclesDesc').textContent = 'Search vehicles registered across the facility';
    } else if (isUser) {
      $('quickReserveTitle').textContent = 'Reserve a parking space';
      $('quickReserveDesc').textContent = 'Book a slot for an upcoming arrival';
      $('quickVehiclesTitle').textContent = 'Manage my vehicles';
      $('quickVehiclesDesc').textContent = 'Add or remove registered vehicles';
    }

    // Separate Vehicles page by role
    $('vehiclesKicker').textContent = admin ? 'ADMINISTRATION' : 'GARAGE';
    $('vehiclesTitle').textContent = admin ? 'All vehicles' : 'My vehicles';
    $('vehiclesSubtitle').textContent = admin
      ? 'All vehicles registered across the facility.'
      : 'Keep your vehicle plates up to date for quick reservations and gate entry.';
    $('registerVehicleCard').classList.toggle('hidden', !isUser);
    $('vehicleSearchBar').classList.toggle('hidden', !admin);
    $('vehiclesTableTitle').textContent = admin ? 'Facility vehicles' : 'Registered vehicles';
    $('vehiclesTableSubtitle').textContent = admin
      ? 'Search by plate number or owner name.'
      : 'Vehicles currently linked to your profile.';

    // Separate Reservations page by role
    $('reservationsKicker').textContent = admin ? 'ADMINISTRATION' : 'PLAN AHEAD';
    $('reservationsTitle').textContent = admin ? 'All reservations' : 'Reservations';
    $('reservationsSubtitle').textContent = admin
      ? 'Review and manage parking reservations across all users.'
      : 'Hold a space before you arrive and review your active or past bookings.';
    $('createReservationCard').classList.toggle('hidden', !isUser);
    $('reservationsTableTitle').textContent = admin ? 'All reservations' : 'Your reservations';
    $('reservationsTableSubtitle').textContent = admin
      ? 'Active, completed, and cancelled bookings across the facility.'
      : 'Manage upcoming bookings or review completed stays.';
    $('resOwnerHeader').classList.toggle('hidden', !admin);

    switchView(state.activeView || 'overviewView');
  };

  const hideReservationAlert = () => {
    const box = $('reservationAlert');
    if (box) {
      box.textContent = '';
      box.className = 'alert hidden';
    }
  };

  const showReservationAlert = (message, type = 'error') => {
    const box = $('reservationAlert');
    if (!box) return;
    box.textContent = message;
    box.className = `alert alert-${type}`;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const clearSession = () => {
    localStorage.removeItem(TOKEN_KEY);
    state.token = '';
    state.user = null;
    state.activeView = 'overviewView';
    state.allSlots = [];
    state.filteredSlots = [];
    state.vehicles = [];
    state.reservations = [];
    state.transactions = [];
    state.users = [];
    hideReservationAlert();
    clearForms();
    if ($('vehicleSearchInput')) $('vehicleSearchInput').value = '';
    clearRenderedData();
    updateAuthUI();
  };

  const updateStatsAndZones = (slots) => {
    const counts = { available: 0, reserved: 0, occupied: 0, maintenance: 0 };
    const zones = new Map();

    slots.forEach((s) => {
      if (counts[s.status] !== undefined) counts[s.status] += 1;
      if (!zones.has(s.area)) {
        zones.set(s.area, { total: 0, available: 0, floor: s.floor });
      }
      const z = zones.get(s.area);
      z.total += 1;
      if (s.status === 'available') z.available += 1;
    });

    $('statTotal').textContent = slots.length;
    $('statAvailable').textContent = counts.available;
    $('statReserved').textContent = counts.reserved;
    $('statOccupied').textContent = counts.occupied;
    $('statMaintenance').textContent = counts.maintenance;

    const zoneEl = $('zoneSummaryList');
    if (!zones.size) {
      zoneEl.innerHTML = '<p class="empty-note">No parking zones configured yet.</p>';
      return;
    }

    zoneEl.innerHTML = Array.from(zones.entries())
      .map(([name, info]) => {
        const badgeClass = info.available > 0 ? 'badge-available' : 'badge-occupied';
        return `
          <div class="zone-item">
            <div>
              <div class="zone-name">${escapeHtml(name)}</div>
              <div class="zone-meta">Floor ${escapeHtml(info.floor)} · ${info.total} total slots</div>
            </div>
            <span class="badge ${badgeClass}">${info.available} free</span>
          </div>
        `;
      })
      .join('');
  };

  const loadAllSlots = async () => {
    if (!state.user) return;
    const res = await apiRequest('/api/slots');
    state.allSlots = res.data || [];
    updateStatsAndZones(state.allSlots);
    populateSlotSelects();
  };

  const loadFilteredSlots = async () => {
    if (!state.user) return;
    const params = new URLSearchParams();
    const search = $('slotSearch').value.trim();
    const status = $('slotStatusFilter').value;
    const category = $('slotCategoryFilter').value;
    const sort = $('slotSortFilter').value;

    if (search) params.set('search', search);
    if (status) params.set('status', status);
    if (category) params.set('vehicleCategory', category);
    if (sort) params.set('sort', sort);

    const qs = params.toString();
    const res = await apiRequest(`/api/slots${qs ? `?${qs}` : ''}`);
    state.filteredSlots = res.data || [];
    renderSlotsTable();
  };

  const renderSlotsTable = () => {
    const tbody = $('slotsTableBody');
    const showActions = isPrivileged();
    const colSpan = showActions ? 6 : 5;

    if (!state.filteredSlots.length) {
      tbody.innerHTML = `<tr><td colspan="${colSpan}" class="empty-cell">No parking slots match your filters.</td></tr>`;
      return;
    }

    tbody.innerHTML = state.filteredSlots
      .map((slot) => {
        const statusBadge = `<span class="badge badge-${escapeHtml(slot.status)}">${escapeHtml(slot.status)}</span>`;
        let actionsCell = '';

        if (showActions) {
          const statusSelect = `
            <select class="slot-status-select" data-slot-id="${escapeHtml(slot._id)}" aria-label="Change status for ${escapeHtml(slot.slotCode)}">
              <option value="available" ${slot.status === 'available' ? 'selected' : ''}>available</option>
              <option value="reserved" ${slot.status === 'reserved' ? 'selected' : ''}>reserved</option>
              <option value="occupied" ${slot.status === 'occupied' ? 'selected' : ''}>occupied</option>
              <option value="maintenance" ${slot.status === 'maintenance' ? 'selected' : ''}>maintenance</option>
            </select>
          `;
          const deleteBtn = isAdmin()
            ? `<button type="button" class="btn btn-danger btn-sm btn-delete-slot" data-slot-id="${escapeHtml(slot._id)}">Delete</button>`
            : '';
          actionsCell = `<td><div class="action-group">${statusSelect}${deleteBtn}</div></td>`;
        }

        return `
          <tr>
            <td><strong>${escapeHtml(slot.slotCode)}</strong></td>
            <td>${escapeHtml(slot.area)}</td>
            <td>${escapeHtml(slot.floor)}</td>
            <td>${escapeHtml(slot.vehicleCategory.toUpperCase())}</td>
            <td>${statusBadge}</td>
            ${actionsCell}
          </tr>
        `;
      })
      .join('');
  };

  const populateSlotSelects = () => {
    const selectedVehicleId = $('resVehicleId').value;
    const selectedVehicle = state.vehicles.find((v) => v._id === selectedVehicleId);

    // Filter reservation slot dropdown to match selected vehicle category when known
    const reservable = state.allSlots.filter((s) => {
      if (s.status === 'maintenance') return false;
      if (selectedVehicle && s.vehicleCategory !== selectedVehicle.vehicleType) return false;
      return true;
    });

    $('resSlotId').innerHTML = reservable.length
      ? reservable
          .map(
            (s) =>
              `<option value="${escapeHtml(s._id)}">${escapeHtml(s.slotCode)} — ${escapeHtml(s.area)} (${escapeHtml(s.vehicleCategory)}, ${escapeHtml(s.status)})</option>`
          )
          .join('')
      : '<option value="">No matching spaces available</option>';

    const entrySlots = state.allSlots.filter((s) => s.status === 'available' || s.status === 'reserved');
    $('entrySlotId').innerHTML = entrySlots.length
      ? entrySlots
          .map(
            (s) =>
              `<option value="${escapeHtml(s._id)}">${escapeHtml(s.slotCode)} (${escapeHtml(s.vehicleCategory)}, ${escapeHtml(s.status)})</option>`
          )
          .join('')
      : '<option value="">No available or reserved slots</option>';
  };

  const renderVehiclesTable = () => {
    const tbody = $('vehiclesTableBody');
    const searchInput = $('vehicleSearchInput');
    const query = isAdmin() && searchInput ? searchInput.value.trim().toLowerCase() : '';

    const list = query
      ? state.vehicles.filter((v) => {
          const plate = (v.vehicleNumber || '').toLowerCase();
          const ownerName = (v.ownerId && v.ownerId.name ? v.ownerId.name : '').toLowerCase();
          return plate.includes(query) || ownerName.includes(query);
        })
      : state.vehicles;

    if (!list.length) {
      const msg = query
        ? 'No vehicles match that plate number or owner name.'
        : 'No vehicles registered yet.';
      tbody.innerHTML = `<tr><td colspan="4" class="empty-cell">${msg}</td></tr>`;
      return;
    }

    tbody.innerHTML = list
      .map((v) => {
        const ownerName = v.ownerId && v.ownerId.name ? v.ownerId.name : '—';
        const ownerEmail = v.ownerId && v.ownerId.email ? v.ownerId.email : '';
        const ownerCell =
          isAdmin() && ownerEmail
            ? `${escapeHtml(ownerName)}<span class="owner-sub">${escapeHtml(ownerEmail)}</span>`
            : escapeHtml(ownerName);

        return `
          <tr>
            <td><strong>${escapeHtml(v.vehicleNumber)}</strong></td>
            <td><span class="pill pill-mint">${escapeHtml(v.vehicleType)}</span></td>
            <td>${ownerCell}</td>
            <td><button type="button" class="btn btn-danger btn-sm btn-delete-vehicle" data-vehicle-id="${escapeHtml(v._id)}">Delete</button></td>
          </tr>
        `;
      })
      .join('');
  };

  const loadVehicles = async () => {
    if (!state.user) return;
    const res = await apiRequest('/api/vehicles');
    state.vehicles = res.data || [];

    renderVehiclesTable();

    const opts = state.vehicles
      .map(
        (v) =>
          `<option value="${escapeHtml(v._id)}">${escapeHtml(v.vehicleNumber)} (${escapeHtml(v.vehicleType.toUpperCase())})</option>`
      )
      .join('');
    $('resVehicleId').innerHTML = opts || '<option value="">Register a vehicle first</option>';
    $('entryVehicleId').innerHTML = opts || '<option value="">No vehicles registered</option>';

    populateSlotSelects();
  };

  const loadReservations = async () => {
    if (!state.user) return;
    const res = await apiRequest('/api/reservations');
    state.reservations = res.data || [];

    const admin = isAdmin();
    const colSpan = admin ? 6 : 5;
    const tbody = $('reservationsTableBody');
    if (!state.reservations.length) {
      tbody.innerHTML = `<tr><td colspan="${colSpan}" class="empty-cell">No reservations yet.</td></tr>`;
    } else {
      tbody.innerHTML = state.reservations
        .map((r) => {
          const slotCode = r.slotId ? r.slotId.slotCode : '—';
          const vehicleNum = r.vehicleId ? r.vehicleId.vehicleNumber : '—';
          const ownerName = r.userId && r.userId.name ? r.userId.name : '—';
          const ownerEmail = r.userId && r.userId.email ? r.userId.email : '';
          const ownerCell = admin
            ? `<td>${escapeHtml(ownerName)}${ownerEmail ? `<span class="owner-sub">${escapeHtml(ownerEmail)}</span>` : ''}</td>`
            : '';
          const actionBtn =
            r.status === 'confirmed'
              ? `<button type="button" class="btn btn-danger btn-sm btn-cancel-res" data-res-id="${escapeHtml(r._id)}">Cancel</button>`
              : '<span class="muted">—</span>';

          return `
            <tr>
              <td><strong>${escapeHtml(slotCode)}</strong></td>
              <td>${escapeHtml(vehicleNum)}</td>
              ${ownerCell}
              <td>${escapeHtml(formatDateTime(r.startTime))}<br/><small class="muted">to ${escapeHtml(formatDateTime(r.endTime))}</small></td>
              <td><span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(r.status)}</span></td>
              <td>${actionBtn}</td>
            </tr>
          `;
        })
        .join('');
    }

    const confirmedOpts = state.reservations
      .filter((r) => r.status === 'confirmed')
      .map((r) => {
        const slotCode = r.slotId ? r.slotId.slotCode : '?';
        const vehicleNum = r.vehicleId ? r.vehicleId.vehicleNumber : '?';
        return `<option value="${escapeHtml(r._id)}">${escapeHtml(slotCode)} — ${escapeHtml(vehicleNum)}</option>`;
      })
      .join('');

    $('entryReservationId').innerHTML = `<option value="">Walk-in / Auto-link</option>${confirmedOpts}`;
  };

  const loadTransactions = async () => {
    if (!isPrivileged()) return;
    const res = await apiRequest('/api/parking');
    state.transactions = res.data || [];

    const tbody = $('transactionsTableBody');
    if (!state.transactions.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No parking transactions yet.</td></tr>';
      return;
    }

    tbody.innerHTML = state.transactions
      .map((tx) => {
        const vehicleNum = tx.vehicleId ? tx.vehicleId.vehicleNumber : '—';
        const slotCode = tx.slotId ? tx.slotId.slotCode : '—';
        const staffName = tx.recordedBy ? tx.recordedBy.name : '—';
        const isActive = !tx.exitTime;
        const duration = isActive ? 'In progress' : `${tx.durationMinutes} min`;
        const action = isActive
          ? `<button type="button" class="btn btn-primary btn-sm btn-exit-tx" data-tx-id="${escapeHtml(tx._id)}">Record exit</button>`
          : '<span class="badge badge-completed">Closed</span>';

        return `
          <tr>
            <td><strong>${escapeHtml(vehicleNum)}</strong></td>
            <td>${escapeHtml(slotCode)}</td>
            <td>${escapeHtml(formatDateTime(tx.entryTime))}</td>
            <td>${escapeHtml(formatDateTime(tx.exitTime))}</td>
            <td>${escapeHtml(duration)}</td>
            <td>${escapeHtml(staffName)}</td>
            <td>${action}</td>
          </tr>
        `;
      })
      .join('');
  };

  const renderUsersTable = () => {
    const tbody = $('usersTableBody');
    if (!tbody) return;

    const pendingCount = state.users.filter((u) => (u.accountStatus || 'approved') === 'pending').length;
    const badge = $('pendingUsersBadge');
    badge.textContent = String(pendingCount);
    badge.classList.toggle('hidden', pendingCount === 0);
    $('pendingCountPill').textContent = `${pendingCount} pending`;

    const filter = $('userStatusFilter').value;
    const list = filter
      ? state.users.filter((u) => (u.accountStatus || 'approved') === filter)
      : state.users;

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">No matching user accounts found.</td></tr>';
      return;
    }

    tbody.innerHTML = list
      .map((u) => {
        const status = u.accountStatus || 'approved';
        const isSelf = state.user && String(u._id) === String(state.user._id);
        let actions = '<span class="muted">You</span>';

        if (!isSelf) {
          if (status === 'pending') {
            actions = `
              <div class="action-group">
                <button type="button" class="btn btn-primary btn-sm btn-user-status" data-user-id="${escapeHtml(u._id)}" data-next-status="approved">Approve</button>
                <button type="button" class="btn btn-danger btn-sm btn-user-status" data-user-id="${escapeHtml(u._id)}" data-next-status="rejected">Reject</button>
              </div>
            `;
          } else if (status === 'rejected') {
            actions = `<button type="button" class="btn btn-primary btn-sm btn-user-status" data-user-id="${escapeHtml(u._id)}" data-next-status="approved">Approve</button>`;
          } else {
            actions = `<button type="button" class="btn btn-danger btn-sm btn-user-status" data-user-id="${escapeHtml(u._id)}" data-next-status="rejected">Revoke</button>`;
          }
        }

        return `
          <tr>
            <td><strong>${escapeHtml(u.name)}</strong></td>
            <td>${escapeHtml(u.email)}</td>
            <td>${escapeHtml(capitalize(u.role))}</td>
            <td><span class="badge badge-${escapeHtml(status)}">${escapeHtml(status)}</span></td>
            <td>${actions}</td>
          </tr>
        `;
      })
      .join('');
  };

  const loadUsers = async () => {
    if (!isAdmin()) return;
    const res = await apiRequest('/api/auth/users');
    state.users = res.data || [];
    renderUsersTable();
  };

  const loadSummaryReport = async () => {
    if (!isAdmin()) return;
    const res = await apiRequest('/api/reports/summary');
    const data = res.data || {};
    $('repActiveSessions').textContent = data.activeSessions ?? 0;
    $('repTotalSessions').textContent = data.totalSessions ?? 0;
    $('repConfirmedRes').textContent = data.confirmedReservations ?? 0;
    $('repTotalSlots').textContent = data.totalSlots ?? 0;
  };

  const refreshDashboard = async () => {
    if (!state.user) return;
    try {
      const tasks = [loadAllSlots(), loadFilteredSlots(), loadVehicles(), loadReservations()];
      if (isPrivileged()) tasks.push(loadTransactions());
      if (isAdmin()) tasks.push(loadSummaryReport(), loadUsers());
      await Promise.all(tasks);
    } catch (err) {
      if (state.user) showAlert(err.message, 'error');
    }
  };

  const restoreSession = async () => {
    clearForms();
    if (!state.token) {
      state.user = null;
      updateAuthUI();
      return;
    }

    try {
      const res = await apiRequest('/api/auth/me');
      state.user = res.data;
      setDefaultReservationTimes();
      updateAuthUI();
      await refreshDashboard();
    } catch {
      clearSession();
    }
  };

  const bindEvents = () => {
    // Auth tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => {
          b.classList.remove('active');
          b.setAttribute('aria-selected', 'false');
        });
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        $(btn.dataset.tab === 'loginTab' ? 'loginForm' : 'registerForm').classList.add('active');
        $('authAlert').classList.add('hidden');
      });
    });

    // Sidebar navigation — always fetch fresh backend data when switching tabs
    document.querySelectorAll('.nav-item').forEach((item) => {
      item.addEventListener('click', () => {
        switchView(item.dataset.view, true);
      });
    });

    // Quick jump buttons
    document.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchView(btn.dataset.jump, true);
      });
    });

    // Mobile sidebar toggle
    $('mobileMenuBtn').addEventListener('click', () => {
      $('sidebar').classList.toggle('open');
    });

    // Login
    $('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: $('loginEmail').value.trim(),
            password: $('loginPassword').value,
          }),
        });
        state.token = res.data.token;
        state.user = res.data.user;
        state.activeView = 'overviewView';
        localStorage.setItem(TOKEN_KEY, state.token);
        clearForms();
        setDefaultReservationTimes();
        updateAuthUI();
        await refreshDashboard();
        showAlert(res.message);
      } catch (err) {
        showAlert(err.message, 'error', 'authAlert');
      }
    });

    // Register — account starts as 'pending' and awaits admin approval
    $('registerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiRequest('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: $('regName').value.trim(),
            email: $('regEmail').value.trim(),
            password: $('regPassword').value,
          }),
        });
        clearForms();
        // Switch back to Sign in tab without logging the user in
        document.querySelectorAll('.tab-btn').forEach((b) => {
          const isLogin = b.dataset.tab === 'loginTab';
          b.classList.toggle('active', isLogin);
          b.setAttribute('aria-selected', String(isLogin));
        });
        $('loginForm').classList.add('active');
        $('registerForm').classList.remove('active');
        showAlert(res.message, 'success', 'authAlert');
      } catch (err) {
        showAlert(err.message, 'error', 'authAlert');
      }
    });

    // Logout
    $('logoutBtn').addEventListener('click', () => {
      clearSession();
      showAlert('You have been signed out.', 'success', 'authAlert');
    });

    // Refresh buttons
    $('refreshOverviewBtn').addEventListener('click', () => refreshDashboard());
    $('refreshSlotsBtn').addEventListener('click', () => {
      Promise.all([loadAllSlots(), loadFilteredSlots()]).catch((err) => showAlert(err.message, 'error'));
    });
    const refreshVehiclesAction = () => {
      loadVehicles().catch((err) => showAlert(err.message, 'error'));
    };
    const refreshReservationsAction = () => {
      Promise.all([loadReservations(), loadAllSlots(), loadVehicles()]).catch((err) =>
        showAlert(err.message, 'error')
      );
    };
    const refreshEntryExitAction = () => {
      Promise.all([loadVehicles(), loadAllSlots(), loadReservations(), loadTransactions()]).catch((err) =>
        showAlert(err.message, 'error')
      );
    };

    $('refreshVehiclesBtn').addEventListener('click', refreshVehiclesAction);
    $('refreshVehiclesCardBtn').addEventListener('click', refreshVehiclesAction);
    $('refreshReservationsBtn').addEventListener('click', refreshReservationsAction);
    $('refreshReservationsCardBtn').addEventListener('click', refreshReservationsAction);
    $('refreshTxBtn').addEventListener('click', refreshEntryExitAction);
    $('refreshTxCardBtn').addEventListener('click', refreshEntryExitAction);
    $('refreshReportBtn').addEventListener('click', () => {
      Promise.all([loadUsers(), loadSummaryReport()]).catch((err) => showAlert(err.message, 'error'));
    });

    $('refreshUsersBtn').addEventListener('click', () => {
      loadUsers().catch((err) => showAlert(err.message, 'error'));
    });

    $('userStatusFilter').addEventListener('change', renderUsersTable);

    // Admin approve / reject / revoke user access
    $('usersTableBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('.btn-user-status');
      if (!btn) return;
      const userId = btn.dataset.userId;
      const nextStatus = btn.dataset.nextStatus;
      if (nextStatus === 'rejected' && !confirm('Decline or revoke access for this account?')) return;
      try {
        const res = await apiRequest(`/api/auth/users/${userId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ accountStatus: nextStatus }),
        });
        showAlert(res.message);
        await loadUsers();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Slot filters
    $('slotFilterForm').addEventListener('submit', (e) => {
      e.preventDefault();
      loadFilteredSlots().catch((err) => showAlert(err.message, 'error'));
    });

    $('resetFiltersBtn').addEventListener('click', () => {
      $('slotSearch').value = '';
      $('slotStatusFilter').value = '';
      $('slotCategoryFilter').value = '';
      $('slotSortFilter').value = 'slotCode';
      loadFilteredSlots().catch((err) => showAlert(err.message, 'error'));
    });

    // Slot inline status update & delete
    $('slotsTableBody').addEventListener('change', async (e) => {
      if (!e.target.classList.contains('slot-status-select')) return;
      const slotId = e.target.dataset.slotId;
      const status = e.target.value;
      try {
        const res = await apiRequest(`/api/slots/${slotId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
        showAlert(res.message);
      } catch (err) {
        showAlert(err.message, 'error');
      } finally {
        await Promise.all([loadAllSlots(), loadFilteredSlots()]);
      }
    });

    $('slotsTableBody').addEventListener('click', async (e) => {
      if (!e.target.classList.contains('btn-delete-slot')) return;
      const slotId = e.target.dataset.slotId;
      if (!confirm('Delete this parking slot?')) return;
      try {
        const res = await apiRequest(`/api/slots/${slotId}`, { method: 'DELETE' });
        showAlert(res.message);
        await Promise.all([loadAllSlots(), loadFilteredSlots(), loadSummaryReport()]);
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Add parking slot (admin)
    $('addSlotForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiRequest('/api/slots', {
          method: 'POST',
          body: JSON.stringify({
            slotCode: $('newSlotCode').value.trim(),
            area: $('newSlotArea').value.trim(),
            floor: Number($('newSlotFloor').value),
            vehicleCategory: $('newSlotCategory').value,
          }),
        });
        e.target.reset();
        $('newSlotFloor').value = '1';
        showAlert(res.message);
        await Promise.all([loadAllSlots(), loadFilteredSlots(), loadSummaryReport()]);
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Export CSV (admin)
    $('exportCsvBtn').addEventListener('click', async () => {
      try {
        const response = await fetch('/api/reports/export', {
          headers: { Authorization: `Bearer ${state.token}` },
        });
        if (!response.ok) {
          const errPayload = await response.json().catch(() => ({ message: 'Export failed.' }));
          throw new Error(errPayload.message || 'Failed to export CSV.');
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'parking-report.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showAlert('CSV report downloaded.');
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Register vehicle
    $('vehicleForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await apiRequest('/api/vehicles', {
          method: 'POST',
          body: JSON.stringify({
            vehicleNumber: $('vehicleNumber').value.trim(),
            vehicleType: $('vehicleType').value,
          }),
        });
        e.target.reset();
        showAlert(res.message);
        await loadVehicles();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Admin vehicle search (plate number or owner name)
    $('vehicleSearchInput').addEventListener('input', renderVehiclesTable);
    $('clearVehicleSearchBtn').addEventListener('click', () => {
      $('vehicleSearchInput').value = '';
      renderVehiclesTable();
    });

    // Delete vehicle
    $('vehiclesTableBody').addEventListener('click', async (e) => {
      if (!e.target.classList.contains('btn-delete-vehicle')) return;
      const vehicleId = e.target.dataset.vehicleId;
      if (!confirm('Delete this vehicle?')) return;
      try {
        const res = await apiRequest(`/api/vehicles/${vehicleId}`, { method: 'DELETE' });
        showAlert(res.message);
        await loadVehicles();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Filter compatible slots when reservation vehicle changes
    $('resVehicleId').addEventListener('change', () => {
      hideReservationAlert();
      populateSlotSelects();
    });

    ['resSlotId', 'resStartTime', 'resEndTime'].forEach((id) => {
      $(id).addEventListener('change', hideReservationAlert);
    });

    // Create reservation
    $('reservationForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideReservationAlert();
      try {
        const res = await apiRequest('/api/reservations', {
          method: 'POST',
          body: JSON.stringify({
            vehicleId: $('resVehicleId').value,
            slotId: $('resSlotId').value,
            startTime: new Date($('resStartTime').value).toISOString(),
            endTime: new Date($('resEndTime').value).toISOString(),
          }),
        });
        showReservationAlert(res.message, 'success');
        await Promise.all([loadReservations(), loadAllSlots(), loadFilteredSlots(), loadSummaryReport()]);
      } catch (err) {
        showReservationAlert(err.message, 'error');
      }
    });

    // Cancel reservation
    $('reservationsTableBody').addEventListener('click', async (e) => {
      if (!e.target.classList.contains('btn-cancel-res')) return;
      const resId = e.target.dataset.resId;
      try {
        const res = await apiRequest(`/api/reservations/${resId}/cancel`, { method: 'PATCH' });
        hideReservationAlert();
        showAlert(res.message);
        await Promise.all([loadReservations(), loadAllSlots(), loadFilteredSlots(), loadSummaryReport()]);
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Record entry (staff/admin)
    $('entryForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const body = {
          vehicleId: $('entryVehicleId').value,
          slotId: $('entrySlotId').value,
        };
        const resId = $('entryReservationId').value;
        if (resId) body.reservationId = resId;

        const res = await apiRequest('/api/parking/entry', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        showAlert(res.message);
        await Promise.all([loadTransactions(), loadAllSlots(), loadFilteredSlots(), loadSummaryReport()]);
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    // Record exit (staff/admin)
    $('transactionsTableBody').addEventListener('click', async (e) => {
      if (!e.target.classList.contains('btn-exit-tx')) return;
      const txId = e.target.dataset.txId;
      try {
        const res = await apiRequest(`/api/parking/${txId}/exit`, { method: 'POST' });
        showAlert(res.message);
        await Promise.all([
          loadTransactions(),
          loadReservations(),
          loadAllSlots(),
          loadFilteredSlots(),
          loadSummaryReport(),
        ]);
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });
  };

  bindEvents();
  restoreSession();
})();
