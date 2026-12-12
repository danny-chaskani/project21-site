// Project21 — builds the 3D/AR model of every frame from /data/products.json.
//
//   node tools/models/build.mjs            (from the repository root)
//
// For each product it writes, next to the product's other assets:
//   model.glb   web viewer, Android (Scene Viewer) and WebXR
//   model.usdz  iPhone and iPad (AR Quick Look), anchored to a WALL
//
// Units are metres, so AR shows the frame at its real size.
// Axes: +Y up, front face toward +Z, back (the folds) on z = 0, so the
// back of the model is what touches the wall.
//
// Construction (from the brand notes):
// - one sheet, 1 mm thick: a front plate with the window, four side walls
//   with no holes, and the back edges folded inward 10 mm on every side;
//   the frame hangs with the top fold resting on a nail or screw;
// - two silver magnetic strips behind the plate along the window's long sides;
// - the print sits on the strips and four round silver magnets hold it.
//
// Sizes come from products.json: panel_mm [w, h], window_mm [w, h],
// depth_mm, print_cm "a × b", and window_pos_mm [from left, from top]
// (the window is centred when window_pos_mm is missing).
// No dependencies: GLB and USDZ are written by hand.

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const TEX = path.join(ROOT, 'tools/models/textures');
const SHEET = 1;      // mm, sheet thickness
const FOLD = 10;      // mm, back fold width (outer edge to inner edge)
const STRIP_W = 8;    // mm, magnetic strip width
const STRIP_T = 1.5;  // mm, magnetic strip thickness
const PAPER = 0.3;    // mm, print thickness
const MAG_D = 10;     // mm, round magnet diameter
const MAG_T = 3;      // mm, round magnet thickness
const UV_MM = 300;    // brushed texture repeats every 300 mm

// ---------- materials (glTF metallic-roughness, linear colours) ----------
const MATERIALS = [
  { name: 'Steel', color: [0.659, 0.672, 0.687], metallic: 1, roughness: 1, roughTex: 'brushed-roughness.png' },
  { name: 'Print', color: [1, 1, 1], metallic: 0, roughness: 0.85, colorTex: 'print-placeholder.png' },
  { name: 'PaperBack', color: [0.905, 0.905, 0.888], metallic: 0, roughness: 0.9 },
  { name: 'Magnet', color: [0.8, 0.8, 0.8], metallic: 1, roughness: 0.3 },
];
const M = { steel: 0, print: 1, paper: 2, magnet: 3 };

// ---------- geometry ----------
class Mesh {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.idx = []; }
  quad(a, b, c, d, n, uvs) { // counter-clockwise seen from the normal side
    const base = this.pos.length / 3;
    for (const [i, p] of [a, b, c, d].entries()) { this.pos.push(...p); this.nrm.push(...n); this.uv.push(...uvs[i]); }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}
const planar = (p, n) => { // brushed lines run along X on every face that has X
  const [x, y, z] = p;
  if (Math.abs(n[2]) > 0.5) return [x / UV_MM, y / UV_MM];
  if (Math.abs(n[1]) > 0.5) return [x / UV_MM, z / UV_MM];
  return [z / UV_MM, y / UV_MM];
};
function box(mesh, [x0, y0, z0], [x1, y1, z1]) {
  if (x1 - x0 <= 0 || y1 - y0 <= 0 || z1 - z0 <= 0) return;
  const f = (pts, n) => mesh.quad(...pts, n, pts.map((p) => planar(p, n)));
  f([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
  f([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]);
  f([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0]);
  f([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
  f([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0]);
  f([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
}
function rect(mesh, [x0, y0], [x1, y1], z, facing) { // flat card, UV 0..1 over it
  const n = [0, 0, facing];
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  if (facing > 0) mesh.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], n, uv);
  else mesh.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], n, [[1, 0], [0, 0], [0, 1], [1, 1]]);
}
function disc(mesh, cx, cy, z0, z1, r, seg = 32) {
  const ring = (i) => { const a = (i / seg) * Math.PI * 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a), Math.sin(a)]; };
  for (let i = 0; i < seg; i++) {
    const [ax, ay, anx, any] = ring(i), [bx, by, bnx, bny] = ring(i + 1);
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    // side (flat-ish: per-segment normal)
    const nx = (anx + bnx) / 2, ny = (any + bny) / 2, l = Math.hypot(nx, ny);
    mesh.quad([ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1], [nx / l, ny / l, 0], uv);
    // caps as thin triangles (quad with a repeated centre)
    const c0 = mesh.pos.length / 3;
    mesh.pos.push(cx, cy, z1, ax, ay, z1, bx, by, z1); mesh.nrm.push(0, 0, 1, 0, 0, 1, 0, 0, 1); mesh.uv.push(0.5, 0.5, 0, 0, 1, 0);
    mesh.idx.push(c0, c0 + 1, c0 + 2);
    const c1 = mesh.pos.length / 3;
    mesh.pos.push(cx, cy, z0, bx, by, z0, ax, ay, z0); mesh.nrm.push(0, 0, -1, 0, 0, -1, 0, 0, -1); mesh.uv.push(0.5, 0.5, 1, 0, 0, 0);
    mesh.idx.push(c1, c1 + 1, c1 + 2);
  }
}

