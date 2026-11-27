import {mkdirSync} from 'node:fs';
if(Number(process.versions.node.split('.')[0])<24) throw new Error('Node.js 24 LTS or later is required.');
mkdirSync('data',{recursive:true,mode:0o700});
console.log('Ready. Run npm start and open http://127.0.0.1:3000.');
