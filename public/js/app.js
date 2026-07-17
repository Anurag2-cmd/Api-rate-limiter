// ============================================================
//  API Rate Limiter Simulator — Frontend Application
// ============================================================

const API_BASE = window.location.origin;

// ── State ────────────────────────────────────────────────────
const state = {
  currentPage: 'dashboard',
  selectedAlgo: 'fixedWindow',
  resetTimerInterval: null,
  autoRefreshInterval: null,
  nextResetTime: null,
  lastQuota: { remaining: 10, limit: 10 },
};

// ── Helpers ──────────────────────────────────────────────────
async function api(path, options = {}) {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    console.error(`API error [${path}]:`, err);
    showToast(err.message || 'API request failed', 'error');
    return null;
  }
}

function $(id) {
  return document.getElementById(id);
}

function timeAgo(isoString) {
  const seconds = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function algoDisplayName(algo) {
  const names = {
    fixedWindow: 'Fixed Window',
    slidingWindow: 'Sliding Window',
    tokenBucket: 'Token Bucket',
  };
  return names[algo] || algo;
}

// ── Toast Notifications ──────────────────────────────────────
function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
      ${type === 'success'
        ? '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'
        : type === 'error'
        ? '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>'
        : '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'}
    </svg>
    <span>${escapeHtml(message)}</span>
  `;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(20px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// ── Page Navigation ──────────────────────────────────────────
function initNavigation() {
  const navLinks = document.querySelectorAll('.nav-link[data-page]');

  navLinks.forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const page = link.dataset.page;
      navigateTo(page);
    });
  });
}

function navigateTo(page) {
  // Update sidebar active state
  document.querySelectorAll('.nav-link').forEach((l) => l.classList.remove('active'));
  const activeLink = document.querySelector(`.nav-link[data-page="${page}"]`);
  if (activeLink) activeLink.classList.add('active');

  // Toggle page visibility
  document.querySelectorAll('.page').forEach((p) => (p.style.display = 'none'));
  const targetPage = $(`page-${page}`);
  if (targetPage) targetPage.style.display = 'block';

  state.currentPage = page;

  // Load page data
  switch (page) {
    case 'dashboard':
      loadDashboard();
      startAutoRefresh(loadDashboard, 5000);
      break;
    case 'simulator':
      stopAutoRefresh();
      updateQuotaDisplay();
      break;
    case 'analytics':
      loadAnalytics();
      startAutoRefresh(loadAnalytics, 5000);
      break;
    case 'logs':
      stopAutoRefresh();
      loadLogs();
      break;
    default:
      stopAutoRefresh();
  }
}

// ── Auto-refresh ─────────────────────────────────────────────
function startAutoRefresh(fn, interval) {
  stopAutoRefresh();
  fn();
  state.autoRefreshInterval = setInterval(fn, interval);
}

function stopAutoRefresh() {
  if (state.autoRefreshInterval) {
    clearInterval(state.autoRefreshInterval);
    state.autoRefreshInterval = null;
  }
}

// ══════════════════════════════════════════════════════════════
//  DASHBOARD
// ══════════════════════════════════════════════════════════════
async function loadDashboard() {
  const data = await api('/api/dashboard');
  if (!data) return;

  // Stats cards
  $('stat-total').textContent = data.totalRequests.toLocaleString();
  $('stat-allowed').textContent = data.allowedRequests.toLocaleString();
  $('stat-blocked').textContent = data.blockedRequests.toLocaleString();
  $('stat-blockrate').textContent = data.blockRate + '%';
  $('stat-activeips').textContent = data.activeIps;

  // Algorithm usage bars
  renderAlgoUsage(data.algorithmUsage, data.totalRequests);

  // Recent activity
  renderRecentActivity(data.recentActivity);
}

function renderAlgoUsage(algoUsage, total) {
  const container = $('algo-usage');
  if (!total) {
    container.innerHTML = '<div class="empty-state"><p>No data yet. Start simulating requests!</p></div>';
    return;
  }

  const algos = ['fixedWindow', 'slidingWindow', 'tokenBucket'];
  const colors = { fixedWindow: 'var(--success)', slidingWindow: 'var(--purple)', tokenBucket: 'var(--warning)' };

  container.innerHTML = algos
    .map((algo) => {
      const count = algoUsage[algo] || 0;
      const pct = total > 0 ? ((count / total) * 100).toFixed(1) : 0;
      return `
      <div style="margin-bottom: 18px;">
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span style="font-size: 13px; font-weight: 600;">${algoDisplayName(algo)}</span>
          <span style="font-size: 13px; color: var(--text-muted);">${count} reqs (${pct}%)</span>
        </div>
        <div style="height: 8px; background: var(--bg-primary); border-radius: 4px; overflow: hidden;">
          <div style="height: 100%; width: ${pct}%; background: ${colors[algo]}; border-radius: 4px; transition: width 0.4s ease;"></div>
        </div>
      </div>`;
    })
    .join('');
}

function renderRecentActivity(logs) {
  const container = $('recent-activity');
  if (!logs || !logs.length) {
    container.innerHTML = '<div class="empty-state"><p>No recent activity</p></div>';
    return;
  }

  container.innerHTML = logs
    .map(
      (log) => `
      <div style="display: flex; align-items: center; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid var(--border);">
        <div style="display: flex; align-items: center; gap: 12px; min-width: 0;">
          <div style="width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; background: ${log.status === 'allowed' ? 'var(--success)' : 'var(--danger)'};"></div>
          <div style="min-width: 0;">
            <div style="font-size: 13px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(log.endpoint)}</div>
            <div style="font-size: 12px; color: var(--text-muted);">${escapeHtml(log.userIp)}</div>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 12px; flex-shrink: 0;">
          <span class="algo-badge ${log.algorithm}">${algoDisplayName(log.algorithm)}</span>
          <span class="status-badge ${log.status}">${log.status}</span>
          <span style="font-size: 12px; color: var(--text-muted); white-space: nowrap;">${timeAgo(log.requestTime)}</span>
        </div>
      </div>`
    )
    .join('');
}

// ══════════════════════════════════════════════════════════════
//  SIMULATOR
// ══════════════════════════════════════════════════════════════
function initSimulator() {
  // Algorithm card selection
  const algoCards = document.querySelectorAll('#algo-selection .algo-card');
  algoCards.forEach((card) => {
    card.addEventListener('click', () => {
      algoCards.forEach((c) => c.classList.remove('selected'));
      card.classList.add('selected');
      state.selectedAlgo = card.dataset.algo;
    });
  });
}

async function sendRequest() {
  const endpoint = $('sim-endpoint').value;
  const userIp = $('sim-ip').value.trim() || '192.168.1.100';
  const count = parseInt($('sim-count').value, 10) || 1;

  const sendBtn = document.querySelector('#page-simulator .btn-primary');
  if (sendBtn) {
    sendBtn.disabled = true;
    sendBtn.style.opacity = '0.6';
  }

  try {
    if (count > 1) {
      const data = await api('/api/simulate/batch', {
        method: 'POST',
        body: JSON.stringify({
          endpoint,
          algorithm: state.selectedAlgo,
          userIp,
          count: Math.min(count, 50),
        }),
      });
      if (data && data.results) {
        renderBatchResults(data.results);
        updateQuotaFromResult(data.results[data.results.length - 1]);
        const blocked = data.results.filter((r) => !r.allowed).length;
        const allowed = data.results.length - blocked;
        showToast(`Batch complete: ${allowed} allowed, ${blocked} blocked`, blocked > 0 ? 'info' : 'success');
      }
    } else {
      const data = await api('/api/simulate', {
        method: 'POST',
        body: JSON.stringify({ endpoint, algorithm: state.selectedAlgo, userIp }),
      });
      if (data) {
        renderSingleResult(data);
        updateQuotaFromResult(data);
        showToast(
          data.allowed ? `Request allowed (${data.remaining} remaining)` : 'Request blocked — rate limit exceeded',
          data.allowed ? 'success' : 'error'
        );
      }
    }
  } finally {
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.style.opacity = '1';
    }
  }
}

function renderSingleResult(data) {
  const container = $('results-container');
  // Remove empty state
  const empty = container.querySelector('.empty-state');
  if (empty) empty.remove();

  const card = createResultCard(data);
  container.prepend(card);

  // Limit visible results to 50
  while (container.children.length > 50) {
    container.lastChild.remove();
  }
}

function renderBatchResults(results) {
  const container = $('results-container');
  const empty = container.querySelector('.empty-state');
  if (empty) empty.remove();

  const fragment = document.createDocumentFragment();
  results.forEach((r) => fragment.appendChild(createResultCard(r)));
  container.prepend(fragment);

  while (container.children.length > 50) {
    container.lastChild.remove();
  }
}

function createResultCard(data) {
  const div = document.createElement('div');
  div.className = `result-card ${data.allowed ? 'allowed' : 'blocked'}`;
  div.innerHTML = `
    <div class="result-status">
      <div class="icon">${data.allowed ? '&#10003;' : '&#10007;'}</div>
      <span>${data.allowed ? 'REQUEST ALLOWED' : 'REQUEST BLOCKED'}</span>
    </div>
    <div class="result-details">
      <span>Remaining: ${data.remaining}/${data.limit}</span>
      <span>Retry: ${data.retryAfter > 0 ? data.retryAfter + 's' : '--'}</span>
      <span>${data.timestamp ? new Date(data.timestamp).toLocaleTimeString() : ''}</span>
    </div>
  `;
  return div;
}

function clearResults() {
  const container = $('results-container');
  container.innerHTML = `
    <div class="empty-state">
      <svg width="48" height="48" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
        <polygon points="5 3 19 12 5 21 5 3"/>
      </svg>
      <h4>No Requests Sent</h4>
      <p>Configure and send a request to see results</p>
    </div>`;
}

// ── Quota Meter ──────────────────────────────────────────────
function updateQuotaFromResult(data) {
  state.lastQuota = { remaining: data.remaining, limit: data.limit };
  state.nextResetTime = data.resetTime;
  updateQuotaDisplay();
  startResetTimer();
}

function updateQuotaDisplay() {
  const { remaining, limit } = state.lastQuota;
  const pct = limit > 0 ? (remaining / limit) * 100 : 100;

  $('remaining-count').textContent = `${remaining}/${limit}`;

  const fill = $('quota-fill');
  fill.style.width = pct + '%';
  fill.className = 'quota-fill';
  if (pct > 50) fill.classList.add('safe');
  else if (pct > 20) fill.classList.add('warning');
  else fill.classList.add('danger');
}

function startResetTimer() {
  if (state.resetTimerInterval) clearInterval(state.resetTimerInterval);

  state.resetTimerInterval = setInterval(() => {
    if (!state.nextResetTime) {
      $('reset-timer').textContent = '--:--';
      return;
    }
    const diff = Math.max(0, state.nextResetTime - Date.now());
    const secs = Math.ceil(diff / 1000);
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    $('reset-timer').textContent = `${m}:${s}`;

    if (diff <= 0) {
      clearInterval(state.resetTimerInterval);
      $('reset-timer').textContent = '00:00';
      // Auto-refresh quota after reset
      if (state.currentPage === 'simulator') {
        state.lastQuota = { remaining: state.lastQuota.limit, limit: state.lastQuota.limit };
        updateQuotaDisplay();
      }
    }
  }, 250);
}

// ── Clear Rate Limits ────────────────────────────────────────
async function clearRateLimits() {
  const ip = $('sim-ip').value.trim() || '192.168.1.100';
  const data = await api(`/api/clear/${encodeURIComponent(ip)}`, { method: 'POST' });
  if (data) {
    showToast(`Rate limits cleared for ${ip}`, 'success');
    // Reset quota display
    state.lastQuota = { remaining: state.lastQuota.limit, limit: state.lastQuota.limit };
    state.nextResetTime = null;
    updateQuotaDisplay();
    $('reset-timer').textContent = '--:--';
    if (state.resetTimerInterval) clearInterval(state.resetTimerInterval);
  }
}

// ══════════════════════════════════════════════════════════════
//  ANALYTICS
// ══════════════════════════════════════════════════════════════
async function loadAnalytics() {
  const data = await api('/api/analytics');
  if (!data) return;

  // Stats
  $('ana-total').textContent = data.totalRequests.toLocaleString();
  $('ana-allowed').textContent = data.allowedRequests.toLocaleString();
  $('ana-blocked').textContent = data.blockedRequests.toLocaleString();

  renderTimeline(data.timeline);
  renderDonut(data.allowedRequests, data.blockedRequests);
  renderEndpointStats(data.byEndpoint);
}

function renderTimeline(timeline) {
  const container = $('timeline-chart');
  if (!timeline || !timeline.length) {
    container.innerHTML = '<div class="empty-state"><p>No data to display</p></div>';
    return;
  }

  const maxVal = Math.max(...timeline.map((t) => t.allowed + t.blocked), 1);

  container.innerHTML = `
    <div class="chart-bar-group">
      ${timeline
        .map((entry) => {
          const total = entry.allowed + entry.blocked;
          const allowedH = (entry.allowed / maxVal) * 100;
          const blockedH = (entry.blocked / maxVal) * 100;
          const timeLabel = entry.time.substring(11, 16); // HH:MM
          return `
            <div class="chart-bar">
              <div class="bar blocked" style="height: ${blockedH}%; opacity: 0.8;"></div>
              <div class="bar allowed" style="height: ${allowedH}%;"></div>
              <span class="label">${timeLabel}</span>
            </div>`;
        })
        .join('')}
    </div>
    <div class="chart-legend" style="margin-top: 8px;">
      <div class="legend-item">
        <div class="legend-dot allowed"></div>
        <span>Allowed</span>
      </div>
      <div class="legend-item">
        <div class="legend-dot blocked"></div>
        <span>Blocked</span>
      </div>
    </div>`;
}

function renderDonut(allowed, blocked) {
  const total = allowed + blocked;
  const successPct = total > 0 ? ((allowed / total) * 100).toFixed(1) : 0;
  const blockedPct = total > 0 ? ((blocked / total) * 100).toFixed(1) : 0;

  $('donut-value').textContent = successPct + '%';
  $('legend-allowed').textContent = allowed;
  $('legend-blocked').textContent = blocked;

  const donut = $('donut-chart');
  // Conic gradient: green for allowed portion, red for blocked, rest is background
  if (total === 0) {
    donut.style.background = 'var(--bg-primary)';
  } else {
    donut.style.background = `conic-gradient(var(--success) 0deg ${successPct * 3.6}deg, var(--danger) ${successPct * 3.6}deg 360deg)`;
  }
}

function renderEndpointStats(byEndpoint) {
  const container = $('endpoint-stats');
  const entries = Object.entries(byEndpoint);

  if (!entries.length || entries.every(([, v]) => v.total === 0)) {
    container.innerHTML = '<div class="empty-state"><p>No endpoint data yet</p></div>';
    return;
  }

  container.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Endpoint</th>
          <th>Total</th>
          <th>Allowed</th>
          <th>Blocked</th>
          <th>Block Rate</th>
        </tr>
      </thead>
      <tbody>
        ${entries
          .filter(([, v]) => v.total > 0)
          .map(([ep, v]) => {
            const blockRate = v.total > 0 ? ((v.blocked / v.total) * 100).toFixed(1) : 0;
            return `
            <tr>
              <td style="font-family: 'JetBrains Mono', monospace; font-size: 13px;">${escapeHtml(ep)}</td>
              <td>${v.total}</td>
              <td style="color: var(--success);">${v.allowed}</td>
              <td style="color: var(--danger);">${v.blocked}</td>
              <td>${blockRate}%</td>
            </tr>`;
          })
          .join('')}
      </tbody>
    </table>`;
}

