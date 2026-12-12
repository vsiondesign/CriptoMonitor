import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { generate3DWithTrellis } from './trellis.js';

// DOM Elements
const canvasMount = document.getElementById('canvas-mount');
const jpgUpload = document.getElementById('jpg-upload');
const statusPill = document.getElementById('status-pill');
const statusText = document.getElementById('status-text');
const emptyHint = document.getElementById('empty-hint');
const refPreview = document.getElementById('ref-preview');
const refImg = document.getElementById('ref-img');

const rotXInput = document.getElementById('rot-x');
const rotYInput = document.getElementById('rot-y');
const rotZInput = document.getElementById('rot-z');
const valX = document.getElementById('val-x');
const valY = document.getElementById('val-y');
const valZ = document.getElementById('val-z');
const btnResetRot = document.getElementById('btn-reset-rot');
const autoRotateInput = document.getElementById('auto-rotate');

const lightIntensityInput = document.getElementById('light-intensity');
const shadowAngleInput = document.getElementById('shadow-angle');
const valLight = document.getElementById('val-light');
const valShadow = document.getElementById('val-shadow');

const angleChips = document.querySelectorAll('.angle-chip');

// Three.js Setup
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  40,
  canvasMount.clientWidth / canvasMount.clientHeight,
  0.1,
  100
);
camera.position.set(0, 1.4, 4.5);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(canvasMount.clientWidth, canvasMount.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
canvasMount.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.target.set(0, 1.0, 0);

// Studio Lighting & Shadows
const hemiLight = new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 0.9);
hemiLight.position.set(0, 6, 0);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
dirLight.position.set(3, 5, 3);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 2048;
dirLight.shadow.mapSize.height = 2048;
dirLight.shadow.camera.near = 0.5;
dirLight.shadow.camera.far = 20;
dirLight.shadow.camera.left = -3;
dirLight.shadow.camera.right = 3;
dirLight.shadow.camera.top = 3;
dirLight.shadow.camera.bottom = -3;
dirLight.shadow.bias = -0.0005;
scene.add(dirLight);

// Ground Shadow Plane
const groundGeo = new THREE.PlaneGeometry(12, 12);
const groundMat = new THREE.ShadowMaterial({ opacity: 0.16 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Subtle Studio Grid
const grid = new THREE.GridHelper(8, 16, 0xcbd5e1, 0xe2e8f0);
grid.position.y = 0.001;
scene.add(grid);

// Character Group (rotated on 3 axes)
const characterGroup = new THREE.Group();
characterGroup.position.set(0, 1.05, 0);
scene.add(characterGroup);

function clearCharacterGroup() {
  while (characterGroup.children.length > 0) {
    const child = characterGroup.children[0];
    characterGroup.remove(child);
    if (child.geometry) child.geometry.dispose();
    if (Array.isArray(child.material)) {
      child.material.forEach((m) => m.dispose());
    } else if (child.material) {
      child.material.dispose();
    }
  }
}

// Default Minimalist 3D Mannequin
function buildDemoCharacter() {
  clearCharacterGroup();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.45,
    metalness: 0.05,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.35,
    metalness: 0.1,
  });

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 32, 32), mat);
  head.position.y = 0.72;
  head.castShadow = true;

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.12), accentMat);
  visor.position.set(0, 0.74, 0.19);
  visor.castShadow = true;

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.42, 16, 24), mat);
  torso.position.y = 0.2;
  torso.castShadow = true;

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.08, 32), accentMat);
  base.position.y = -0.35;
  base.castShadow = true;

  characterGroup.add(head, visor, torso, base);
}

buildDemoCharacter();

// Load texture helper
const textureLoader = new THREE.TextureLoader();
function loadTexture(url) {
  return new Promise((resolve) => {
    textureLoader.load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      resolve(tex);
    });
  });
}

