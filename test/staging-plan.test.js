import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStagingPlan} from '../scripts/staging-plan.js';
const input=()=>({staging_origin:'https://stage.example.com',production_origin:'https://example.com',pages:[{name:'home',path:'/'}]});
test('staging plans distinguish production, bound coverage and deterministically identify the reviewed config',()=>{
 const p=parseStagingPlan(input());assert.equal(p.pages[0].url,'https://stage.example.com/');assert.equal(p.sha256,parseStagingPlan(input()).sha256);assert.equal(p.max_diff_pixel_ratio,0.001);
 assert.throws(()=>parseStagingPlan({...input(),staging_origin:'https://example.com'}),/different/);
 assert.throws(()=>parseStagingPlan({...input(),staging_origin:'http://stage.example.com'}),/HTTPS/);
 assert.throws(()=>parseStagingPlan({...input(),staging_origin:'https://user:pass@stage.example.com'}),/credentials/);
 assert.throws(()=>parseStagingPlan({...input(),pages:[...input().pages,...input().pages]}),/unique/);
 assert.throws(()=>parseStagingPlan({...input(),max_diff_pixel_ratio:0.9}));
});
test('staging paths reject external navigation, private admin URLs and URL credentials/actions',()=>{
 for(const path of ['//attacker.example/','/\\attacker.example/','/wp-admin/','/%77p-login.php','/?auth=secret','/?add-to-cart=4','/#token'])assert.throws(()=>parseStagingPlan({...input(),pages:[{name:'test',path}]}));
 assert.equal(parseStagingPlan({...input(),staging_origin:'http://127.0.0.1:3100'}).pages[0].url,'http://127.0.0.1:3100/');
});
