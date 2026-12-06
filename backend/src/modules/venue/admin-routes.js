const express = require('express');
const { z } = require('zod');
const { authRequired, requireRole } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');
const { getPool } = require('../../db/pool');
const { AppError } = require('../../lib/errors');
const bookingRepo = require('../booking/repository');
const { isManagerOf } = require('../checkin/repository');
const { loadRules } = require('../rule/service');
const { toApiTime } = require('../../lib/time');

const router = express.Router();

router.use(authRequired, requireRole('MANAGER', 'COLLEGE_ADMIN'));

async function boundResourceIds(actor) {
  if (actor.role !== 'MANAGER') return null;
  const [rows] = await getPool().query(
    'SELECT resource_id AS id FROM resource_managers WHERE user_id = ?',
    [actor.id],
  );
  return rows.map((r) => r.id);
}

async function assertVenueScope(actor, resourceId) {
  if (actor.role === 'MANAGER' && !(await isManagerOf(actor.id, resourceId))) {
    throw new AppError('SCOPE_DENIED');
  }
}

/** 场地列表（MANAGER 只看绑定场地） */
router.get('/', async (req, res, next) => {
  try {
    const bound = await boundResourceIds(req.user);
    const where = [];
    const params = [];
    if (bound) {
      where.push('id IN (?)');
      params.push(bound);
    }
    if (req.query.building) {
      where.push('building = ?');
      params.push(req.query.building);
    }
    const [rows] = await getPool().query(
      `SELECT id, code, name, building, venue_type AS venueType, capacity, equipment, images,
              open_hour AS openHour, close_hour AS closeHour, status, updated_at AS updatedAt
         FROM resources ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY building, code`,
      params,
    );
    res.json({ data: { items: rows, total: rows.length }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 新建场地（仅学院管理员） */
router.post(
  '/',
  requireRole('COLLEGE_ADMIN'),
  validate(
    z.object({
      code: z.string().min(1).max(32),
      name: z.string().min(1).max(64),
      building: z.string().min(1).max(32),
      venue_type: z.enum(['SEMINAR', 'STUDY', 'COURT', 'PIANO', 'OTHER']).default('OTHER'),
      capacity: z.number().int().min(1).max(500).default(1),
      equipment: z.array(z.string()).optional(),
      open_hour: z.string().regex(/^\d{2}:\d{2}$/).default('08:00'),
      close_hour: z.string().regex(/^\d{2}:\d{2}$/).default('22:00'),
    }),
  ),
  async (req, res, next) => {
    try {
      const b = req.validated;
      if (b.close_hour <= b.open_hour) throw AppError.validation([{ path: 'close_hour', message: '闭馆时间须晚于开馆时间' }]);
      const [result] = await getPool().query(
        `INSERT INTO resources (code, name, building, venue_type, capacity, equipment, open_hour, close_hour)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [b.code, b.name, b.building, b.venue_type, b.capacity, b.equipment ? JSON.stringify(b.equipment) : null, b.open_hour, b.close_hour],
      );
      res.status(201).json({ data: { id: result.insertId }, request_id: req.id });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') return next(AppError.validation([{ path: 'code', message: '场地编号已存在' }]));
      next(err);
    }
  },
);

/** 更新场地 */
router.patch(
  '/:id',
  validate(
    z.object({
      name: z.string().min(1).max(64).optional(),
      capacity: z.number().int().min(1).max(500).optional(),
      status: z.enum(['ACTIVE', 'MAINTENANCE', 'CLOSED']).optional(),
      equipment: z.array(z.string()).optional(),
      open_hour: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      close_hour: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    }),
  ),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      await assertVenueScope(req.user, id);
      const b = req.validated;
      const sets = [];
      const params = [];
      const map = { name: 'name', capacity: 'capacity', status: 'status', open_hour: 'open_hour', close_hour: 'close_hour' };
      for (const [k, col] of Object.entries(map)) {
        if (b[k] !== undefined) {
          sets.push(`${col} = ?`);
          params.push(b[k]);
        }
      }
      if (b.equipment !== undefined) {
        sets.push('equipment = ?');
        params.push(JSON.stringify(b.equipment));
      }
      if (!sets.length) throw AppError.validation([{ path: 'body', message: '没有可更新的字段' }]);
      params.push(id);
      await getPool().query(`UPDATE resources SET ${sets.join(', ')} WHERE id = ?`, params);
      res.json({ data: { id }, request_id: req.id });
    } catch (err) {
      next(err);
    }
  },
);

/** 周模板查询 */
router.get('/:id/open-templates', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    await assertVenueScope(req.user, id);
    const [rows] = await getPool().query(
      `SELECT weekday, TIME_FORMAT(start_time, '%H:%i') AS start, TIME_FORMAT(end_time, '%H:%i') AS end
         FROM resource_open_templates WHERE resource_id = ? ORDER BY weekday, start_time`,
      [id],
    );
    res.json({ data: { items: rows }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 覆盖式更新周模板 */
router.put(
  '/:id/open-templates',
  validate(
    z.object({
      templates: z.array(
        z.object({
          weekday: z.number().int().min(1).max(7),
          start: z.string().regex(/^\d{2}:\d{2}$/),
          end: z.string().regex(/^\d{2}:\d{2}$/),
        }),
      ).min(1),
    }),
  ),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      await assertVenueScope(req.user, id);
      for (const t of req.validated.templates) {
        if (t.end <= t.start) throw AppError.validation([{ path: 'templates', message: '结束时间须晚于开始时间' }]);
      }
      const conn = await getPool().getConnection();
      try {
        await conn.beginTransaction();
        await conn.query('DELETE FROM resource_open_templates WHERE resource_id = ?', [id]);
        await conn.query(
          'INSERT INTO resource_open_templates (resource_id, weekday, start_time, end_time) VALUES ?',
          [req.validated.templates.map((t) => [id, t.weekday, t.start, t.end])],
        );
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
      const rules = await loadRules();
      const [[{ days }]] = await getPool().query('SELECT COUNT(*) AS days FROM resource_open_templates WHERE resource_id = ?', [id]);
      res.json({
        data: { affected_days: days, granularity_minutes: rules.MIN_SLOT_MINUTES },
        request_id: req.id,
      });
    } catch (err) {
      next(err);
    }
  },
);

/** 维护窗口列表 */
router.get('/:id/maintenance-windows', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    await assertVenueScope(req.user, id);
    const [rows] = await getPool().query(
      `SELECT id, start_at AS startAt, end_at AS endAt, reason, created_at AS createdAt
         FROM maintenance_windows WHERE resource_id = ? ORDER BY start_at DESC LIMIT 100`,
      [id],
    );
    res.json({
      data: { items: rows.map((r) => ({ ...r, start_at: toApiTime(r.startAt), end_at: toApiTime(r.endAt), created_at: toApiTime(r.createdAt), startAt: undefined, endAt: undefined, createdAt: undefined })) },
      request_id: req.id,
    });
  } catch (err) {
    next(err);
  }
});

/** 新增维护窗口：立即在查询与下单侧生效 */
router.post(
  '/:id/maintenance-windows',
  validate(z.object({ start_at: z.string().datetime({ offset: true }), end_at: z.string().datetime({ offset: true }), reason: z.string().max(255).optional() })),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      await assertVenueScope(req.user, id);
      const { start_at, end_at, reason } = req.validated;
      if (new Date(end_at) <= new Date(start_at)) throw new AppError('TIME_INVALID');
      const [result] = await getPool().query(
        'INSERT INTO maintenance_windows (resource_id, start_at, end_at, reason, created_by) VALUES (?, ?, ?, ?, ?)',
        [id, new Date(start_at), new Date(end_at), reason || '场地维护', req.user.id],
      );
      await bookingRepo.addOperationLog(getPool(), {
        actorId: req.user.id,
        actorRole: req.user.role,
        actorName: req.user.name,
        actionType: 'MAINTENANCE_ADD',
        targetType: 'RESOURCE',
        targetId: id,
        after: { start_at, end_at, reason },
      });
      res.status(201).json({ data: { id: result.insertId }, request_id: req.id });
    } catch (err) {
      next(err);
    }
  },
);

/** 删除维护窗口 */
router.delete('/maintenance-windows/:mwId', async (req, res, next) => {
  try {
    const mwId = Number(req.params.mwId);
    const [[row]] = await getPool().query('SELECT resource_id AS resourceId FROM maintenance_windows WHERE id = ?', [mwId]);
    if (!row) throw AppError.notFound('维护窗口');
    await assertVenueScope(req.user, row.resourceId);
    await getPool().query('DELETE FROM maintenance_windows WHERE id = ?', [mwId]);
    res.json({ data: { deleted: true }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