// Analyze uploaded JPG by body regions and build a true 3D character model
function analyzeImageAndBuild3DCharacter(frontTex) {
  const img = frontTex.image;
  const w = 96;
  const h = 96;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Estimate background color from corners
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, (h * w - 1) * 4];
  let bgR = 0, bgG = 0, bgB = 0;
  for (const idx of corners) {
    bgR += data[idx];
    bgG += data[idx + 1];
    bgB += data[idx + 2];
  }
  bgR /= 4;
  bgG /= 4;
  bgB /= 4;

  const isForeground = (x, y) => {
    const i = (y * w + x) * 4;
    return Math.hypot(data[i] - bgR, data[i + 1] - bgG, data[i + 2] - bgB) > 28;
  };

  // Find character bounding box
  let minX = w, maxX = 0, minY = h, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (isForeground(x, y)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (minX >= maxX || minY >= maxY) {
    minX = 0; maxX = w - 1; minY = 0; maxY = h - 1;
  }

  const charW = maxX - minX;
  const charH = maxY - minY;

  // Sample average foreground color in a normalized region [y0..y1, x0..x1]
  function sampleRegionColor(x0, x1, y0, y1, fallbackHex) {
    let r = 0, g = 0, b = 0, count = 0;
    const sx0 = Math.floor(minX + x0 * charW);
    const sx1 = Math.ceil(minX + x1 * charW);
    const sy0 = Math.floor(minY + y0 * charH);
    const sy1 = Math.ceil(minY + y1 * charH);

    for (let y = sy0; y <= sy1; y++) {
      for (let x = sx0; x <= sx1; x++) {
        if (x >= 0 && x < w && y >= 0 && y < h && isForeground(x, y)) {
          const i = (y * w + x) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          count++;
        }
      }
    }
    if (count === 0) return new THREE.Color(fallbackHex);
    return new THREE.Color(r / (count * 255), g / (count * 255), b / (count * 255));
  }

  const hairColor = sampleRegionColor(0.3, 0.7, 0.0, 0.12, 0x334155);
  const skinColor = sampleRegionColor(0.35, 0.65, 0.1, 0.24, 0xf1c27d);
  const torsoColor = sampleRegionColor(0.28, 0.72, 0.26, 0.56, 0x2563eb);
  const leftArmColor = sampleRegionColor(0.05, 0.28, 0.28, 0.54, 0x2563eb);
  const rightArmColor = sampleRegionColor(0.72, 0.95, 0.28, 0.54, 0x2563eb);
  const legsColor = sampleRegionColor(0.25, 0.75, 0.58, 0.88, 0x1e293b);
  const shoesColor = sampleRegionColor(0.25, 0.75, 0.88, 1.0, 0x0f172a);

  const makeMat = (color, roughness = 0.5) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 });

  // Head + Hair cap
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 32, 32), makeMat(skinColor, 0.45));
  head.position.set(0, 0.72, 0);
  head.castShadow = true;
  head.receiveShadow = true;

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.245, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.55),
    makeMat(hairColor, 0.6)
  );
  hair.position.set(0, 0.74, -0.01);
  hair.castShadow = true;

  // Torso (with front photo texture blended on chest/front)
  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.23, 0.38, 16, 24),
    makeMat(torsoColor, 0.5)
  );
  torso.position.set(0, 0.24, 0);
  torso.scale.set(1.05, 1, 0.72);
  torso.castShadow = true;
  torso.receiveShadow = true;

  // Arms
  const armGeo = new THREE.CapsuleGeometry(0.075, 0.34, 12, 16);
  const leftArm = new THREE.Mesh(armGeo, makeMat(leftArmColor, 0.5));
  leftArm.position.set(-0.33, 0.24, 0);
  leftArm.rotation.z = 0.14;
  leftArm.castShadow = true;

  const rightArm = new THREE.Mesh(armGeo, makeMat(rightArmColor, 0.5));
  rightArm.position.set(0.33, 0.24, 0);
  rightArm.rotation.z = -0.14;
  rightArm.castShadow = true;

  // Hands
  const handGeo = new THREE.SphereGeometry(0.065, 16, 16);
  const leftHand = new THREE.Mesh(handGeo, makeMat(skinColor, 0.45));
  leftHand.position.set(-0.37, 0.0, 0);
  leftHand.castShadow = true;

  const rightHand = new THREE.Mesh(handGeo, makeMat(skinColor, 0.45));
  rightHand.position.set(0.37, 0.0, 0);
  rightHand.castShadow = true;

  // Legs
  const legGeo = new THREE.CapsuleGeometry(0.095, 0.42, 12, 16);
  const leftLeg = new THREE.Mesh(legGeo, makeMat(legsColor, 0.55));
  leftLeg.position.set(-0.13, -0.32, 0);
  leftLeg.castShadow = true;
  leftLeg.receiveShadow = true;

  const rightLeg = new THREE.Mesh(legGeo, makeMat(legsColor, 0.55));
  rightLeg.position.set(0.13, -0.32, 0);
  rightLeg.castShadow = true;
  rightLeg.receiveShadow = true;

  // Shoes
  const shoeGeo = new THREE.BoxGeometry(0.15, 0.1, 0.24);
  const leftShoe = new THREE.Mesh(shoeGeo, makeMat(shoesColor, 0.4));
  leftShoe.position.set(-0.13, -0.62, 0.04);
  leftShoe.castShadow = true;

  const rightShoe = new THREE.Mesh(shoeGeo, makeMat(shoesColor, 0.4));
  rightShoe.position.set(0.13, -0.62, 0.04);
  rightShoe.castShadow = true;

  // Pedestal
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.46, 0.06, 36),
    makeMat(0xe2e8f0, 0.4)
  );
  pedestal.position.set(0, -0.7, 0);
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;

  characterGroup.add(
    head,
    hair,
    torso,
    leftArm,
    rightArm,
    leftHand,
    rightHand,
    leftLeg,
    rightLeg,
    leftShoe,
    rightShoe,
    pedestal
  );
}

