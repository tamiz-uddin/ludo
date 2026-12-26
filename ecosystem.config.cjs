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
      // Restart if it grows past this; rooms are small, so this means a leak.
      max_memory_restart: '512M',
      // On stop/restart PM2 sends SIGTERM and waits this long before SIGKILL.
      // It must be longer than DRAIN_MS (30s by default) so games can drain.
      kill_timeout: 45_000,
      time: true,
      // Log rotation is a separate PM2 module, installed once on the server:
      //   pm2 install pm2-logrotate
      //   pm2 set pm2-logrotate:max_size 10M
      //   pm2 set pm2-logrotate:retain 14
      env: {
        NODE_ENV: 'production',
        PORT: '3007',
        // Only Nginx, on this same server, can reach the app.
        HOST: '127.0.0.1',
        TRUST_PROXY: '1',
        // Leaderboard outside the checkout, so updating the code cannot lose it.
        // Create it once, owned by the user PM2 runs as:
        //   sudo mkdir -p /var/lib/ludo
        //   sudo chown "$USER" /var/lib/ludo
        DATA_FILE: '/var/lib/ludo/ludo.db',
        // Also set LEADERBOARD_SECRET here (a long random value, kept stable)
        // and NEXT_PUBLIC_SITE_URL at build time. See apps/web/.env.example.
      },
    },
  ],
};
