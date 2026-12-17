import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import compression from 'compression';
import mongoose from 'mongoose';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import ticketRoutes from './routes/tickets.js';
import scopedRoutes from './routes/scopedInventory.js';
import itemRoutes from './routes/items.js';
import { startSubscriptionReminders } from './services/subscriptionReminders.js';
import subscriptionRoutes from './routes/subscriptions.js';
import categoryRoutes, { ensureCategories } from './routes/categories.js';
import { syncAssignments } from './services/stock.js';
import employeeRoutes from './routes/employees.js';
import departmentRoutes from './routes/departments.js';
import assignmentRoutes from './routes/assignments.js';
import departmentAssignmentRoutes from './routes/departmentAssignments.js';
import repairRoutes from './routes/repairs.js';
import searchRoutes from './routes/search.js';
import crmRoutes from './routes/crm.js';
import { startCrmSync } from './services/crm.js';
import reportRoutes from './routes/reports.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import User from './models/User.js';
import trashRoutes from './routes/trash.js';
import notificationRoutes from './routes/notifications.js';
import exportRoutes from './routes/export.js';
import { requireAuth, requirePerm, writePerm, forgetUsers, requireUnscoped } from './middleware/auth.js';
import swaggerUi from 'swagger-ui-express';
import { buildSpec } from './docs/openapi.js';
import { ICON_SVG, swaggerCss } from './docs/brand.js';
import { errorHandler } from './utils/http.js';
import { UPLOAD_ROOT } from './middleware/upload.js';
import { fullPictureUrls, rememberBaseUrl } from './utils/urls.js';
import { migrateInlinePictures } from './services/pictures.js';
import { syncAllItemCopies } from './services/itemCopies.js';

const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/inventory_system';

const app = express();
// Behind Hostinger's / any host's proxy: trust its https info, so picture links are https:// (not blocked as mixed content)
app.set('trust proxy', 1);
// Every image / photo in API answers becomes a full link (http://<server>/uploads/...)
app.set('json replacer', fullPictureUrls);
app.use(rememberBaseUrl);
// CORS: allow this PC on any IP (localhost, 192.168.x.x, 10.x.x.x, PC name), so an IP change
// never breaks the portal or the app. Extra origins can still be listed in CLIENT_ORIGIN.
const EXTRA_ORIGINS = (process.env.CLIENT_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+)(:\d+)?$/i;
app.use(
  cors({
    origin: (origin, cb) => cb(null, !origin || LOCAL_ORIGIN.test(origin) || EXTRA_ORIGINS.includes(origin)),
  })
);
app.use(compression()); // gzip every answer: JSON lists get 5–10× smaller, so they arrive faster
app.use(express.json({ limit: '5mb' })); // allows small item images as data URLs
app.use(morgan('dev', { skip: req => /^\/api\/subscriptions\/gmail\/callback\/?$/i.test(req.path) }));

