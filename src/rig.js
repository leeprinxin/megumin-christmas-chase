const multiply = (a, b) => [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
const identity = () => [1, 0, 0, 1, 0, 0];
const gaussian = (x, y, cx, cy, sx, sy) => Math.exp(-(((x-cx)/sx)**2 + ((y-cy)/sy)**2) * 2);

// Hierarchical, weighted 2D skinning. Vertices bind in texture coordinates.
// These editable pivots also accompany the layered Cubism authoring assets.
export const BONES = [
  { name: 'body', parent: -1, pivot: [310, 590] },
  { name: 'head', parent: 0, pivot: [448, 376] },
  { name: 'antlers', parent: 1, pivot: [500, 175] },
  { name: 'frontArm', parent: 0, pivot: [398, 452] },
  { name: 'hindLeg', parent: 0, pivot: [228, 530] },
  { name: 'tail', parent: 0, pivot: [171, 421] },
  { name: 'gift', parent: 1, pivot: [570, 350] },
];

export const COVER_BONES = [
  { name: 'body', parent: -1, pivot: [262, 840] },
  { name: 'upper', parent: 0, pivot: [262, 610] },
  { name: 'head', parent: 1, pivot: [258, 432] },
  { name: 'bell', parent: 1, pivot: [247, 420] },
  { name: 'tail', parent: 0, pivot: [380, 695] },
];

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const smoothstep = (start, end, value) => {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
};

// Reference-image coordinates (560x840). The hands rest on the hood ears and
// overlap the antler tips in the flat art, so hands, hood, antlers and face
// must move as one rigid piece. Everything above the shoulders follows the
// head, and the sleeves blend smoothly into the torso, so no layer tears.
export function coverWeights(x, y) {
  const bell = gaussian(x, y, 247, 442, 26, 30) * smoothstep(410, 424, y);
  const tail = smoothstep(354, 390, x) * gaussian(x, y, 410, 706, 44, 53);
  const head = 1 - smoothstep(390, 485, y);
  const upper = 1 - smoothstep(560, 730, y);
  const weights = [0, 0, 0, 0, 0];
  let remaining = 1;
  for (const [index, influence] of [[3, bell], [4, tail], [2, head], [1, upper]]) {
    weights[index] = remaining * influence;
    remaining *= 1 - influence;
  }
  weights[0] = remaining;
  return weights;
}

export class CoverCharacter {
  constructor(image) {
    this.image = image;
    this.vertices = [];
    this.triangles = [];
    this.matrices = COVER_BONES.map(identity);
    this.columns = 20;
    this.rows = 30;
    const sx = image.width / 560;
    const sy = image.height / 840;
    for (let row = 0; row <= this.rows; row++) {
      for (let col = 0; col <= this.columns; col++) {
        const x = col / this.columns * image.width;
        const y = row / this.rows * image.height;
        const weights = coverWeights(x / sx, y / sy);
        this.vertices.push({ x, y, weights, dx: x, dy: y });
      }
    }
    for (let row = 0; row < this.rows; row++) for (let col = 0; col < this.columns; col++) {
      const a = row * (this.columns + 1) + col, b = a + 1, c = a + this.columns + 1, d = c + 1;
      this.triangles.push([a, b, c], [b, d, c]);
    }
  }

  pose(time, gaze = 0, reduced = false) {
    const amount = reduced ? 0 : 1;
    const sx = this.image.width / 560;
    const sy = this.image.height / 840;
    const sway = time * 1.6;
    const look = clamp(gaze, -1, 1) * .03;
    // Follow-through: each bone lags its parent a little, so the sway rolls
    // up from the hips to the head and then into the bell and tail.
    const angles = [
      Math.sin(sway) * .010,
      Math.sin(sway - .5) * .012,
      Math.sin(sway - 1.0) * .020 + look,
      -Math.sin(sway - 1.7) * .10,
      Math.sin(time * 3.4) * .09,
    ];
    const breath = 1 + Math.sin(time * 2.2) * .007 * amount;
    COVER_BONES.forEach((bone, i) => {
      const a = angles[i] * amount, c = Math.cos(a), s = Math.sin(a);
      const k = i === 0 ? breath : 1;
      const px = bone.pivot[0] * sx, py = bone.pivot[1] * sy;
      // Rotation with an optional vertical breathing scale about the pivot.
      const local = [c, s, -s * k, c * k, px - c * px + s * k * py, py - s * px - c * k * py];
      this.matrices[i] = bone.parent < 0 ? local : multiply(this.matrices[bone.parent], local);
    });
    for (const v of this.vertices) {
      v.dx = 0; v.dy = 0;
      v.weights.forEach((weight, i) => {
        const m = this.matrices[i];
        v.dx += (m[0] * v.x + m[2] * v.y + m[4]) * weight;
        v.dy += (m[1] * v.x + m[3] * v.y + m[5]) * weight;
      });
    }
  }

  draw(ctx, x, y, width) {
    const scale = width / this.image.width;
    ctx.save();
    ctx.translate(x - width / 2, y - this.image.height * scale);
    ctx.scale(scale, scale);
    const transform = ctx.getTransform();
    const overlap = .8 / Math.hypot(transform.a, transform.b);
    for (const ids of this.triangles) SkeletalCharacter.prototype.drawTriangle.call(this, ctx, ids.map(i => this.vertices[i]), overlap);
    ctx.restore();
  }
}

export class SkeletalCharacter {
  constructor(image) {
    this.image = image;
    this.vertices = [];
    this.triangles = [];
    this.matrices = BONES.map(identity);
    this.columns = 14;
    this.rows = 20;
    for (let row = 0; row <= this.rows; row++) {
      for (let col = 0; col <= this.columns; col++) {
        const x = col / this.columns * image.width;
        const y = row / this.rows * image.height;
        const head = Math.min(1, Math.max(0, (450-y)/110)) * Math.min(1, Math.max(0, (x-300)/90));
        const antlers = Math.min(1, Math.max(0, (220-y)/95)) * head;
        const arm = gaussian(x,y,440,610,110,220) * (1-head);
        const leg = gaussian(x,y,215,650,180,180) * (1-head);
        const tail = gaussian(x,y,155,370,65,90);
        const gift = Math.min(1, Math.max(0, (x-540)/80)) * gaussian(x,y,650,445,200,180);
        let weights = [Math.max(.05, 1-head-arm*.7-leg*.7-tail*.9-gift), head*(1-antlers)*(1-gift), antlers, arm, leg, tail*1.8, gift*2];
        const total = weights.reduce((a,b)=>a+b,0);
        weights = weights.map(w=>w/total);
        this.vertices.push({ x, y, weights, dx:x, dy:y });
      }
    }
    for (let row=0; row<this.rows; row++) for(let col=0;col<this.columns;col++) {
      const a=row*(this.columns+1)+col, b=a+1, c=a+this.columns+1, d=c+1;
      this.triangles.push([a,b,c], [b,d,c]);
    }
  }

  pose(time, state, impulse = 0, gaze = 0, reduced = false) {
    const tug = state === 'tug';
    const walking = state === 'roam' || state === 'throw';
    const amount = reduced ? .25 : 1;
    const cycle = time * (tug ? 17 : walking ? 7 : 2.4);
    const angle = [Math.sin(cycle)*.012, Math.sin(time*2.7)*.025+gaze*.025, Math.sin(time*3.2)*.022, walking?Math.sin(cycle)*.035:tug?Math.sin(cycle)*.04:0, walking?-Math.sin(cycle)*.035:0, Math.sin(time*8)*.12, Math.sin(time*4)*.045];
    if(tug) { angle[0] += .035-impulse*.03; angle[1] += Math.sin(cycle)*.045; }
    if(state==='won' || state==='secure') angle[1] += .08;
    BONES.forEach((bone,i)=>{
      const a = angle[i]*amount, c=Math.cos(a), s=Math.sin(a), [x,y]=bone.pivot;
      const local=[c,s,-s,c,x-c*x+s*y,y-s*x-c*y];
      if(i===0) local[5] += Math.sin(time*3)*2*amount;
      this.matrices[i]=bone.parent<0?local:multiply(this.matrices[bone.parent],local);
    });
    for(const v of this.vertices) {
      v.dx=0; v.dy=0;
      v.weights.forEach((weight,i)=>{
        const m=this.matrices[i];
        v.dx+=(m[0]*v.x+m[2]*v.y+m[4])*weight;
        v.dy+=(m[1]*v.x+m[3]*v.y+m[5])*weight;
      });
    }
  }

  draw(ctx,x,y,width) {
    const scale=width/this.image.width;
    ctx.save();
    ctx.translate(x-width/2,y-this.image.height*scale);
    ctx.scale(scale,scale);
    for (const ids of this.triangles) this.drawTriangle(ctx,ids.map(i=>this.vertices[i]));
    ctx.restore();
  }

  drawTriangle(ctx,[a,b,c],overlap=.45) {
    const det=a.x*(b.y-c.y)+b.x*(c.y-a.y)+c.x*(a.y-b.y);
    const m0=(a.dx*(b.y-c.y)+b.dx*(c.y-a.y)+c.dx*(a.y-b.y))/det;
    const m2=(a.dx*(c.x-b.x)+b.dx*(a.x-c.x)+c.dx*(b.x-a.x))/det;
    const m4=(a.dx*(b.x*c.y-c.x*b.y)+b.dx*(c.x*a.y-a.x*c.y)+c.dx*(a.x*b.y-b.x*a.y))/det;
    const m1=(a.dy*(b.y-c.y)+b.dy*(c.y-a.y)+c.dy*(a.y-b.y))/det;
    const m3=(a.dy*(c.x-b.x)+b.dy*(a.x-c.x)+c.dy*(b.x-a.x))/det;
    const m5=(a.dy*(b.x*c.y-c.x*b.y)+b.dy*(c.x*a.y-a.x*c.y)+c.dy*(a.x*b.y-b.x*a.y))/det;
    ctx.save();
    ctx.beginPath();
    // Subpixel overlap avoids seams between adjacent textured triangles.
    const cx=(a.dx+b.dx+c.dx)/3,cy=(a.dy+b.dy+c.dy)/3;
    [a,b,c].forEach((v,i)=>{
      const d=Math.hypot(v.dx-cx,v.dy-cy)||1;
      const x=v.dx+(v.dx-cx)/d*overlap,y=v.dy+(v.dy-cy)/d*overlap;
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    });
    ctx.closePath();ctx.clip();
    ctx.transform(m0,m1,m2,m3,m4,m5);
    ctx.drawImage(this.image,0,0);
    ctx.restore();
  }
}

// Signed distance from a point to a polygon: positive inside, negative outside.
function polygonDistance(x, y, points) {
  let inside = false, best = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j], [bx, by] = points[i];
    if ((by > y) !== (ay > y) && x < (ax - bx) * (y - by) / (ay - by) + bx) inside = !inside;
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return inside ? best : -best;
}