async function buildCharacterFromViews(views) {
  const frontTex = await loadTexture(views.front);
  clearCharacterGroup();
  analyzeImageAndBuild3DCharacter(frontTex);
}

const gltfLoader = new GLTFLoader();

function loadGLBModel(url) {
  const proxiedUrl = `/api/glb-proxy?url=${encodeURIComponent(url)}`;
  return new Promise((resolve, reject) => {
    gltfLoader.load(
      proxiedUrl,
      (gltf) => {
        clearCharacterGroup();
        const model = gltf.scene;

        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = 1.85 / maxDim;
        model.scale.setScalar(scale);

        model.position.x = -center.x * scale;
        model.position.y = -center.y * scale;
        model.position.z = -center.z * scale;

        model.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });

        characterGroup.add(model);
        resolve();
      },
      undefined,
      reject
    );
  });
}

// Handle JPG Upload -> TRELLIS -> .glb in 3D scene
jpgUpload.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    refImg.src = reader.result;
    refPreview.classList.remove('hidden');
  };
  reader.readAsDataURL(file);

  statusPill.classList.remove('hidden');
  statusText.textContent = 'Conectando ao TRELLIS...';
  emptyHint.classList.add('hidden');

  try {
    const modelUrl = await generate3DWithTrellis(file, (msg) => {
      statusText.textContent = msg;
    });
    statusText.textContent = 'Baixando e renderizando modelo 3D (.glb)...';
    await loadGLBModel(modelUrl);
  } catch (err) {
    console.error(err);
    alert(err.message || 'Erro ao gerar modelo 3D com TRELLIS.');
  } finally {
    statusPill.classList.add('hidden');
    jpgUpload.value = '';
  }
});

// 3-Axis Rotation Controls
function applyRotationFromInputs() {
  const rx = THREE.MathUtils.degToRad(Number(rotXInput.value));
  const ry = THREE.MathUtils.degToRad(Number(rotYInput.value));
  const rz = THREE.MathUtils.degToRad(Number(rotZInput.value));

  characterGroup.rotation.set(rx, ry, rz);

  valX.textContent = `${rotXInput.value}°`;
  valY.textContent = `${rotYInput.value}°`;
  valZ.textContent = `${rotZInput.value}°`;
}

[rotXInput, rotYInput, rotZInput].forEach((input) => {
  input.addEventListener('input', () => {
    autoRotateInput.checked = false;
    angleChips.forEach((c) => c.classList.remove('active'));
    applyRotationFromInputs();
  });
});

btnResetRot.addEventListener('click', () => {
  rotXInput.value = 0;
  rotYInput.value = 0;
  rotZInput.value = 0;
  autoRotateInput.checked = false;
  applyRotationFromInputs();
  controls.reset();
  controls.target.set(0, 1.0, 0);
});

angleChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    angleChips.forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    autoRotateInput.checked = false;

    const [x, y, z] = chip.dataset.rot.split(',').map(Number);
    rotXInput.value = x;
    rotYInput.value = y;
    rotZInput.value = z;
    applyRotationFromInputs();
  });
});

// Lighting & Shadow Controls
lightIntensityInput.addEventListener('input', () => {
  const val = Number(lightIntensityInput.value);
  dirLight.intensity = val;
  valLight.textContent = val.toFixed(1);
});

shadowAngleInput.addEventListener('input', () => {
  const deg = Number(shadowAngleInput.value);
  const rad = THREE.MathUtils.degToRad(deg);
  dirLight.position.x = Math.cos(rad) * 4.5;
  dirLight.position.z = Math.sin(rad) * 4.5;
  valShadow.textContent = `${deg}°`;
});

// Resize
window.addEventListener('resize', () => {
  camera.aspect = canvasMount.clientWidth / canvasMount.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(canvasMount.clientWidth, canvasMount.clientHeight);
});

// Animation Loop
function animate() {
  requestAnimationFrame(animate);

  if (autoRotateInput.checked) {
    characterGroup.rotation.y += 0.01;
    const degY = Math.round(THREE.MathUtils.radToDeg(characterGroup.rotation.y) % 360);
    const normalized = degY > 180 ? degY - 360 : degY < -180 ? degY + 360 : degY;
    rotYInput.value = normalized;
    valY.textContent = `${normalized}°`;
  }

  controls.update();
  renderer.render(scene, camera);
}

animate();
