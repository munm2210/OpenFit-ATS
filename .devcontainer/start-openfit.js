import {spawn} from 'node:child_process';
import {closeSync, mkdirSync, openSync} from 'node:fs';

mkdirSync('data', {recursive: true});
const log = openSync('data/codespaces.log', 'a');
try {
  const server = spawn(process.execPath, ['--env-file-if-exists=.env', 'src/server.js'], {
    detached: true,
    stdio: ['ignore', log, log],
    env: {...process.env, PORT: '3000', LISTEN_HOST: '0.0.0.0'}
  });
  server.unref();
} finally {
  closeSync(log);
}
