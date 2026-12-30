import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cmac,verifySdm,parseTagKeys} from './sdm.js';
test('AES CMAC RFC 4493 y vector de NXP AN12196',()=>{
  const key=Buffer.from('2b7e151628aed2a6abf7158809cf4f3c','hex');
  assert.equal(cmac(key,Buffer.alloc(0)).toString('hex'),'bb1d6929e95937287fa37d129b756746');
  assert.equal(cmac(key,Buffer.from('6bc1bee22e409f96e93d7e117393172a','hex')).toString('hex'),'070a16b46b4d4144f79bdd9dd04a287c');
  const demo={metaRead:'0'.repeat(32),fileRead:'0'.repeat(32)};
  const picc='EF963FF7828658A599F3041510671E88',mac='94EED9EE65337086',uid='04DE5F1EACC040';
  assert.equal(verifySdm(demo,uid,picc,mac),61);
  assert.equal(verifySdm(demo,uid,picc,'00'+mac.slice(2)),null);
  assert.equal(verifySdm(demo,'04DE5F1EACC041',picc,mac),null);
  assert.throws(()=>parseTagKeys(JSON.stringify({'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa':demo})));
});