function parsePrint(s) {
  const n = String(s || '').match(/[\d.]+/g)?.map(Number) ?? [];
  return n.length === 2 ? n.map((v) => v * 10) : null;
}

/** Builds the meshes of one frame, in mm, origin at the bottom-left of the back. */
export function frameGeometry(p) {
  const [W, H] = p.panel_mm;
  const [ww, wh] = p.window_mm;
  const D = p.depth_mm ?? 15;
  const [left, top] = p.window_pos_mm ?? [(W - ww) / 2, (H - wh) / 2];
  const wx = left, wy = H - top - wh;                 // window, from bottom-left
  const meshes = MATERIALS.map(() => new Mesh());
  const steel = meshes[M.steel];
  const zf = D - SHEET;                               // back face of the front plate

  // Front plate around the window.
  box(steel, [0, 0, zf], [wx, H, D]);
  box(steel, [wx + ww, 0, zf], [W, H, D]);
  box(steel, [wx, 0, zf], [wx + ww, wy, D]);
  box(steel, [wx, wy + wh, zf], [wx + ww, H, D]);
  // Side walls, no holes.
  box(steel, [0, 0, 0], [SHEET, H, zf]);
  box(steel, [W - SHEET, 0, 0], [W, H, zf]);
  box(steel, [SHEET, 0, 0], [W - SHEET, SHEET, zf]);
  box(steel, [SHEET, H - SHEET, 0], [W - SHEET, H, zf]);
  // Back folds, 10 mm inward on every side.
  box(steel, [SHEET, SHEET, 0], [FOLD, H - SHEET, SHEET]);
  box(steel, [W - FOLD, SHEET, 0], [W - SHEET, H - SHEET, SHEET]);
  box(steel, [FOLD, SHEET, 0], [W - FOLD, FOLD, SHEET]);
  box(steel, [FOLD, H - FOLD, 0], [W - FOLD, H - SHEET, SHEET]);

  // Print: sized from print_cm, long side along the window's long side.
  let [pw, ph] = parsePrint(p.print_cm) ?? [ww + 8, wh + 8];
  if ((ww >= wh) !== (pw >= ph)) [pw, ph] = [ph, pw];
  const px = wx + (ww - pw) / 2, py = wy + (wh - ph) / 2;
  const zs = zf - STRIP_T;                            // back of the strips = front of the print
  rect(meshes[M.print], [px, py], [px + pw, py + ph], zs - 0.01, 1);
  rect(meshes[M.paper], [px, py], [px + pw, py + ph], zs - PAPER, -1);

  // Magnetic strips along the window's long sides, and 4 magnets at the print's corners.
  const mag = meshes[M.magnet];
  const r = MAG_D / 2, zm0 = zs - PAPER - MAG_T, zm1 = zs - PAPER;
  if (wh >= ww) {
    box(mag, [wx - STRIP_W, py, zs], [wx, py + ph, zf]);
    box(mag, [wx + ww, py, zs], [wx + ww + STRIP_W, py + ph, zf]);
    for (const x of [wx - STRIP_W / 2, wx + ww + STRIP_W / 2]) for (const y of [py + r + 1, py + ph - r - 1]) disc(mag, x, y, zm0, zm1, r);
  } else {
    box(mag, [px, wy - STRIP_W, zs], [px + pw, wy, zf]);
    box(mag, [px, wy + wh, zs], [px + pw, wy + wh + STRIP_W, zf]);
    for (const y of [wy - STRIP_W / 2, wy + wh + STRIP_W / 2]) for (const x of [px + r + 1, px + pw - r - 1]) disc(mag, x, y, zm0, zm1, r);
  }

  // Metres, centred on x and y; z = 0 stays on the wall.
  for (const m of meshes) for (let i = 0; i < m.pos.length; i += 3) {
    m.pos[i] = (m.pos[i] - W / 2) / 1000; m.pos[i + 1] = (m.pos[i + 1] - H / 2) / 1000; m.pos[i + 2] /= 1000;
  }
  return meshes;
}

