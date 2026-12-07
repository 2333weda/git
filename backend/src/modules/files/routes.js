const express = require('express');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { z } = require('zod');
const { validate } = require('../../middlewares/validate');
const { verifyToken } = require('../../lib/jwt');
const { AppError } = require('../../lib/errors');

const UPLOAD_DIR = path.join(__dirname, '..', '..', '..', 'var', 'uploads');
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = { 'image/jpeg': 'jpg', 'image/png': 'png' };

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const router = express.Router();

/** 文件鉴权：支持 Authorization 头或 ?token=，便于 <img> 直接展示 */
function fileAuth(req, _res, next) {
  const header = req.get('Authorization') || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : '';
  const token = bearer || req.query.token;
  if (!token) return next(new AppError('UNAUTHENTICATED'));
  try {
    req.user = verifyToken(token);
    return next();
  } catch {
    return next(new AppError('UNAUTHENTICATED'));
  }
}

/** 上传：小程序把图片读成 base64 后提交（避免 multipart 解析） */
router.post(
  '/upload',
  fileAuth,
  validate(
    z.object({
      content_type: z.enum(['image/jpeg', 'image/png']),
      base64: z.string().min(16),
    }),
  ),
  async (req, res, next) => {
    try {
      const { content_type, base64 } = req.validated;
      const buffer = Buffer.from(base64, 'base64');
      if (!buffer.length) throw AppError.validation([{ path: 'base64', message: '文件内容为空' }]);
      if (buffer.length > MAX_BYTES) throw AppError.validation([{ path: 'base64', message: '图片不能超过 5MB' }]);
      const ext = ALLOWED[content_type];
      const key = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
      await fsp.writeFile(path.join(UPLOAD_DIR, key), buffer);
      res.status(201).json({
        data: { key, url: `/api/v1/files/${key}`, size: buffer.length },
        request_id: req.id,
      });
    } catch (err) {
      next(err);
    }
  },
);

/** 读取文件 */
router.get('/:key', fileAuth, async (req, res, next) => {
  try {
    const key = path.basename(String(req.params.key));
    const filePath = path.join(UPLOAD_DIR, key);
    if (!fs.existsSync(filePath)) throw AppError.notFound('文件');
    const ext = path.extname(key).slice(1);
    const type = Object.entries(ALLOWED).find(([, e]) => e === ext);
    res.setHeader('Content-Type', type ? type[0] : 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
