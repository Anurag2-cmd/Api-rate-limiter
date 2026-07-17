const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;

// In-memory Redis-like store (works without actual Redis server)
const rateLimitStore = new Map();
const apiLogs = [];
const endpoints = ['/api/users', '/api/products', '/api/orders', '/api/auth/login', '/api/data'];

// Rate limit configurations
const configs = {
  fixedWindow: { windowMs: 60000, maxRequests: 10 },
  slidingWindow: { windowMs: 60000, maxRequests: 10 },
  tokenBucket: { capacity: 10, refillRate: 1, refillInterval: 1000 }
};

// ============ RATE LIMITING ALGORITHMS ============

// Fixed Window Algorithm
function fixedWindowLimit(ip) {
  const now = Date.now();
  const windowKey = `fixed:${ip}:${Math.floor(now / configs.fixedWindow.windowMs)}`;
  
  if (!rateLimitStore.has(windowKey)) {
    rateLimitStore.set(windowKey, { count: 0, resetTime: Math.ceil(now / configs.fixedWindow.windowMs) * configs.fixedWindow.windowMs });
  }
  
  const window = rateLimitStore.get(windowKey);
  window.count++;
  
  const remaining = Math.max(0, configs.fixedWindow.maxRequests - window.count);
  const allowed = window.count <= configs.fixedWindow.maxRequests;
  
  return {
    allowed,
    limit: configs.fixedWindow.maxRequests,
    remaining,
    resetTime: window.resetTime,
    retryAfter: allowed ? 0 : Math.ceil((window.resetTime - now) / 1000)
  };
}

// Sliding Window Algorithm
function slidingWindowLimit(ip) {
  const now = Date.now();
  const windowMs = configs.slidingWindow.windowMs;
  const key = `sliding:${ip}`;
  
  if (!rateLimitStore.has(key)) {
    rateLimitStore.set(key, []);
  }
  
  const requests = rateLimitStore.get(key);
  // Remove old requests outside the window
  const validRequests = requests.filter(timestamp => now - timestamp < windowMs);
  
  const allowed = validRequests.length < configs.slidingWindow.maxRequests;
  
  if (allowed) {
    validRequests.push(now);
  }
  
  rateLimitStore.set(key, validRequests);
  
  // Calculate approximate reset time based on oldest request in window
  const oldestRequest = validRequests[0];
  const resetTime = oldestRequest ? oldestRequest + windowMs : now + windowMs;
  const remaining = Math.max(0, configs.slidingWindow.maxRequests - validRequests.length);
  
  return {
    allowed,
    limit: configs.slidingWindow.maxRequests,
    remaining,
    resetTime,
    retryAfter: allowed ? 0 : Math.ceil((resetTime - now) / 1000)
  };
}

// Token Bucket Algorithm
function tokenBucketLimit(ip) {
  const now = Date.now();
  const key = `bucket:${ip}`;
  
  if (!rateLimitStore.has(key)) {
    rateLimitStore.set(key, {
      tokens: configs.tokenBucket.capacity,
      lastRefill: now
    });
  }
  
  const bucket = rateLimitStore.get(key);
  
  // Refill tokens based on elapsed time
  const elapsed = now - bucket.lastRefill;
  const tokensToAdd = Math.floor(elapsed / configs.tokenBucket.refillInterval) * configs.tokenBucket.refillRate;
  
  if (tokensToAdd > 0) {
    bucket.tokens = Math.min(configs.tokenBucket.capacity, bucket.tokens + tokensToAdd);
    bucket.lastRefill = now;
  }
  
  const allowed = bucket.tokens > 0;
  
  if (allowed) {
    bucket.tokens--;
  }
  
  const refillTime = bucket.lastRefill + configs.tokenBucket.refillInterval;
  const remaining = bucket.tokens;
  
  return {
    allowed,
    limit: configs.tokenBucket.capacity,
    remaining,
    resetTime: refillTime,
    retryAfter: allowed ? 0 : Math.ceil((refillTime - now) / 1000)
  };
}

