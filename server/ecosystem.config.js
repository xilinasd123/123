module.exports = {
  apps: [
    {
      name: "live-h5-server",
      script: "server.js",
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "300M",
      out_file: "../logs/out.log",
      error_file: "../logs/error.log",
      merge_logs: true,
      env: {
        NODE_ENV: "development"
      },
      env_production: {
        NODE_ENV: "production"
      }
    }
  ]
};
