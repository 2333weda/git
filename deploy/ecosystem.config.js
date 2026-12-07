module.exports = {
  apps: [
    {
      name: 'zhiyue-api',
      script: 'src/server.js',
      cwd: '/opt/zhiyue/backend',
      instances: 1,
      autorestart: true,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
      out_file: '/var/log/zhiyue/api-out.log',
      error_file: '/var/log/zhiyue/api-err.log',
    },
  ],
};
