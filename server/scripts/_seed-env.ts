// Loaded first by seed-demo-projects.ts: this process marks projects itself, so it must not take jobs from the
// shared queue (the live API does that) and must not send real email.
process.env.WORKER_IN_PROCESS = 'false';
process.env.SMTP_HOST = '';
process.env.KEEPALIVE_MINUTES = '0';