// Ending sprites are transparent cutouts (768x1152) drawn over a separate room
// backdrop. Bone weights still fade out past a feathered silhouette, which keeps
// the cropped bottom edge anchored to the frame. Arms that rest on the head
// belong to the head bone, like on the cover, so hands never tear from the hood.
// The root 'room' bone never moves; all motion lives on masked child bones.
export const ENDING_RIGS = {
  won: {
    bones: [
      { name: 'room', parent: -1, pivot: [384, 1152] },
      { name: 'upper', parent: 0, pivot: [410, 700] },
      { name: 'head', parent: 1, pivot: [400, 545] },
      { name: 'bell', parent: 1, pivot: [415, 548] },
    ],
    silhouette: [
      [135, 45], [200, 40], [255, 125], [300, 140], [420, 128], [455, 20], [535, 25], [560, 140],
      [610, 215], [690, 320], [725, 420], [650, 490], [575, 560], [565, 650], [470, 700],
      [330, 690], [240, 610], [175, 560], [100, 470], [55, 420], [75, 300], [125, 230], [165, 170],
    ],
    feather: 34,
    weights(x, y, mask) {
      const bell = gaussian(x, y, 415, 595, 30, 34) * smoothstep(555, 570, y);
      const head = mask * (1 - smoothstep(470, 575, y));
      const upper = mask * (1 - smoothstep(600, 720, y));
      return [bell, head, upper];
    },
    pose(t) {
      const beat = t * 2.4;
      return [
        {},
        { a: Math.sin(beat) * .009, ty: -Math.abs(Math.sin(beat)) * 3, sy: 1 + Math.sin(t * 2.2) * .005 },
        { a: Math.sin(beat - .6) * .022 },
        { a: -Math.sin(beat - 1.3) * .12 },
      ];
    },
  },
  lost: {
    bones: [
      { name: 'room', parent: -1, pivot: [384, 1152] },
      { name: 'torso', parent: 0, pivot: [390, 1152] },
      { name: 'head', parent: 1, pivot: [390, 590] },
      { name: 'gift', parent: 1, pivot: [400, 1010] },
      { name: 'bell', parent: 1, pivot: [390, 628] },
    ],
    silhouette: [
      [95, 0], [565, 0], [600, 95], [672, 125], [665, 195], [610, 240], [625, 540], [690, 690],
      [695, 960], [665, 1152], [115, 1152], [95, 960], [88, 690], [112, 545], [88, 420],
      [80, 240], [15, 205], [8, 150], [90, 118],
    ],
    feather: 30,
    weights(x, y, mask) {
      const bell = gaussian(x, y, 390, 680, 34, 38) * smoothstep(630, 645, y);
      const gift = mask * smoothstep(860, 905, y);
      const head = mask * (1 - smoothstep(530, 640, y));
      return [bell, gift, head, mask];
    },
    pose(t) {
      return [
        {},
        { a: Math.sin(t * 1.5) * .003, sy: 1 + Math.sin(t * 2) * .004 },
        { a: Math.sin(t * 1.5 - .5) * .024 + .006 },
        { a: Math.sin(t * 3) * .012, ty: Math.sin(t * 3) * 4 },
        { a: -Math.sin(t * 1.5 - 1.2) * .1 },
      ];
    },
  },
};
ENDING_RIGS['won-ps5'] = ENDING_RIGS.lost;
ENDING_RIGS['won-rtx5090'] = ENDING_RIGS.lost;
ENDING_RIGS['won-matext'] = ENDING_RIGS.lost;

