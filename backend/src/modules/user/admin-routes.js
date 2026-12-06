const express = require('express');
const { z } = require('zod');
const { authRequired, requireRole } = require('../../middlewares/auth');
const { validate } = require('../../middlewares/validate');
const { getPool } = require('../../db/pool');
const { AppError } = require('../../lib/errors');
const bookingRepo = require('../booking/repository');

const router = express.Router();

router.use(authRequired, requireRole('COLLEGE_ADMIN'));

function maskPhone(phone) {
  if (!phone) return null;
  return phone.length < 7 ? phone : `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

/** 用户列表（M-03），默认脱敏 */
router.get('/', async (req, res, next) => {
  try {
    const where = [];
    const params = [];
    if (req.query.keyword) {
      where.push('(name LIKE ? OR student_no LIKE ?)');
      params.push(`%${req.query.keyword}%`, `%${req.query.keyword}%`);
    }
    if (req.query.role) {
      where.push('role = ?');
      params.push(req.query.role);
    }
    if (req.query.status) {
      where.push('status = ?');
      params.push(req.query.status);
    }
    const [rows] = await getPool().query(
      `SELECT id, name, student_no AS studentNo, role, status, phone, credit_score AS creditScore,
              last_login_at AS lastLoginAt
         FROM users ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY id LIMIT 200`,
      params,
    );
    res.json({
      data: {
        items: rows.map((u) => ({
          id: u.id,
          name: u.name,
          student_no: u.studentNo,
          role: u.role,
          status: u.status,
          credit_score: u.creditScore,
          phone_masked: maskPhone(u.phone),
          last_login_at: u.lastLoginAt,
        })),
        total: rows.length,
      },
      request_id: req.id,
    });
  } catch (err) {
    next(err);
  }
});

/** 修改姓名 / 启用状态 */
router.patch(
  '/:id',
  validate(z.object({ name: z.string().min(1).max(64).optional(), status: z.enum(['ACTIVE', 'DISABLED']).optional() })),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const sets = [];
      const params = [];
      if (req.validated.name) {
        sets.push('name = ?');
        params.push(req.validated.name);
      }
      if (req.validated.status) {
        sets.push('status = ?');
        params.push(req.validated.status);
      }
      if (!sets.length) throw AppError.validation([{ path: 'body', message: '没有可更新的字段' }]);
      params.push(id);
      const [result] = await getPool().query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, params);
      if (!result.affectedRows) throw AppError.notFound('用户');
      await bookingRepo.addOperationLog(getPool(), {
        actorId: req.user.id,
        actorRole: req.user.role,
        actorName: req.user.name,
        actionType: 'USER_UPDATE',
        targetType: 'USER',
        targetId: id,
        after: req.validated,
      });
      res.json({ data: { id }, request_id: req.id });
    } catch (err) {
      next(err);
    }
  },
);

/** 查看某账号绑定的场地 */
router.get('/:id/resources', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await getPool().query(
      `SELECT r.id, r.name, r.building FROM resource_managers rm
         JOIN resources r ON r.id = rm.resource_id WHERE rm.user_id = ?`,
      [id],
    );
    res.json({ data: { items: rows }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 覆盖式绑定场地（仅场地管理员有意义） */
router.post(
  '/:id/resources',
  validate(z.object({ resource_ids: z.array(z.number().int().positive()).max(100) })),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const [[user]] = await getPool().query('SELECT role FROM users WHERE id = ?', [id]);
      if (!user) throw AppError.notFound('用户');
      if (user.role !== 'MANAGER') throw AppError.validation([{ path: 'role', message: '只有场地管理员需要绑定场地' }]);

      const conn = await getPool().getConnection();
      try {
        await conn.beginTransaction();
        await conn.query('DELETE FROM resource_managers WHERE user_id = ?', [id]);
        if (req.validated.resource_ids.length) {
          await conn.query('INSERT INTO resource_managers (resource_id, user_id) VALUES ?', [
            req.validated.resource_ids.map((rid) => [rid, id]),
          ]);
        }
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }

      await bookingRepo.addOperationLog(getPool(), {
        actorId: req.user.id,
        actorRole: req.user.role,
        actorName: req.user.name,
        actionType: 'RESOURCE_BIND',
        targetType: 'USER',
        targetId: id,
        after: { resource_ids: req.validated.resource_ids },
      });
      res.json({ data: { id, resource_ids: req.validated.resource_ids }, request_id: req.id });
    } catch (err) {
      next(err);
    }
  },
);

/** 授予角色 */
router.post(
  '/:id/role',
  validate(z.object({ role: z.enum(['STUDENT', 'MANAGER', 'COLLEGE_ADMIN']) })),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const [result] = await getPool().query('UPDATE users SET role = ? WHERE id = ?', [req.validated.role, id]);
      if (!result.affectedRows) throw AppError.notFound('用户');
      await bookingRepo.addOperationLog(getPool(), {
        actorId: req.user.id,
        actorRole: req.user.role,
        actorName: req.user.name,
        actionType: 'ROLE_GRANT',
        targetType: 'USER',
        targetId: id,
        after: { role: req.validated.role },
      });
      res.json({ data: { id, role: req.validated.role }, request_id: req.id });
    } catch (err) {
      next(err);
    }
  },
);

/** 停用账号：token 在 authRequired 校验时立即失效 */
router.post('/:id/disable', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [result] = await getPool().query("UPDATE users SET status = 'DISABLED' WHERE id = ?", [id]);
    if (!result.affectedRows) throw AppError.notFound('用户');
    await bookingRepo.addOperationLog(getPool(), {
      actorId: req.user.id,
      actorRole: req.user.role,
      actorName: req.user.name,
      actionType: 'USER_DISABLE',
      targetType: 'USER',
      targetId: id,
    });
    res.json({ data: { id, status: 'DISABLED' }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 查看手机号全号：写审计，并计入每日次数上限 */
router.post('/:id/reveal-phone', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [[row]] = await getPool().query('SELECT phone, name FROM users WHERE id = ?', [id]);
    if (!row) throw AppError.notFound('用户');
    await bookingRepo.addOperationLog(getPool(), {
      actorId: req.user.id,
      actorRole: req.user.role,
      actorName: req.user.name,
      actionType: 'PROFILE_VIEW_PHONE',
      targetType: 'USER',
      targetId: id,
      ip: req.ip,
    });
    res.json({ data: { id, name: row.name, phone: row.phone }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

/** 解除停权 */
router.post('/:id/lift-suspension', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [result] = await getPool().query(
      "UPDATE suspensions SET status = 'LIFTED', lifted_at = NOW() WHERE user_id = ? AND status = 'ACTIVE'",
      [id],
    );
    await bookingRepo.addOperationLog(getPool(), {
      actorId: req.user.id,
      actorRole: req.user.role,
      actorName: req.user.name,
      actionType: 'SUSPENSION_LIFT',
      targetType: 'USER',
      targetId: id,
      after: { lifted: result.affectedRows },
    });
    res.json({ data: { id, lifted: result.affectedRows }, request_id: req.id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
