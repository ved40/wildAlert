import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { Incident } from '../models/Incident.js';
import { PUBLIC_ROLES, SPECIES } from '../models/constants.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { asyncHandler, conflict, unauthorized } from '../utils/errors.js';
import { toPoint } from '../utils/geo.js';
import { Validator } from '../utils/validate.js';
import { sendTestPush } from '../services/notify.js';
import { aggregateImpact, getResponderCounts } from '../services/impact.js';

const router = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60_000, max: 30, message: 'Too many attempts. Please wait a few minutes and try again.' });

router.post(
  '/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const b = req.body || {};
    const v = new Validator();

    const name = v.name(b.name);
    const email = v.email(b.email);
    const password = v.newPassword(b.password);
    const role = v.enum(b.role, 'role', PUBLIC_ROLES, { required: true, label: 'Role' });
    const isReporter = b.role === 'reporter';

    const phone = v.phone(b.phone, 'phone', { required: !isReporter });
    const organization = v.str(b.organization, 'organization', { label: 'Organisation', max: 160 });
    const licenseNumber = isReporter ? undefined : v.license(b.licenseNumber);
    const species = isReporter
      ? []
      : v.enumList(b.species, 'species', SPECIES, { required: true, label: 'animals you can handle' });
    const serviceRadiusKm = isReporter
      ? 25
      : v.num(b.serviceRadiusKm, 'serviceRadiusKm', { min: 1, max: 500, label: 'Travel distance' }) ?? 25;
    const loc = isReporter ? null : v.latlng(b.lat, b.lng, { required: false });
    v.done();

    if (await User.exists({ email })) throw conflict('An account with this email already exists', 'EMAIL_TAKEN');

    const user = new User({
      name,
      email,
      passwordHash: await bcrypt.hash(password, 10),
      role,
      phone,
      organization,
      licenseNumber,
      verified: isReporter,
      species,
      serviceRadiusKm,
    });
    if (loc) {
      user.location = toPoint(loc.lat, loc.lng);
      user.locationUpdatedAt = new Date();
    }

    await user.save();
    res.status(201).json({ token: signToken(user), user: user.toSafeJSON() });
  })
);

router.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const v = new Validator();
    const email = v.email(req.body?.email);
    const password = req.body?.password;
    if (typeof password !== 'string' || password === '') v.fail('password', 'Password is required');
    v.done();

    const user = await User.findOne({ email }).select('+passwordHash');
    const ok = user && (await bcrypt.compare(password, user.passwordHash));
    // Same message either way so the response does not reveal which emails exist.
    if (!ok) throw unauthorized('Incorrect email or password');
    res.json({ token: signToken(user), user: user.toSafeJSON() });
  })
);

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $set: { lastActiveAt: new Date() } }).catch(() => {});
  res.json({ user: req.user.toSafeJSON() });
}));

// Personal impact scoped strictly to the signed-in user's role & activity.
router.get(
  '/impact',
  requireAuth,
  asyncHandler(async (req, res) => {
    const u = req.user;
    if (u.role === 'reporter') {
      const [impact, recentReports] = await Promise.all([
        aggregateImpact({ reporterUser: u._id }),
        Incident.find({ reporterUser: u._id })
          .select('trackingCode species status outcome triage.severity triage.suspectedSpecies address createdAt')
          .sort({ createdAt: -1 })
          .limit(15)
          .lean(),
      ]);
      return res.json({ scope: 'reporter', ...impact, recentReports });
    }

    if (u.role === 'rescuer' || u.role === 'vet') {
      const impact = await aggregateImpact({ assignedTo: u._id });
      return res.json({ scope: 'responder', ...impact, stats: u.stats });
    }

    const [impact, counts] = await Promise.all([aggregateImpact(), getResponderCounts()]);
    return res.json({ scope: 'admin', ...impact, ...counts });
  })
);

// Responders keep their availability, location and capabilities current here.
router.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const b = req.body || {};
    const u = req.user;
    const v = new Validator();

    const available = v.bool(b.available, 'available');
    const phone = v.phone(b.phone, 'phone');
    const organization = v.str(b.organization, 'organization', { label: 'Organisation', max: 160 });
    const species = v.enumList(b.species, 'species', SPECIES, { label: 'animals you can handle' });
    const radius = v.num(b.serviceRadiusKm, 'serviceRadiusKm', { min: 1, max: 500, label: 'Travel distance' });
    const loc = v.latlng(b.lat, b.lng, { required: false });
    let scheduleUpdate;
    if (b.schedule && typeof b.schedule === 'object') {
      const enabled = v.bool(b.schedule.enabled, 'schedule.enabled');
      const startHour = v.num(b.schedule.startHour, 'schedule.startHour', { int: true, min: 0, max: 23, label: 'Start hour' });
      const endHour = v.num(b.schedule.endHour, 'schedule.endHour', { int: true, min: 0, max: 23, label: 'End hour' });
      const allowCriticalOverride = v.bool(b.schedule.allowCriticalOverride, 'schedule.allowCriticalOverride');
      scheduleUpdate = { enabled, startHour, endHour, allowCriticalOverride };
    }
    v.done();

    if (available !== undefined) u.available = available;
    if (phone !== undefined) u.phone = phone;
    if (organization !== undefined) u.organization = organization;
    if (species) u.species = species;
    if (radius !== undefined) u.serviceRadiusKm = radius;
    if (scheduleUpdate) {
      u.schedule = {
        enabled: scheduleUpdate.enabled ?? u.schedule?.enabled ?? false,
        startHour: scheduleUpdate.startHour ?? u.schedule?.startHour ?? 7,
        endHour: scheduleUpdate.endHour ?? u.schedule?.endHour ?? 21,
        allowCriticalOverride:
          scheduleUpdate.allowCriticalOverride ?? u.schedule?.allowCriticalOverride ?? true,
      };
    }
    if (loc) {
      u.location = toPoint(loc.lat, loc.lng);
      u.locationUpdatedAt = new Date();
    }
    u.lastActiveAt = new Date();

    await u.save();
    res.json({ user: u.toSafeJSON() });
  })
);

// Register or refresh an FCM device token for push alerts.
router.post(
  '/me/fcm-token',
  requireAuth,
  asyncHandler(async (req, res) => {
    const v = new Validator();
    const token = v.str(req.body?.token, 'token', { required: true, min: 20, max: 500, label: 'Push token' });
    const deviceLabel = v.str(req.body?.deviceLabel, 'deviceLabel', { max: 80, label: 'Device label' });
    v.done();

    const u = req.user;
    const remaining = (u.fcmTokens || []).filter((t) => t.token !== token);
    u.fcmTokens = [{ token, deviceLabel, updatedAt: new Date() }, ...remaining].slice(0, 10);
    await u.save();

    res.json({ ok: true, pushDeviceCount: u.fcmTokens.length });
  })
);

router.delete(
  '/me/fcm-token',
  requireAuth,
  asyncHandler(async (req, res) => {
    const v = new Validator();
    const token = v.str(req.body?.token, 'token', { max: 500, label: 'Push token' });
    v.done();

    const u = req.user;
    u.fcmTokens = token ? (u.fcmTokens || []).filter((t) => t.token !== token) : [];
    await u.save();

    res.json({ ok: true, pushDeviceCount: u.fcmTokens.length });
  })
);

router.post(
  '/me/test-push',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await sendTestPush(req.user);
    res.json(result);
  })
);

export default router;