// ============ API ENDPOINTS ============

// Get available algorithms
app.get('/api/algorithms', (req, res) => {
  res.json([
    { id: 'fixedWindow', name: 'Fixed Window', description: 'Counts requests in fixed time windows' },
    { id: 'slidingWindow', name: 'Sliding Window', description: 'Smooth rate limiting with sliding time windows' },
    { id: 'tokenBucket', name: 'Token Bucket', description: 'Allows bursts while maintaining average rate' }
  ]);
});

// Get available endpoints
app.get('/api/endpoints', (req, res) => {
  res.json(endpoints);
});

// Simulate API request with rate limiting
app.post('/api/simulate', (req, res) => {
  const { endpoint, algorithm, userIp } = req.body;
  const ip = userIp || `192.168.1.${Math.floor(Math.random() * 255)}`;
  
  let result;
  switch (algorithm) {
    case 'fixedWindow':
      result = fixedWindowLimit(ip);
      break;
    case 'slidingWindow':
      result = slidingWindowLimit(ip);
      break;
    case 'tokenBucket':
      result = tokenBucketLimit(ip);
      break;
    default:
      result = fixedWindowLimit(ip);
  }
  
  // Log the request
  const log = {
    id: uuidv4(),
    endpoint,
    requestTime: new Date().toISOString(),
    status: result.allowed ? 'allowed' : 'blocked',
    userIp: ip,
    algorithm,
    details: result
  };
  
  apiLogs.unshift(log);
  
  // Keep only last 1000 logs
  if (apiLogs.length > 1000) {
    apiLogs.pop();
  }
  
  res.json({
    ...result,
    logId: log.id,
    timestamp: log.requestTime
  });
});

// Send multiple requests (batch simulation)
app.post('/api/simulate/batch', (req, res) => {
  const { endpoint, algorithm, userIp, count } = req.body;
  const ip = userIp || `192.168.1.${Math.floor(Math.random() * 255)}`;
  const results = [];
  
  for (let i = 0; i < Math.min(count || 1, 50); i++) {
    let result;
    switch (algorithm) {
      case 'fixedWindow':
        result = fixedWindowLimit(ip);
        break;
      case 'slidingWindow':
        result = slidingWindowLimit(ip);
        break;
      case 'tokenBucket':
        result = tokenBucketLimit(ip);
        break;
      default:
        result = fixedWindowLimit(ip);
    }
    
    const log = {
      id: uuidv4(),
      endpoint,
      requestTime: new Date().toISOString(),
      status: result.allowed ? 'allowed' : 'blocked',
      userIp: ip,
      algorithm,
      details: result
    };
    
    apiLogs.unshift(log);
    results.push({ ...result, timestamp: log.requestTime });
  }
  
  if (apiLogs.length > 1000) {
    apiLogs.splice(1000);
  }
  
  res.json({ results, totalBlocked: results.filter(r => !r.allowed).length });
});

// Get analytics data
app.get('/api/analytics', (req, res) => {
  const now = Date.now();
  const lastHour = apiLogs.filter(log => now - new Date(log.requestTime).getTime() < 3600000);
  const lastMinute = apiLogs.filter(log => now - new Date(log.requestTime).getTime() < 60000);
  
  const analytics = {
    totalRequests: apiLogs.length,
    allowedRequests: apiLogs.filter(log => log.status === 'allowed').length,
    blockedRequests: apiLogs.filter(log => log.status === 'blocked').length,
    requestsLastHour: lastHour.length,
    requestsLastMinute: lastMinute.length,
    byAlgorithm: {},
    byEndpoint: {},
    timeline: []
  };
  
  // Group by algorithm
  endpoints.forEach(algo => {
    const algoLogs = apiLogs.filter(log => log.algorithm === algo);
    analytics.byAlgorithm[algo] = {
      total: algoLogs.length,
      allowed: algoLogs.filter(l => l.status === 'allowed').length,
      blocked: algoLogs.filter(l => l.status === 'blocked').length
    };
  });
  
  // Group by endpoint
  endpoints.forEach(ep => {
    const epLogs = apiLogs.filter(log => log.endpoint === ep);
    analytics.byEndpoint[ep] = {
      total: epLogs.length,
      allowed: epLogs.filter(l => l.status === 'allowed').length,
      blocked: epLogs.filter(l => l.status === 'blocked').length
    };
  });
  
  // Timeline (last 60 entries grouped by minute)
  const timelineMap = new Map();
  apiLogs.slice(0, 200).forEach(log => {
    const minute = log.requestTime.substring(0, 16);
    if (!timelineMap.has(minute)) {
      timelineMap.set(minute, { time: minute, allowed: 0, blocked: 0 });
    }
    const entry = timelineMap.get(minute);
    if (log.status === 'allowed') entry.allowed++;
    else entry.blocked++;
  });
  
  analytics.timeline = Array.from(timelineMap.values()).slice(-20);
  
  res.json(analytics);
});