// ---------- GLB ----------
function glb(name, meshes) {
  const chunks = []; let offset = 0;
  const bufferViews = [], accessors = [];
  const push = (buf, target) => {
    const pad = (4 - (buf.length % 4)) % 4;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) });
    chunks.push(buf, Buffer.alloc(pad)); offset += buf.length + pad;
    return bufferViews.length - 1;
  };
  const f32 = (arr, type, minmax) => {
    const view = push(Buffer.from(new Float32Array(arr).buffer), 34962);
    const comps = { VEC3: 3, VEC2: 2 }[type];
    const acc = { bufferView: view, componentType: 5126, count: arr.length / comps, type };
    if (minmax) {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < arr.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], arr[i + k]); max[k] = Math.max(max[k], arr[i + k]); }
      Object.assign(acc, { min, max });
    }
    accessors.push(acc); return accessors.length - 1;
  };
  const images = [], textures = [], texIndex = {};
  const texture = (file) => {
    if (texIndex[file] == null) {
      const view = push(fs.readFileSync(path.join(TEX, file)));
      images.push({ bufferView: view, mimeType: 'image/png' });
      textures.push({ sampler: 0, source: images.length - 1 });
      texIndex[file] = textures.length - 1;
    }
    return { index: texIndex[file] };
  };
  const materials = MATERIALS.map((m) => ({
    name: m.name,
    pbrMetallicRoughness: {
      baseColorFactor: [...m.color, 1], metallicFactor: m.metallic, roughnessFactor: m.roughness,
      ...(m.colorTex ? { baseColorTexture: texture(m.colorTex) } : {}),
      ...(m.roughTex ? { metallicRoughnessTexture: texture(m.roughTex) } : {}),
    },
  }));
  const nodes = [{ name, children: [] }];
  const gmeshes = [];
  meshes.forEach((m, i) => {
    if (!m.idx.length) return;
    const POSITION = f32(m.pos, 'VEC3', true), NORMAL = f32(m.nrm, 'VEC3'), TEXCOORD_0 = f32(m.uv, 'VEC2');
    const iv = push(Buffer.from(new Uint32Array(m.idx).buffer), 34963);
    accessors.push({ bufferView: iv, componentType: 5125, count: m.idx.length, type: 'SCALAR' });
    gmeshes.push({ name: MATERIALS[i].name, primitives: [{ attributes: { POSITION, NORMAL, TEXCOORD_0 }, indices: accessors.length - 1, material: i }] });
    nodes.push({ name: MATERIALS[i].name, mesh: gmeshes.length - 1 });
    nodes[0].children.push(nodes.length - 1);
  });
  const bin = Buffer.concat(chunks);
  const json = {
    asset: { version: '2.0', generator: 'Project21 tools/models/build.mjs' },
    scene: 0, scenes: [{ name, nodes: [0] }], nodes, meshes: gmeshes, materials,
    textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    accessors, bufferViews, buffers: [{ byteLength: bin.length }],
  };
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  return Buffer.concat([header, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]);
}

// ---------- USDZ ----------
const f = (n) => Number(n.toFixed(6)).toString();
const tuple = (a, k) => { const out = []; for (let i = 0; i < a.length; i += k) out.push(`(${a.slice(i, i + k).map(f).join(', ')})`); return `[${out.join(', ')}]`; };
const safe = (s) => s.replace(/[^A-Za-z0-9_]/g, '_');

