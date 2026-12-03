// Starts the API and the web app together; Ctrl + C stops both cleanly.
import { spawn } from 'node:child_process';

// `npm run dev` uses the built-in local database; `npm run dev:neon` uses DATABASE_URL from apps/api/.env.
const apiScript = process.argv.includes('--neon') ? 'dev' : 'dev:local';

const procs = [
  ['api', ['run', apiScript, '-w', '@renewly/api']],
  ['web', ['run', 'dev', '-w', '@renewly/web']],
].map(([name, args]) => {
  const child = spawn('npm', args, { stdio: 'inherit', detached: process.platform !== 'win32' });
  child.on('exit', (code) => {
    if (!stopping && code !== 0) {
      console.error(`\n${name} stopped unexpectedly (exit ${code}). Stopping the other one too.`);
      stop();
    }
  });
  return child;
});

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of procs) {
    try {
      // Signal the whole process group so tsx/vite children stop too.
      process.kill(process.platform === 'win32' ? child.pid : -child.pid, 'SIGTERM');
    } catch {
      /* already stopped */
    }
  }
  setTimeout(() => process.exit(0), 1500);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
