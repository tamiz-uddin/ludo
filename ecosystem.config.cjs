/** PM2 settings for a server. See "Deploying to a server with PM2" in README.md. */
module.exports = {
  apps: [
    {
      name: 'ludo',
      cwd: `${__dirname}/apps/web`,
      // PM2 starts Node directly, because Node runs the TypeScript server without a build step.
      script: 'node',
      args: 'server/index.ts',
      interpreter: 'none',
      // Rooms live in this process's memory, so there can only be one.
      exec_mode: 'fork',
      instances: 1,
      // Wait longer after each crash, instead of restarting in a tight loop.
      exp_backoff_restart_delay: 200,
      time: true,
      env: {
        NODE_ENV: 'production',
        PORT: '3007',
        // Only Nginx, on this same server, can reach the app.
        HOST: '127.0.0.1',
        TRUST_PROXY: '1',
      },
    },
  ],
};