function usda(name, meshes) {
  const mats = MATERIALS.map((m) => {
    const tex = (id, file, space, out) => `
            def Shader "${id}"
            {
                uniform token info:id = "UsdUVTexture"
                asset inputs:file = @textures/${file}@
                float2 inputs:st.connect = </Root/Materials/${m.name}/uvReader.outputs:result>
                token inputs:sourceColorSpace = "${space}"
                token inputs:wrapS = "repeat"
                token inputs:wrapT = "repeat"
                ${out}
            }`;
    const color = m.colorTex ? `color3f inputs:diffuseColor.connect = </Root/Materials/${m.name}/colorTex.outputs:rgb>` : `color3f inputs:diffuseColor = (${m.color.map(f).join(', ')})`;
    const rough = m.roughTex ? `float inputs:roughness.connect = </Root/Materials/${m.name}/roughTex.outputs:g>` : `float inputs:roughness = ${f(m.roughness)}`;
    return `
        def Material "${m.name}"
        {
            token outputs:surface.connect = </Root/Materials/${m.name}/surface.outputs:surface>
            def Shader "surface"
            {
                uniform token info:id = "UsdPreviewSurface"
                ${color}
                ${rough}
                float inputs:metallic = ${f(m.metallic)}
                token outputs:surface
            }
            def Shader "uvReader"
            {
                uniform token info:id = "UsdPrimvarReader_float2"
                string inputs:varname = "st"
                float2 outputs:result
            }${m.colorTex ? tex('colorTex', m.colorTex, 'sRGB', 'float3 outputs:rgb') : ''}${m.roughTex ? tex('roughTex', m.roughTex, 'raw', 'float outputs:g') : ''}
        }`;
  }).join('\n');
  const geoms = meshes.map((m, i) => {
    if (!m.idx.length) return '';
    const st = m.uv.map((v, k) => (k % 2 ? 1 - v : v)); // USD textures start at the bottom-left
    let ext = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (let k = 0; k < m.pos.length; k += 3) for (let a = 0; a < 3; a++) { ext.min[a] = Math.min(ext.min[a], m.pos[k + a]); ext.max[a] = Math.max(ext.max[a], m.pos[k + a]); }
    return `
            def Mesh "${MATERIALS[i].name}" (
                prepend apiSchemas = ["MaterialBindingAPI"]
            )
            {
                uniform bool doubleSided = 0
                float3[] extent = [(${ext.min.map(f).join(', ')}), (${ext.max.map(f).join(', ')})]
                int[] faceVertexCounts = [${new Array(m.idx.length / 3).fill(3).join(', ')}]
                int[] faceVertexIndices = [${m.idx.join(', ')}]
                rel material:binding = </Root/Materials/${MATERIALS[i].name}>
                normal3f[] normals = ${tuple(m.nrm, 3)} (
                    interpolation = "vertex"
                )
                point3f[] points = ${tuple(m.pos, 3)}
                texCoord2f[] primvars:st = ${tuple(st, 2)} (
                    interpolation = "vertex"
                )
                uniform token subdivisionScheme = "none"
            }`;
  }).join('\n');
  // AR Quick Look: anchor to a wall. On a vertical plane the anchor's +Y is the
  // wall's normal, so the frame is turned -90° about X: front (+Z) faces out of
  // the wall and the frame's up (+Y) runs up the wall.
  return `#usda 1.0
(
    customLayerData = {
        string creator = "Project21 tools/models/build.mjs"
    }
    defaultPrim = "Root"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Root" (
    assetInfo = {
        string name = "${safe(name)}"
    }
    kind = "component"
    prepend apiSchemas = ["Preliminary_AnchoringAPI"]
)
{
    uniform token preliminary:anchoring:type = "plane"
    uniform token preliminary:planeAnchoring:alignment = "vertical"

    def Xform "Frame"
    {
        float xformOp:rotateX = -90
        uniform token[] xformOpOrder = ["xformOp:rotateX"]
${geoms}
    }

    def Scope "Materials"
    {${mats}
    }
}
`;
}

// Zip with no compression and every file's data aligned to 64 bytes (USDZ rule).
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function usdz(files) {
  const parts = [], central = []; let offset = 0;
  for (const [name, data] of files) {
    const nameBuf = Buffer.from(name);
    const baseLen = 30 + nameBuf.length;
    const extraLen = (64 - ((offset + baseLen + 4) % 64)) % 64 + 4; // 4-byte extra header + padding
    const extra = Buffer.alloc(extraLen); extra.writeUInt16LE(0x1986, 0); extra.writeUInt16LE(extraLen - 4, 2);
    const crc = crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE(0, 8);
    h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nameBuf.length, 26); h.writeUInt16LE(extraLen, 28);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0, 8); c.writeUInt16LE(0, 10);
    c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nameBuf.length, 28); c.writeUInt16LE(0, 30); c.writeUInt16LE(0, 32); c.writeUInt16LE(0, 34); c.writeUInt16LE(0, 36);
    c.writeUInt32LE(0, 38); c.writeUInt32LE(offset, 42);
    parts.push(h, nameBuf, extra, data);
    central.push(c, nameBuf);
    offset += baseLen + extraLen + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

// ---------- run ----------
function build() {
  const products = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/products.json'), 'utf8'));
  for (const p of products) {
    if (!p.panel_mm || !p.window_mm || !p.assets?.model) continue;
    const meshes = frameGeometry(p);
    const glbPath = path.join(ROOT, p.assets.model);
    fs.writeFileSync(glbPath, glb(p.name, meshes));
    const usdzPath = glbPath.replace(/\.glb$/, '.usdz');
    const texFiles = [...new Set(MATERIALS.flatMap((m) => [m.colorTex, m.roughTex]).filter(Boolean))];
    fs.writeFileSync(usdzPath, usdz([
      ['model.usda', Buffer.from(usda(p.name, meshes))],
      ...texFiles.map((t) => [`textures/${t}`, fs.readFileSync(path.join(TEX, t))]),
    ]));
    console.log(`${p.id}: ${(fs.statSync(glbPath).size / 1024).toFixed(0)} KB glb, ${(fs.statSync(usdzPath).size / 1024).toFixed(0)} KB usdz`);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) build();
