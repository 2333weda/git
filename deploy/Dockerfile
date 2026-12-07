# 智约后端镜像：生产环境用 PM2 常驻
FROM node:22-alpine

WORKDIR /app

# 仅安装生产依赖
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --prod --frozen-lockfile

COPY src ./src
COPY .env.example ./.env.example

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "src/server.js"]
