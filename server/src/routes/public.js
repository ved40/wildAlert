import { Router } from 'express';
import { config } from '../config.js';
import { aggregateImpact, getResponderCounts } from '../services/impact.js';
import { getPublicHelplines } from '../services/helplines.js';
import { Validator } from '../utils/validate.js';

const router = Router();

/**
 * Anonymous, aggregate-only numbers for API consumers & DB integration tests.
 * Never returns names, contact details or coordinates.
 */
router.get('/impact', async (_req, res, next) => {
  try {
    const [impact, counts] = await Promise.all([aggregateImpact(), getResponderCounts()]);
    res.json({ ...impact, ...counts });
  } catch (err) {
    next(err);
  }
});

/** Regional helplines marked verified in server config / admin screen. */
router.get('/helplines', async (req, res, next) => {
  try {
    const v = new Validator();
    const loc = v.latlng(req.query.lat, req.query.lng, { required: false });
    v.done();
    const helplines = await getPublicHelplines(loc || {});
    res.json({ helplines });
  } catch (err) {
    next(err);
  }
});

/** Public Firebase Web App config used by the PWA client to subscribe for FCM alerts. */
router.get('/push-config', (_req, res) => {
  const { serviceAccount, webConfig, vapidKey } = config.notify.fcm;
  const configured = Boolean(
    serviceAccount &&
      webConfig.apiKey &&
      webConfig.projectId &&
      webConfig.messagingSenderId &&
      webConfig.appId &&
      vapidKey
  );
  res.json({
    configured,
    firebaseConfig: configured ? webConfig : null,
    vapidKey: configured ? vapidKey : null,
  });
});

export default router;
