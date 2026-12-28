import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCloudUrl} from '../scripts/build-config.mjs';
test('compilação privada: só endereço HTTPS válido, sem credenciais, query ou domínio do jogo',()=>{
 assert.equal(normalizeCloudUrl('https://track.example.invalid/'),'https://track.example.invalid/api/v1');
 assert.equal(normalizeCloudUrl('https://track.example.invalid/api/v1'),'https://track.example.invalid/api/v1');
 assert.equal(normalizeCloudUrl(''),'');
 for(const url of ['http://track.example.invalid','https://user:pass@track.example.invalid','https://track.example.invalid/?token=test','https://track.example.invalid/path','https://s123-pt.ikariam.gameforge.com','https://track.example.invalid#secret','https://track.example.invalid:9999'])assert.throws(()=>normalizeCloudUrl(url));
});