export class EndingCharacter {
  constructor(image, rig) {
    this.image = image;
    this.rig = rig;
    this.vertices = [];
    this.triangles = [];
    this.matrices = rig.bones.map(identity);
    this.columns = 24;
    this.rows = 36;
    const sx = image.width / 768, sy = image.height / 1152;
    for (let row = 0; row <= this.rows; row++) {
      for (let col = 0; col <= this.columns; col++) {
        const x = col / this.columns * image.width;
        const y = row / this.rows * image.height;
        const ox = x / sx, oy = y / sy;
        const mask = smoothstep(-rig.feather, rig.feather, polygonDistance(ox, oy, rig.silhouette));
        // Influences listed from the deepest bone outwards; the rest goes to the root.
        const influences = rig.weights(ox, oy, mask);
        const weights = new Array(rig.bones.length).fill(0);
        let remaining = 1;
        influences.forEach((influence, k) => {
          const index = rig.bones.length - 1 - k;
          weights[index] = remaining * clamp(influence);
          remaining *= 1 - clamp(influence);
        });
        weights[0] += remaining;
        this.vertices.push({ x, y, weights, dx: x, dy: y });
      }
    }
    for (let row = 0; row < this.rows; row++) for (let col = 0; col < this.columns; col++) {
      const a = row * (this.columns + 1) + col, b = a + 1, c = a + this.columns + 1, d = c + 1;
      this.triangles.push([a, b, c], [b, d, c]);
    }
  }

