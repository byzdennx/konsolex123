module.exports = {
  apps: [
    {
      name: 'myexam-server',
      script: 'server.ts',
      interpreter: 'node',
      instances: 1, // SQLite WAL paling optimal dengan 1 instance writer
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000,
        DATABASE_PATH: './data/myexam.db',
      },
      error_file: './logs/myexam-err.log',
      out_file: './logs/myexam-out.log',
      merge_logs: true,
      time: true,
    },
  ],
};
