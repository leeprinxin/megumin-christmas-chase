import test from 'node:test';
import assert from 'node:assert/strict';
import { BONES, COVER_BONES, SkeletalCharacter, CoverCharacter } from '../src/rig.js';

test('七根骨骼的父子關係與網格權重正確', () => {
  const rig=new SkeletalCharacter({width:720,height:772});
  assert.equal(BONES.length,7);
  assert.equal(rig.vertices.length,315);
  assert.equal(rig.triangles.length,560);
  BONES.forEach((bone,i)=>assert.ok(bone.parent<i));
  for(const vertex of rig.vertices){
    assert.ok(vertex.weights.every(weight=>weight>=0 && Number.isFinite(weight)));
    assert.ok(Math.abs(vertex.weights.reduce((a,b)=>a+b,0)-1)<1e-10);
  }
});
test('待機、行走、掙扎和捕獲姿勢都能正確變形', () => {
  const rig=new SkeletalCharacter({width:720,height:772});
  const poses=[];
  for(const state of ['intro','roam','tug','secure','won']){
    rig.pose(1.7,state,.7,.4);
    poses.push(rig.vertices.map(v=>[v.dx,v.dy]));
    for(const v of rig.vertices){assert.ok(Number.isFinite(v.dx));assert.ok(Number.isFinite(v.dy));assert.ok(Math.hypot(v.dx-v.x,v.dy-v.y)<100);}
  }
  assert.notDeepEqual(poses[0],poses[1]);
  assert.notDeepEqual(poses[1],poses[2]);
});
test('封面五根骨骼權重正規化且能隨時間與視線變形', () => {
  const cover=new CoverCharacter({width:560,height:840});
  assert.equal(COVER_BONES.length,5);
  assert.equal(cover.vertices.length,651);
  COVER_BONES.forEach((bone,i)=>assert.ok(bone.parent<i));
  for(const v of cover.vertices){
    assert.ok(v.weights.every(w=>w>=0 && Number.isFinite(w)));
    assert.ok(Math.abs(v.weights.reduce((a,b)=>a+b,0)-1)<1e-10);
  }
  cover.pose(0.4,-0.5);
  const a=cover.vertices.map(v=>[v.dx,v.dy]);
  cover.pose(1.6,0.5);
  const b=cover.vertices.map(v=>[v.dx,v.dy]);
  for(const v of cover.vertices){assert.ok(Number.isFinite(v.dx));assert.ok(Number.isFinite(v.dy));}
  assert.notDeepEqual(a,b);
});
test('結局插圖骨骼只動角色，背景保持不動', async () => {
  const { ENDING_RIGS, EndingCharacter } = await import('../src/rig.js');
  for (const key of ['won', 'lost']) {
    const rig = ENDING_RIGS[key];
    const ending = new EndingCharacter({ width: 768, height: 1152 }, rig);
    rig.bones.forEach((bone, i) => assert.ok(bone.parent < i));
    const before = [];
    for (const t of [.3, 1.1, 2.6]) {
      ending.pose(t);
      before.push(ending.vertices.map(v => [v.dx, v.dy]));
      for (const v of ending.vertices) {
        assert.ok(Math.abs(v.weights.reduce((a, b) => a + b, 0) - 1) < 1e-10);
        assert.ok(Number.isFinite(v.dx) && Number.isFinite(v.dy));
        assert.ok(Math.hypot(v.dx - v.x, v.dy - v.y) < 30);
      }
      // Bottom-right corner is room, far from the character: it never moves.
      const corner = ending.vertices.at(-1);
      assert.ok(Math.hypot(corner.dx - corner.x, corner.dy - corner.y) < 1e-6);
    }
    assert.notDeepEqual(before[0], before[1]);
    ending.pose(1.1, true);
    assert.ok(ending.vertices.every(v => Math.hypot(v.dx - v.x, v.dy - v.y) < 1e-9));
  }
});