  pose(time, reduced = false) {
    const amount = reduced ? 0 : 1;
    const sx = this.image.width / 768, sy = this.image.height / 1152;
    const motion = this.rig.pose(time);
    this.rig.bones.forEach((bone, i) => {
      const { a: angle = 0, tx = 0, ty = 0, sy: stretch = 1 } = motion[i];
      const a = angle * amount, c = Math.cos(a), s = Math.sin(a), k = 1 + (stretch - 1) * amount;
      const px = bone.pivot[0] * sx, py = bone.pivot[1] * sy;
      const local = [c, s, -s * k, c * k, px - c * px + s * k * py + tx * sx * amount, py - s * px - c * k * py + ty * sy * amount];
      this.matrices[i] = bone.parent < 0 ? local : multiply(this.matrices[bone.parent], local);
    });
    for (const v of this.vertices) {
      v.dx = 0; v.dy = 0;
      v.weights.forEach((weight, i) => {
        if (!weight) return;
        const m = this.matrices[i];
        v.dx += (m[0] * v.x + m[2] * v.y + m[4]) * weight;
        v.dy += (m[1] * v.x + m[3] * v.y + m[5]) * weight;
      });
    }
  }

  // Cover-fit the transparent character sprite into a logical box. The room
  // backdrop is drawn separately underneath, so only Huihui deforms.
  draw(ctx, boxWidth, boxHeight) {
    const { zoom = 1, dy = 0 } = this.rig.frame || {};
    const scale = Math.max(boxWidth / this.image.width, boxHeight / this.image.height) * zoom;
    ctx.save();
    ctx.translate((boxWidth - this.image.width * scale) / 2, boxHeight - this.image.height * scale + dy);
    ctx.scale(scale, scale);
    const transform = ctx.getTransform();
    const overlap = .8 / Math.hypot(transform.a, transform.b);
    for (const ids of this.triangles) SkeletalCharacter.prototype.drawTriangle.call(this, ctx, ids.map(i => this.vertices[i]), overlap);
    ctx.restore();
  }
}
