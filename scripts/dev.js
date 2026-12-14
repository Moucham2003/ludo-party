// Runs the API server and the Vite dev server together: `npm run dev`
import { spawn } from 'node:child_process';

const run = (name, args, cwd) => {
  const p = spawn('npm', args, { cwd, stdio: 'inherit', shell: true });
  p.on('exit', (code) => {
    console.log(`[${name}] exited with ${code}`);
    process.exit(code ?? 0);
  });
  return p;
};
const procs = [run('server', ['run', 'dev'], 'server'), run('client', ['run', 'dev', '--', '--host'], 'client')];
process.on('SIGINT', () => procs.forEach((p) => p.kill()));
