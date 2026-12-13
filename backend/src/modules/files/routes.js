const express = require('express');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { z } = require('zod');
const { validate } = require('../../middlewares/validate');
const { verifyToken } = require('../../lib/jwt');
const { AppError } = require('../../lib/errors');
const { Client } = require('minio');

const UPLOAD_DIR = path.join(__dirname, '..', '..', '..', 'var', 'uploads');
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = { 'image/jpeg': 'jpg', 'image/png': 'png' };

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/** 对象存储（MinIO / S3 兼容）：配置了 MINIO_ENDPOINT 就走对象存储，否则回落本地磁盘 */
const MINIO = {
  endPoint: process.env.MINIO_ENDPOINT || '',
  port: Number(process.env.MINIO_PORT || 9000),
  useSSL: process.env.MINIO_USE_SSL === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY || '',
  secretKey: process.env.MINIO_SECRET_KEY || '',
  bucket: process.env.MINIO_BUCKET || 'zhiyue',
  publicBase: process.env.MINIO_PUBLIC_BASE || '',
};
let minioClient = null;
function getMinio() {
  if (!MINIO.endPoint) return null;
  if (!minioClient) {
    minioClient = new Client({
      endPoint: MINIO.endPoint,
      port: MINIO.port,
      useSSL: MINIO.useSSL,
      accessKey: MINIO.accessKey,
      secretKey: MINIO.secretKey,
    });
  }
  return minioClient;
}
function publicUrl(key) {
  return `${MINIO.publicBase.replace(/\/$/, '')}/${MINIO.bucket}/${key}`;
}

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

      const client = getMinio();
      if (client) {
        try {
          await client.putObject(MINIO.bucket, key, buffer, buffer.length, { 'Content-Type': content_type });
          return res.status(201).json({
            data: { key, url: publicUrl(key), size: buffer.length, storage: 'minio' },
            request_id: req.id,
          });
        } catch (err) {
          req.log && req.log.warn({ err: err.message }, 'minio upload failed, fallback to local');
        }
      }

      await fsp.writeFile(path.join(UPLOAD_DIR, key), buffer);
      res.status(201).json({
        data: { key, url: `/api/v1/files/${key}`, size: buffer.length, storage: 'local' },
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
    const client = getMinio();
    if (client && MINIO.publicBase) {
      return res.redirect(302, publicUrl(key));
    }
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