// Get request logs
app.get('/api/logs', (req, res) => {
  const { limit = 50, offset = 0, algorithm, status } = req.query;
  
  let filtered = [...apiLogs];
  
  if (algorithm) {
    filtered = filtered.filter(log => log.algorithm === algorithm);
  }
  
  if (status) {
    filtered = filtered.filter(log => log.status === status);
  }
  
  res.json({
    total: filtered.length,
    logs: filtered.slice(offset, parseInt(offset) + parseInt(limit))
  });
});

// Get rate limit status for a specific IP
app.get('/api/status/:ip', (req, res) => {
  const ip = req.params.ip;
  
  const status = {
    fixedWindow: fixedWindowLimit(ip),
    slidingWindow: slidingWindowLimit(ip),
    tokenBucket: tokenBucketLimit(ip)
  };
  
  res.json(status);
});

// Clear rate limit for an IP
app.post('/api/clear/:ip', (req, res) => {
  const ip = req.params.ip;
  
  // Clear all rate limit keys for this IP
  for (const key of rateLimitStore.keys()) {
    if (key.includes(ip)) {
      rateLimitStore.delete(key);
    }
  }
  
  res.json({ success: true, message: `Rate limits cleared for ${ip}` });
});

// Clear all logs
app.post('/api/logs/clear', (req, res) => {
  apiLogs.length = 0;
  res.json({ success: true, message: 'All logs cleared' });
});

// Clear all rate limits
app.post('/api/clear-all', (req, res) => {
  rateLimitStore.clear();
  res.json({ success: true, message: 'All rate limits cleared' });
});

// Dashboard stats
app.get('/api/dashboard', (req, res) => {
  const totalLogs = apiLogs.length;
  const allowed = apiLogs.filter(l => l.status === 'allowed').length;
  const blocked = apiLogs.filter(l => l.status === 'blocked').length;
  
  // Get algorithm usage
  const algoUsage = {};
  ['fixedWindow', 'slidingWindow', 'tokenBucket'].forEach(algo => {
    algoUsage[algo] = apiLogs.filter(l => l.algorithm === algo).length;
  });
  
  // Get active IPs (last 5 minutes)
  const fiveMinAgo = Date.now() - 300000;
  const activeIps = new Set(
    apiLogs
      .filter(l => new Date(l.requestTime).getTime() > fiveMinAgo)
      .map(l => l.userIp)
  ).size;
  
  res.json({
    totalRequests: totalLogs,
    allowedRequests: allowed,
    blockedRequests: blocked,
    blockRate: totalLogs > 0 ? ((blocked / totalLogs) * 100).toFixed(2) : 0,
    activeIps,
    algorithmUsage: algoUsage,
    recentActivity: apiLogs.slice(0, 10)
  });
});

app.listen(PORT, () => {
  console.log(`\n🚀 API Rate Limiter Simulator running on http://localhost:${PORT}`);
  console.log(`📊 Dashboard: http://localhost:${PORT}`);
  console.log(`⚙️  Algorithms: Fixed Window, Sliding Window, Token Bucket\n`);
});
