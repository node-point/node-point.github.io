// ============================================================
// Asset loading (local CC0 textures, HDRI, glTF models)
// ============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { ASSETS, texUrl } from './config.js';

function loadTexture(loader, url, { srgb = false, aniso = 8 } = {}) {
  return new Promise((resolve, reject) => {
    loader.load(url, (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = aniso;
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.channel = 0;
      resolve(tex);
    }, undefined, (e) => reject(new Error('texture load fail: ' + url + ' ' + e)));
  });
}

export async function loadAssets(onProgress) {
  const texLoader = new THREE.TextureLoader();
  const gltfLoader = new GLTFLoader();
  const hdrLoader = new HDRLoader();

  const tasks = [];
  const out = { textures: {}, models: {}, hdri: null };
  let done = 0;
  const total = 1 + Object.keys(ASSETS.textures).length * 3 + Object.keys(ASSETS.models).length + 1;
  const tick = (label) => { done++; if (onProgress) onProgress(done / total, label); };

  // HDRI
  tasks.push(hdrLoader.loadAsync(ASSETS.hdri).then((t) => { out.hdri = t; tick('HDRI 환경광'); }));

  // PBR texture sets
  for (const [key, name] of Object.entries(ASSETS.textures)) {
    const set = {};
    out.textures[key] = set;
    const jobs = [['diff', true, 'map'], ['arm', false, 'arm'], ['nor_gl', false, 'normal']];
    for (const [kind, srgb, field] of jobs) {
      tasks.push(loadTexture(texLoader, texUrl(name, kind), { srgb, aniso: 8 }).then((t) => {
        set[field] = t; tick(`${name} ${kind}`);
      }));
    }
  }

  // Models
  for (const [key, url] of Object.entries(ASSETS.models)) {
    tasks.push(gltfLoader.loadAsync(url).then((g) => { out.models[key] = g; tick(url.split('/').pop()); }));
  }

  await Promise.all(tasks);
  return out;
}