// Uploaded pictures (item images): /uploads/items/<file>
app.use('/uploads', express.static(UPLOAD_ROOT, { maxAge: '30d', immutable: true }));
app.use('/uploads', (req, res) => res.status(404).json({ message: 'Picture not found' })); // never send the web page instead of a picture
// Default pictures (e.g. /static/default-item.png for items without their own picture)
app.use('/static', express.static(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public'), { maxAge: '7d' }));
// After any change to users, own profile/password or the Recycle Bin, drop cached logins
app.use((req, res, next) => {
  if (req.method !== 'GET' && /^\/api\/(users|auth|trash)/.test(req.path)) res.on('finish', forgetUsers);
  next();
});

// dbPingMs = how long one trip to the database takes (Atlas over the internet is usually 50–300 ms)
app.get('/api/health', async (req, res) => {
  const ok = mongoose.connection.readyState === 1;
  let dbPingMs = null;
  if (ok) {
    const t = Date.now();
    await mongoose.connection.db.admin().ping().catch(() => {});
    dbPingMs = Date.now() - t;
  }
  res.json({ ok: true, db: ok, dbPingMs });
});
app.use('/api/auth', authRoutes); // login is public; /me routes check the token themselves

// Everything below needs a logged-in user.
// Staff + Admin: full access to inventory, employees, departments, assignments (deletes go to the Recycle Bin).
// Admin only: users, Recycle Bin (restore / permanent delete) and change notifications.
// Permissions are set per user on the Users page (Administrators always have all of them).
app.use('/api/subscriptions', requireAuth, requireUnscoped, requirePerm('subscriptions'), subscriptionRoutes);
app.use('/api/items', requireAuth, requireUnscoped, writePerm('inventory'), itemRoutes);
app.use('/api/categories', requireAuth, requireUnscoped, writePerm('inventory'), categoryRoutes);
app.use('/api/employees', requireAuth, requireUnscoped, writePerm('employees'), employeeRoutes);
app.use('/api/departments', requireAuth, requireUnscoped, writePerm('departments'), departmentRoutes);
app.use('/api/assignments', requireAuth, requireUnscoped, writePerm('assignments'), assignmentRoutes);
app.use('/api/department-assignments', requireAuth, requireUnscoped, writePerm('assignments'), departmentAssignmentRoutes);
app.use('/api/repairs', requireAuth, requireUnscoped, writePerm('inventory'), repairRoutes);
app.use('/api/search', requireAuth, requireUnscoped, searchRoutes); // global search (top bar)
app.use('/api/crm', requireAuth, requireUnscoped, crmRoutes); // employees & departments from the CRM: status / sync / preview
app.use('/api/reports', requireAuth, requireUnscoped, reportRoutes);
app.use('/api/users', requireAuth, requireUnscoped, requirePerm('users'), userRoutes);
app.use('/api/trash', requireAuth, requireUnscoped, requirePerm('recycleBin'), trashRoutes);
app.use('/api/tickets', requireAuth, ticketRoutes);
app.use('/api/my-departments', requireAuth, scopedRoutes);
app.use('/api/notifications', requireAuth, requirePerm('notifications'), notificationRoutes);
app.use('/api/export', exportRoutes); // read-only export for other systems: needs the x-api-key header (EXPORT_API_KEY)
// API documentation for the mobile app and other integrations
app.get('/api/openapi.json', (req, res) => res.json(buildSpec(`${req.protocol}://${req.get('host')}`)));
app.get('/api/brand/icon.svg', (req, res) => res.type('image/svg+xml').send(ICON_SVG));
app.use('/api/docs', swaggerUi.serve, (req, res, next) =>
  swaggerUi.setup(buildSpec(`${req.protocol}://${req.get('host')}`), {
    customSiteTitle: 'Aspire System Management API',
    customCss: swaggerCss,
    customfavIcon: '/api/brand/icon.svg',
    swaggerOptions: { persistAuthorization: true, docExpansion: 'none', tryItOutEnabled: true },
  })(req, res, next)
);

app.use('/api', (req, res) => res.status(404).json({ message: 'Not found' }));

// Public privacy policy — accessible without authentication.
app.get(['/privacy-policy', '/privacy-policy.html'], (req, res) => {
  res.sendFile(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/privacy-policy.html'));
});

// Serve the built React app in production (client/dist)
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (fs.existsSync(clientDist)) {
  // Built files have a hash in their name, so the browser can keep them for a year; index.html is always re-checked
  app.use('/assets', express.static(path.join(clientDist, 'assets'), { maxAge: '1y', immutable: true }));
  app.use(express.static(clientDist, { maxAge: 0 }));
  app.get('*', (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.use(errorHandler);

// First run: create a default administrator so someone can log in
async function ensureAdmin() {
  if (await User.exists({})) return;
  const email = process.env.ADMIN_EMAIL || 'admin@aspire.com';
  const password = process.env.ADMIN_PASSWORD || 'Admin@123';
  await User.create({ name: 'Administrator', email, password, role: 'Admin' });
  console.log(`Created default admin → ${email} / ${password}  (change the password after logging in)`);
}

// 1) Start listening straight away — hosts like Hostinger require listen() within a few seconds.
//    Requests that need the database simply wait (Mongoose queues them) until the connection below is ready.
function printAddresses() {
  import('node:os').then(({ networkInterfaces, hostname }) => {
    const ips = Object.values(networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address);
    console.log(`Local:   http://localhost:${PORT}`);
    ips.forEach((ip) => console.log(`Network: http://${ip}:${PORT}`));
    console.log(`Fixed:   http://${hostname()}:${PORT}   <- same URL even when the IP changes`);
  });
}
// PORT can be a number or (on some hosts) a socket path — a path must be listened on without a host
if (/^\d+$/.test(String(PORT))) app.listen(Number(PORT), process.env.HOST || '0.0.0.0', printAddresses);
else app.listen(PORT, () => console.log(`Listening on ${PORT}`));

// 2) Then connect to MongoDB and run the start-up jobs in the background
mongoose
  .connect(MONGODB_URI, {
    maxPoolSize: 20, // several requests at once each get their own connection
    minPoolSize: 3, // keep a few connections open, so a request never waits for a new Atlas handshake
    family: 4, // IPv4 only: avoids slow IPv6 lookups on Windows
    serverSelectionTimeoutMS: 15000,
  })
  .then(async () => {
    console.log('MongoDB connected');
    await ensureAdmin();
    await ensureCategories();
    await syncAssignments();
    if ((process.env.SUBSCRIPTION_CRON_MODE ?? process.env.GMAIL_CRON_MODE) === '0') {
      startSubscriptionReminders();
    } else {
      console.log('[scheduler] Subscription renewals use scripts/cron.js');
    }
    startCrmSync(); // employees & departments from the CRM (when CRM_BASE_URL + SERVICE_API_KEY are set)
    await migrateInlinePictures().catch((err) => console.warn('Picture clean-up skipped:', err.message));
    await syncAllItemCopies().catch((err) => console.warn('Item name sync skipped:', err.message)); // old edits -> current names
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message, '— check MONGODB_URI and Atlas Network Access (allow this server\'s IP)');
    process.exit(1); // the host restarts the app
  });

export default app;