// ══════════════════════════════════════════════════════════════
//  LOGS
// ══════════════════════════════════════════════════════════════
async function loadLogs() {
  const algo = $('log-filter-algo').value;
  const status = $('log-filter-status').value;
  const params = new URLSearchParams({ limit: 50, offset: 0 });
  if (algo) params.set('algorithm', algo);
  if (status) params.set('status', status);

  const data = await api(`/api/logs?${params}`);
  if (!data) return;

  renderLogsTable(data.logs, data.total);
}

function renderLogsTable(logs, total) {
  const container = $('logs-table');

  if (!logs || !logs.length) {
    container.innerHTML = `
      <div class="empty-state">
        <svg width="48" height="48" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
        </svg>
        <h4>No Logs Found</h4>
        <p>${total === 0 ? 'Send some requests to see them logged here' : 'No logs match the current filters'}</p>
      </div>`;
    return;
  }

  container.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Time</th>
          <th>Endpoint</th>
          <th>IP</th>
          <th>Algorithm</th>
          <th>Status</th>
          <th>Remaining</th>
        </tr>
      </thead>
      <tbody>
        ${logs
          .map(
            (log) => `
          <tr>
            <td style="font-size: 12px; color: var(--text-muted); white-space: nowrap;">${timeAgo(log.requestTime)}</td>
            <td style="font-family: 'JetBrains Mono', monospace; font-size: 13px;">${escapeHtml(log.endpoint)}</td>
            <td style="font-size: 13px;">${escapeHtml(log.userIp)}</td>
            <td><span class="algo-badge ${log.algorithm}">${algoDisplayName(log.algorithm)}</span></td>
            <td><span class="status-badge ${log.status}">${log.status === 'allowed' ? '&#10003; Allowed' : '&#10007; Blocked'}</span></td>
            <td style="font-family: 'JetBrains Mono', monospace; font-size: 13px;">${log.details ? log.details.remaining + '/' + log.details.limit : '-'}</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>`;
}

async function clearAllLogs() {
  const data = await api('/api/logs/clear', { method: 'POST' });
  if (data) {
    showToast('All logs cleared', 'success');
    loadLogs();
  }
}

// ══════════════════════════════════════════════════════════════
//  INITIALIZATION
// ══════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  initSimulator();

  // Start on dashboard
  navigateTo('dashboard');
});
