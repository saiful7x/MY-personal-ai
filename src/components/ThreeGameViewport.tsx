import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  Flame,
  Gamepad2,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import type {
  GameCameraMode,
  GameCharacterAction,
  GameCustomObject,
  ThreeGameConfig,
  UploadedGameAsset,
} from '../types/studio';

interface ThreeGameViewportProps {
  gameConfig: ThreeGameConfig;
  assets: UploadedGameAsset[];
  onQuickConfigPatch?: (patch: Partial<ThreeGameConfig>) => void;
}

const _vec3 = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _forward = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// Composite 3-12 part procedural Hero Mech with articulated limb pivots
interface ProceduralHeroRig {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  shieldAura: THREE.Mesh;
}

function buildProceduralHeroGroup(accentHex: string): ProceduralHeroRig {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    metalness: 0.72,
    roughness: 0.28,
    clearcoat: 0.6,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    metalness: 0.85,
    roughness: 0.2,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.28,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.12,
    metalness: 0.3,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.8,
  });

  const legGeo = new THREE.BoxGeometry(0.32, 0.75, 0.36);
  const leftLeg = new THREE.Mesh(legGeo, bodyMat);
  leftLeg.position.set(-0.26, 0.38, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, bodyMat);
  rightLeg.position.set(0.26, 0.38, 0);
  rightLeg.castShadow = true;

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.9, 0.62), bodyMat);
  torso.position.set(0, 1.2, 0);
  torso.castShadow = true;

  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 16), trimMat);
  core.rotation.x = Math.PI / 2;
  core.position.set(0, 1.25, 0.32);

  const shoulderGeo = new THREE.BoxGeometry(0.35, 0.35, 0.45);
  const shL = new THREE.Mesh(shoulderGeo, trimMat);
  shL.position.set(-0.64, 1.48, 0);
  shL.castShadow = true;
  const shR = new THREE.Mesh(shoulderGeo, trimMat);
  shR.position.set(0.64, 1.48, 0);
  shR.castShadow = true;

  const armGeo = new THREE.CylinderGeometry(0.12, 0.1, 0.7, 10);
  const leftArm = new THREE.Mesh(armGeo, bodyMat);
  leftArm.position.set(-0.64, 1.0, 0.08);
  const rightArm = new THREE.Mesh(armGeo, bodyMat);
  rightArm.position.set(0.64, 1.0, 0.08);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.5), bodyMat);
  head.position.set(0, 1.9, 0);
  head.castShadow = true;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.12), visorMat);
  visor.position.set(0, 1.92, 0.24);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.65, 0.24), trimMat);
  pack.position.set(0, 1.25, -0.4);

  const shieldAura = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
    })
  );
  shieldAura.position.y = 1.15;
  shieldAura.visible = false;

  group.add(
    leftLeg,
    rightLeg,
    torso,
    core,
    shL,
    shR,
    leftArm,
    rightArm,
    head,
    visor,
    pack,
    shieldAura
  );
  return { group, leftLeg, rightLeg, leftArm, rightArm, shieldAura };
}

function buildProceduralEnemyGroup(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    metalness: 0.78,
    roughness: 0.25,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xef4444,
    emissiveIntensity: 0.9,
    roughness: 0.15,
  });
  const shell = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 1), hullMat);
  shell.position.y = 0.85;
  shell.castShadow = true;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.08, 8, 24), hullMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.85;
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), eyeMat);
  eye.position.set(0, 0.85, 0.52);
  g.add(shell, ring, eye);
  return g;
}

function buildProceduralBossGroup(accentHex: string): THREE.Group {
  const g = new THREE.Group();
  const armorMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b0764,
    metalness: 0.82,
    roughness: 0.22,
    clearcoat: 0.7,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    emissive: 0xef4444,
    emissiveIntensity: 0.9,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.9, 2.8, 8), armorMat);
  base.position.y = 1.4;
  base.castShadow = true;
  const crown = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), glowMat);
  crown.position.y = 3.4;
  const halo = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.12, 10, 28), glowMat);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 2.4;
  const shieldL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.8, 0.4), armorMat);
  shieldL.position.set(-1.9, 1.8, 0);
  const shieldR = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.8, 0.4), armorMat);
  shieldR.position.set(1.9, 1.8, 0);
  g.add(base, crown, halo, shieldL, shieldR);
  return g;
}

function buildAllyDroneGroup(): THREE.Group {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 12, 12),
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      metalness: 0.8,
      roughness: 0.2,
      emissive: 0x0284c7,
      emissiveIntensity: 0.6,
    })
  );
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.05, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  ring.rotation.x = Math.PI / 2;
  g.add(shell, ring);
  return g;
}

function buildProceduralObstacleGroup(env: ThreeGameConfig['environment']): THREE.Group {
  const g = new THREE.Group();
  if (env === 'cyber') {
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.25 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.6,
    });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.6, 1.8), baseMat);
    plinth.position.y = 0.3;
    plinth.castShadow = true;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.2, 1.1), baseMat);
    pillar.position.y = 2.2;
    pillar.castShadow = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.28, 1.22), glowMat);
    band.position.y = 3.1;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.8, 0.9, 4), glowMat);
    cap.position.y = 4.25;
    cap.rotation.y = Math.PI / 4;
    g.add(plinth, pillar, band, cap);
    return g;
  }

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.85 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: env === 'arctic' ? 0xcbd5e1 : env === 'canyon' ? 0xb45309 : 0x15803d,
    roughness: 0.6,
  });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.6, 8), trunkMat);
  trunk.position.y = 0.8;
  trunk.castShadow = true;
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.8, 7), leafMat);
  c1.position.y = 2.1;
  c1.castShadow = true;
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.5, 7), leafMat);
  c2.position.y = 3.0;
  c2.castShadow = true;
  const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.2, 7), leafMat);
  c3.position.y = 3.8;
  g.add(trunk, c1, c2, c3);
  return g;
}

function buildCustomWorldObject(obj: GameCustomObject, accentHex: string): THREE.Group {
  const g = new THREE.Group();
  const mainCol = new THREE.Color(obj.color || accentHex || '#38bdf8');
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.35 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: mainCol,
    emissive: mainCol,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.7,
  });

  switch (obj.type) {
    case 'ramp': {
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.4, 5.2), darkMat);
      ramp.rotation.x = -0.32;
      ramp.position.y = 0.9;
      ramp.receiveShadow = true;
      ramp.castShadow = true;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 5.0), accentMat);
      strip.rotation.x = -0.32;
      strip.position.y = 0.92;
      g.add(ramp, strip);
      break;
    }
    case 'portal': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.22, 12, 32), accentMat);
      ring.position.y = 2.4;
      const inner = new THREE.Mesh(
        new THREE.CircleGeometry(1.85, 24),
        new THREE.MeshBasicMaterial({ color: mainCol, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
      );
      inner.position.y = 2.4;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.35, 1.4), darkMat);
      plinth.position.y = 0.18;
      g.add(ring, inner, plinth);
      break;
    }
    case 'turret': {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 1.4, 8), darkMat);
      stand.position.y = 0.7;
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 1.2), darkMat);
      head.position.y = 1.75;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.6, 8), accentMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 1.75, 1.0);
      g.add(stand, head, barrel);
      break;
    }
    case 'vehicle': {
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.75, 4.2), accentMat);
      chassis.position.y = 0.7;
      chassis.castShadow = true;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.65, 2.0), darkMat);
      cabin.position.set(0, 1.35, -0.2);
      const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.35, 14);
      [
        [-1.15, 0.45, 1.3],
        [1.15, 0.45, 1.3],
        [-1.15, 0.45, -1.3],
        [1.15, 0.45, -1.3],
      ].forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(wheelGeo, darkMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, wy, wz);
        g.add(w);
      });
      g.add(chassis, cabin);
      break;
    }
    case 'building': {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(3.6, 7.5, 3.6), darkMat);
      tower.position.y = 3.75;
      tower.castShadow = true;
      const crown = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.35, 3.8), accentMat);
      crown.position.y = 7.4;
      const band = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.3, 3.7), accentMat);
      band.position.y = 4.2;
      g.add(tower, crown, band);
      break;
    }
    case 'ring_gate': {
      const gate = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.18, 10, 28), accentMat);
      gate.position.y = 3.0;
      g.add(gate);
      break;
    }
    case 'wall': {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.4, 0.7), darkMat);
      wall.position.y = 1.2;
      wall.castShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(5.25, 0.25, 0.75), accentMat);
      trim.position.y = 2.3;
      g.add(wall, trim);
      break;
    }
    case 'tree':
      return buildProceduralObstacleGroup('valley');
    default: {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 3.8, 8), darkMat);
      col.position.y = 1.9;
      col.castShadow = true;
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), accentMat);
      cap.position.y = 4.3;
      g.add(col, cap);
      break;
    }
  }
  return g;
}

function normalizeAndGroundModel(
  obj: THREE.Object3D,
  targetSize: number,
  extraScale: number,
  yOffset: number
) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scaleFactor = (targetSize / maxDim) * extraScale;
  obj.scale.multiplyScalar(scaleFactor);

  const scaledBox = new THREE.Box3().setFromObject(obj);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  obj.position.x -= scaledCenter.x;
  obj.position.z -= scaledCenter.z;
  obj.position.y -= scaledBox.min.y - yOffset;
}

async function loadUploadedAssetObject(asset: UploadedGameAsset): Promise<{
  object: THREE.Object3D;
  animations: THREE.AnimationClip[];
}> {
  const ext = asset.ext.toLowerCase();
  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    return new Promise((resolve, reject) => {
      loader.load(
        asset.objectUrl,
        (gltf) => resolve({ object: gltf.scene, animations: gltf.animations || [] }),
        undefined,
        reject
      );
    });
  }
  if (ext === 'obj') {
    const loader = new OBJLoader();
    return new Promise((resolve, reject) => {
      loader.load(
        asset.objectUrl,
        (obj) => resolve({ object: obj, animations: [] }),
        undefined,
        reject
      );
    });
  }
  if (ext === 'stl') {
    const loader = new STLLoader();
    return new Promise((resolve, reject) => {
      loader.load(
        asset.objectUrl,
        (geo) => {
          geo.computeVertexNormals();
          const mesh = new THREE.Mesh(
            geo,
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.45, roughness: 0.35 })
          );
          const group = new THREE.Group();
          group.add(mesh);
          resolve({ object: group, animations: [] });
        },
        undefined,
        reject
      );
    });
  }
  if (ext === 'fbx') {
    const loader = new FBXLoader();
    return new Promise((resolve, reject) => {
      loader.load(
        asset.objectUrl,
        (fbx) => resolve({ object: fbx, animations: fbx.animations || [] }),
        undefined,
        reject
      );
    });
  }
  throw new Error(`Unsupported 3D format: .${ext}`);
}

export function ThreeGameViewport({
  gameConfig,
  assets,
  onQuickConfigPatch,
}: ThreeGameViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlModeRef = useRef<'play' | 'inspect'>('play');
  const touchMoveRef = useRef({
    x: 0,
    z: 0,
    jump: false,
    attack: false,
    dash: false,
    actionPulse: false,
  });
  const resetFlagRef = useRef(false);

  const [controlMode, setControlMode] = useState<'play' | 'inspect'>('play');
  const [hudScore, setHudScore] = useState(0);
  const [hudHealth, setHudHealth] = useState(100);
  const [hudBossHp, setHudBossHp] = useState<number | null>(null);
  const [hudBossMaxHp, setHudBossMaxHp] = useState(350);
  const [hudGameOver, setHudGameOver] = useState(false);
  const [hudVictory, setHudVictory] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [loadStatus, setLoadStatus] = useState('');

  useEffect(() => {
    controlModeRef.current = controlMode;
  }, [controlMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;

    const scene = new THREE.Scene();
    const lighting = gameConfig.lightingPreset || 'daylight';
    const skyCol = new THREE.Color(
      lighting === 'neon_night'
        ? '#05060f'
        : lighting === 'sunset'
        ? '#291528'
        : lighting === 'cyber_storm'
        ? '#090d1f'
        : gameConfig.skyColor || '#0B1324'
    );
    scene.background = skyCol;
    scene.fog = new THREE.FogExp2(skyCol.getHex(), gameConfig.fogDensity || 0.01);

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 250);
    camera.position.set(0, 7, 13);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = lighting === 'neon_night' ? 1.25 : 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(width, height);

    container.replaceChildren(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Dynamic 3-Point Studio / Atmosphere Lighting
    const hemiSky = lighting === 'sunset' ? 0xfb923c : lighting === 'neon_night' ? 0x38bdf8 : 0x93c5fd;
    const hemi = new THREE.HemisphereLight(hemiSky, 0x1e293b, lighting === 'neon_night' ? 0.55 : 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(
      lighting === 'sunset' ? 0xfdba74 : lighting === 'cyber_storm' ? 0xe879f9 : 0xfffbeb,
      lighting === 'neon_night' ? 1.1 : 1.45
    );
    keyLight.position.set(16, 28, 14);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      const d = 30;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(
      lighting === 'cyber_storm' ? 0x22d3ee : 0x38bdf8,
      0.65
    );
    rimLight.position.set(-14, 12, -16);
    scene.add(rimLight);

    // Ground & Grid
    const groundMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(gameConfig.groundColor || '#172033'),
      roughness: 0.85,
      metalness: 0.1,
    });
    const textureAsset = assets.find((a) => a.role === 'texture');
    if (textureAsset) {
      new THREE.TextureLoader().load(textureAsset.objectUrl, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(8, 8);
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        groundMat.map = tex;
        groundMat.needsUpdate = true;
      });
    }

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const gridColor = lighting === 'neon_night' || lighting === 'cyber_storm' ? 0x06b6d4 : 0x334155;
    const grid = new THREE.GridHelper(90, 36, gridColor, 0x1e293b);
    grid.position.y = 0.02;
    scene.add(grid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.enabled = controlModeRef.current === 'inspect';

    // Hero Container + Action Pivot
    const playerContainer = new THREE.Group();
    const heroPivot = new THREE.Group();
    const proceduralHero = buildProceduralHeroGroup(gameConfig.accentColor || '#F59E0B');
    proceduralHero.shieldAura.visible = Boolean(gameConfig.godMode);
    heroPivot.add(proceduralHero.group);
    playerContainer.add(heroPivot);
    scene.add(playerContainer);

    // Optional Sword Slash Mesh attached to player
    const slashRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.2, 0.08, 8, 28, Math.PI * 1.25),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(gameConfig.accentColor || '#38BDF8'),
        transparent: true,
        opacity: 0.85,
      })
    );
    slashRing.rotation.x = Math.PI / 2;
    slashRing.position.y = 1.1;
    slashRing.visible = false;
    playerContainer.add(slashRing);

    const mapGroup = new THREE.Group();
    scene.add(mapGroup);

    // Scenic Perimeter Obstacles
    const propPlacements = [
      [-14, -12], [15, -10], [-18, 9], [16, 14], [0, -20], [-22, -2], [22, 4],
    ];
    for (const [px, pz] of propPlacements) {
      const obs = buildProceduralObstacleGroup(gameConfig.environment);
      obs.position.set(px, 0, pz);
      mapGroup.add(obs);
    }

    // Jumping Platforms with vertical landing support
    const platforms: Array<{ x: number; y: number; z: number; hw: number; hd: number }> = [];
    if (gameConfig.platformsEnabled !== false) {
      const pCount = Math.max(0, Math.min(16, gameConfig.platformCount ?? 5));
      const platMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.65,
        roughness: 0.3,
      });
      const platEdgeMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(gameConfig.accentColor || '#F59E0B'),
        emissive: new THREE.Color(gameConfig.accentColor || '#F59E0B'),
        emissiveIntensity: 0.35,
      });
      for (let i = 0; i < pCount; i++) {
        const angle = (i / Math.max(1, pCount)) * Math.PI * 1.8;
        const dist = 7 + (i % 3) * 4.5;
        const px = Math.cos(angle) * dist;
        const pz = Math.sin(angle) * dist;
        const py = 1.6 + (i % 4) * 1.3;
        const slab = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.42, 3.8), platMat);
        slab.position.set(px, py - 0.21, pz);
        slab.receiveShadow = true;
        slab.castShadow = true;
        const rim = new THREE.Mesh(new THREE.BoxGeometry(3.92, 0.14, 3.92), platEdgeMat);
        rim.position.set(px, py - 0.35, pz);
        scene.add(slab, rim);
        platforms.push({ x: px, y: py, z: pz, hw: 1.9, hd: 1.9 });
      }
    }

    // AI-Placed Custom 3D Objects
    const animatedWorldObjects: Array<{ group: THREE.Group; type: GameCustomObject['type']; x: number; z: number }> = [];
    for (const cObj of gameConfig.customObjects || []) {
      const built = buildCustomWorldObject(cObj, gameConfig.accentColor || '#38BDF8');
      built.scale.setScalar(cObj.scale || 1);
      built.position.set(cObj.x, cObj.y || 0, cObj.z);
      scene.add(built);
      animatedWorldObjects.push({ group: built, type: cObj.type, x: cObj.x, z: cObj.z });
    }

    // Collectibles
    const collectibles: Array<{ mesh: THREE.Group; collected: boolean }> = [];
    const totalCollectibles = gameConfig.collectibleCount || 8;
    const coinMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(gameConfig.accentColor || '#F59E0B'),
      metalness: 0.9,
      roughness: 0.15,
      emissive: new THREE.Color(gameConfig.accentColor || '#F59E0B'),
      emissiveIntensity: 0.35,
    });
    for (let i = 0; i < totalCollectibles; i++) {
      const cg = new THREE.Group();
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), coinMat);
      crystal.position.y = 1.05;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.05, 8, 20), coinMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 1.05;
      cg.add(crystal, ring);
      const angle = (i / totalCollectibles) * Math.PI * 2;
      const radius = 8 + (i % 3) * 4.5;
      cg.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      scene.add(cg);
      collectibles.push({ mesh: cg, collected: false });
    }

    // Enemies
    const enemies: Array<{
      mesh: THREE.Group;
      angle: number;
      radius: number;
      speed: number;
      hp: number;
      alive: boolean;
    }> = [];
    const totalEnemies = gameConfig.enemyCount ?? 4;
    for (let i = 0; i < totalEnemies; i++) {
      const eg = buildProceduralEnemyGroup();
      const angle = (i / Math.max(1, totalEnemies)) * Math.PI * 2;
      const radius = 10 + i * 2.4;
      eg.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      scene.add(eg);
      enemies.push({ mesh: eg, angle, radius, speed: 0.55 + i * 0.1, hp: 50, alive: true });
    }

    // Optional Boss Enemy
    const bossMaxHp = gameConfig.bossHp || 350;
    let bossHp = bossMaxHp;
    let bossMesh: THREE.Group | null = null;
    if (gameConfig.bossEnabled) {
      bossMesh = buildProceduralBossGroup(gameConfig.accentColor || '#F59E0B');
      bossMesh.position.set(0, 0, -16);
      scene.add(bossMesh);
      setHudBossMaxHp(bossMaxHp);
      setHudBossHp(bossMaxHp);
    } else {
      setHudBossHp(null);
    }

    // Optional Ally Drone Pet
    let allyMesh: THREE.Group | null = null;
    if (gameConfig.allyPetEnabled) {
      allyMesh = buildAllyDroneGroup();
      scene.add(allyMesh);
    }

    // Projectiles Pool (Laser Bolts / Ally Shots)
    const projectiles: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number; isAlly: boolean }> = [];
    const spawnBolt = (origin: THREE.Vector3, dir: THREE.Vector3, colorHex: number, isAlly = false) => {
      const bolt = new THREE.Mesh(
        new THREE.SphereGeometry(isAlly ? 0.18 : 0.24, 8, 8),
        new THREE.MeshBasicMaterial({ color: colorHex })
      );
      bolt.position.copy(origin);
      scene.add(bolt);
      projectiles.push({ mesh: bolt, vel: dir.clone().multiplyScalar(32), life: 1.5, isAlly });
    };

    // Weather Particle System
    let weatherPoints: THREE.Points | null = null;
    const weatherType = gameConfig.weather || 'clear';
    const particleCount = isSoftwareGl ? 180 : 420;
    let weatherPositions: Float32Array | null = null;
    if (weatherType !== 'clear') {
      weatherPositions = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount; i++) {
        weatherPositions[i * 3] = (Math.random() - 0.5) * 70;
        weatherPositions[i * 3 + 1] = Math.random() * 26;
        weatherPositions[i * 3 + 2] = (Math.random() - 0.5) * 70;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(weatherPositions, 3));
      const pColor =
        weatherType === 'snow'
          ? 0xf8fafc
          : weatherType === 'neon_embers'
          ? 0xf59e0b
          : weatherType === 'sandstorm'
          ? 0xd97706
          : 0x38bdf8;
      weatherPoints = new THREE.Points(
        pGeo,
        new THREE.PointsMaterial({
          color: pColor,
          size: weatherType === 'snow' ? 0.35 : 0.24,
          transparent: true,
          opacity: 0.78,
        })
      );
      scene.add(weatherPoints);
    }

    // Load User-Uploaded 3D Models + Clip Animation Support
    const mixers: THREE.AnimationMixer[] = [];
    const heroClips: Record<string, THREE.AnimationAction> = {};
    let activeClipAction: THREE.AnimationAction | null = null;
    let usingCustomHeroModel = false;
    let cancelled = false;

    const switchHeroClip = (desired: 'idle' | 'walk' | 'jump' | 'attack' | 'dance') => {
      const action =
        heroClips[desired] ||
        (desired === 'walk' ? heroClips.run : undefined) ||
        heroClips.idle ||
        heroClips.default;
      if (!action || action === activeClipAction) return;
      if (activeClipAction) activeClipAction.fadeOut(0.18);
      action.reset().fadeIn(0.18).play();
      activeClipAction = action;
    };

    const modelAssets = assets.filter((a) => a.role !== 'texture');
    if (modelAssets.length > 0) {
      setLoadStatus(`Loading ${modelAssets.length} 3D asset(s)...`);
      Promise.all(
        modelAssets.map(async (asset, idx) => {
          const loaded = await loadUploadedAssetObject(asset);
          if (cancelled) return;

          if (asset.role === 'player') {
            heroPivot.clear();
            normalizeAndGroundModel(loaded.object, 2.2, asset.scale, asset.yOffset);
            heroPivot.add(loaded.object);
            usingCustomHeroModel = true;

            if (loaded.animations.length > 0) {
              const mixer = new THREE.AnimationMixer(loaded.object);
              loaded.animations.forEach((clip, cIdx) => {
                const n = clip.name.toLowerCase();
                const act = mixer.clipAction(clip);
                if (cIdx === 0) heroClips.default = act;
                if (/idle|stand|breath/.test(n)) heroClips.idle = act;
                else if (/walk|jog/.test(n)) heroClips.walk = act;
                else if (/run|sprint/.test(n)) heroClips.run = act;
                else if (/jump|flip|fly/.test(n)) heroClips.jump = act;
                else if (/attack|slash|punch|shoot|kick/.test(n)) heroClips.attack = act;
                else if (/dance|emote|wave|groove/.test(n)) heroClips.dance = act;
              });
              mixers.push(mixer);
              switchHeroClip('idle');
            }
          } else if (asset.role === 'map') {
            mapGroup.clear();
            normalizeAndGroundModel(loaded.object, 34, asset.scale, asset.yOffset);
            mapGroup.add(loaded.object);
          } else if (asset.role === 'enemy') {
            for (const e of enemies) {
              e.mesh.clear();
              const clone = loaded.object.clone();
              normalizeAndGroundModel(clone, 1.8, asset.scale, asset.yOffset);
              e.mesh.add(clone);
            }
          } else {
            normalizeAndGroundModel(loaded.object, 3.0, asset.scale, asset.yOffset);
            loaded.object.position.set((idx - 1) * 5, asset.yOffset, -6 - idx * 2);
            mapGroup.add(loaded.object);
          }

          if (asset.role !== 'player' && loaded.animations.length > 0) {
            const mixer = new THREE.AnimationMixer(loaded.object);
            loaded.animations.forEach((clip) => mixer.clipAction(clip).play());
            mixers.push(mixer);
          }
        })
      )
        .then(() => {
          if (!cancelled) setLoadStatus(`${modelAssets.length} custom 3D model(s) active`);
        })
        .catch((err) => {
          if (!cancelled) setLoadStatus(err instanceof Error ? err.message : 'Model load warning');
        });
    } else {
      setLoadStatus(`${(gameConfig.movementStyle || 'walk_run').replace('_', ' ')} Engine Active`);
    }

    // Keyboard Input
    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Loop State
    let playerVy = 0;
    let isGrounded = true;
    let score = 0;
    let health = 100;
    let hitCooldown = 0;
    let attackCooldown = 0;
    let dashTimer = 0;
    let dashCooldown = 0;
    let slashTimer = 0;
    let allyShotTimer = 0;
    let manualEmoteTimer = 0;
    let gameOver = false;
    let victory = false;

    const resetRound = () => {
      playerContainer.position.set(0, 0, 0);
      heroPivot.rotation.set(0, 0, 0);
      heroPivot.position.set(0, 0, 0);
      playerVy = 0;
      isGrounded = true;
      score = 0;
      health = 100;
      hitCooldown = 0;
      dashTimer = 0;
      dashCooldown = 0;
      gameOver = false;
      victory = false;
      collectibles.forEach((c) => {
        c.collected = false;
        c.mesh.visible = true;
      });
      enemies.forEach((e) => {
        e.alive = true;
        e.hp = 50;
        e.mesh.visible = true;
      });
      if (bossMesh) {
        bossHp = bossMaxHp;
        bossMesh.visible = true;
        setHudBossHp(bossMaxHp);
      }
      setHudScore(0);
      setHudHealth(100);
      setHudGameOver(false);
      setHudVictory(false);
    };

    const clock = new THREE.Clock();
    let frameId = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (cancelled) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (cancelled) return;
      const timeScale = gameConfig.timeScale || 1;
      const rawDelta = Math.min(0.05, clock.getDelta());
      const delta = rawDelta * timeScale;
      const elapsed = clock.getElapsedTime();

      if (resetFlagRef.current) {
        resetFlagRef.current = false;
        resetRound();
      }

      mixers.forEach((m) => m.update(delta));

      if (attackCooldown > 0) attackCooldown -= delta;
      if (dashCooldown > 0) dashCooldown -= delta;
      if (dashTimer > 0) dashTimer -= delta;
      if (slashTimer > 0) {
        slashTimer -= delta;
        slashRing.rotation.z += delta * 14;
        if (slashTimer <= 0) slashRing.visible = false;
      }
      if (manualEmoteTimer > 0) manualEmoteTimer -= delta;

      if (controlModeRef.current === 'play' && !gameOver && !victory) {
        controls.enabled = false;

        let moveX = touchMoveRef.current.x;
        let moveZ = touchMoveRef.current.z;
        if (keys['KeyW'] || keys['ArrowUp']) moveZ -= 1;
        if (keys['KeyS'] || keys['ArrowDown']) moveZ += 1;
        if (keys['KeyA'] || keys['ArrowLeft']) moveX -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) moveX += 1;

        const isMoving = moveX * moveX + moveZ * moveZ > 0.001;
        const moveStyle = gameConfig.movementStyle || 'walk_run';

        // Dash Input (Shift / Touch Dash)
        if (
          gameConfig.enableDash !== false &&
          (keys['ShiftLeft'] || keys['ShiftRight'] || touchMoveRef.current.dash) &&
          dashCooldown <= 0
        ) {
          touchMoveRef.current.dash = false;
          dashTimer = 0.25;
          dashCooldown = 1.1;
        }

        // Emote Trigger (F / Touch ACT)
        if (keys['KeyF'] || touchMoveRef.current.actionPulse) {
          touchMoveRef.current.actionPulse = false;
          manualEmoteTimer = 2.0;
        }

        // Attack Trigger (E / Touch ATK)
        const weapon = gameConfig.weaponStyle || 'laser_blaster';
        if ((keys['KeyE'] || touchMoveRef.current.attack) && attackCooldown <= 0 && weapon !== 'none') {
          touchMoveRef.current.attack = false;
          attackCooldown = weapon === 'shockwave' ? 0.9 : 0.32;
          if (usingCustomHeroModel) switchHeroClip('attack');

          if (weapon === 'laser_blaster') {
            _forward.set(Math.sin(playerContainer.rotation.y), 0, Math.cos(playerContainer.rotation.y)).normalize();
            spawnBolt(
              playerContainer.position.clone().add(new THREE.Vector3(0, 1.25, 0)),
              _forward,
              new THREE.Color(gameConfig.accentColor || '#38BDF8').getHex(),
              false
            );
          } else {
            // Sword Slash / Shockwave AoE Damage
            slashRing.visible = true;
            slashRing.scale.setScalar(weapon === 'shockwave' ? 1.85 : 1.0);
            slashTimer = 0.26;
            const hitRadius = weapon === 'shockwave' ? 5.6 : 3.6;
            enemies.forEach((en) => {
              if (en.alive && en.mesh.position.distanceTo(playerContainer.position) < hitRadius) {
                en.hp -= 50;
                if (en.hp <= 0) {
                  en.alive = false;
                  en.mesh.visible = false;
                  score += 150;
                  setHudScore(score);
                }
              }
            });
            if (bossMesh && bossMesh.visible && bossMesh.position.distanceTo(playerContainer.position) < hitRadius + 1.5) {
              bossHp = Math.max(0, bossHp - 55);
              setHudBossHp(bossHp);
              if (bossHp <= 0) {
                bossMesh.visible = false;
                score += 500;
                setHudScore(score);
              }
            }
          }
        }

        _vec3.set(moveX, 0, moveZ);
        let speedMult = 1;
        if (dashTimer > 0) speedMult = moveStyle === 'ninja_dash' ? 2.8 : 2.1;
        else if (moveStyle === 'vehicle_drive') speedMult = 1.45;
        else if (moveStyle === 'mech_stomp') speedMult = 0.85;
        else if (gameConfig.characterAction === 'sprint_boost') speedMult = 1.35;

        if (isMoving) {
          _vec3.normalize();
          const speed = (gameConfig.playerSpeed || 11) * speedMult;
          playerContainer.position.x = THREE.MathUtils.clamp(
            playerContainer.position.x + _vec3.x * speed * delta,
            -38,
            38
          );
          playerContainer.position.z = THREE.MathUtils.clamp(
            playerContainer.position.z + _vec3.z * speed * delta,
            -38,
            38
          );
          const targetYaw = Math.atan2(_vec3.x, _vec3.z);
          playerContainer.rotation.y = THREE.MathUtils.damp(
            playerContainer.rotation.y,
            targetYaw,
            11,
            delta
          );
        }

        // Jump & Hover Physics + Platform Collision
        const jumpPower = gameConfig.jumpForce || 11;
        if (moveStyle === 'hover_fly') {
          const targetHoverY = keys['Space'] || touchMoveRef.current.jump ? 4.2 : 1.4 + Math.sin(elapsed * 3) * 0.25;
          touchMoveRef.current.jump = false;
          playerContainer.position.y = THREE.MathUtils.damp(playerContainer.position.y, targetHoverY, 6, delta);
          isGrounded = true;
        } else {
          if ((keys['Space'] || touchMoveRef.current.jump) && isGrounded) {
            playerVy = jumpPower;
            isGrounded = false;
            touchMoveRef.current.jump = false;
            if (usingCustomHeroModel) switchHeroClip('jump');
          }

          // Floor & Platform support height
          let supportY = 0;
          for (const plat of platforms) {
            if (
              Math.abs(playerContainer.position.x - plat.x) <= plat.hw &&
              Math.abs(playerContainer.position.z - plat.z) <= plat.hd &&
              playerContainer.position.y >= plat.y - 0.6
            ) {
              supportY = Math.max(supportY, plat.y);
            }
          }

          if (!isGrounded || playerContainer.position.y > supportY) {
            playerVy -= (gameConfig.gravity || 22) * delta;
            playerContainer.position.y += playerVy * delta;
            if (playerContainer.position.y <= supportY) {
              playerContainer.position.y = supportY;
              playerVy = 0;
              isGrounded = true;
            }
          }
        }

        // Hero Procedural Pose / Emote / GLB Clip Blending
        const activeEmote: GameCharacterAction =
          manualEmoteTimer > 0 && (gameConfig.characterAction || 'none') === 'none'
            ? 'backflip_spin'
            : gameConfig.characterAction || 'none';

        if (usingCustomHeroModel) {
          if (activeEmote === 'dance_groove') switchHeroClip('dance');
          else if (!isGrounded) switchHeroClip('jump');
          else if (isMoving) switchHeroClip('walk');
          else if (slashTimer <= 0) switchHeroClip('idle');
        }

        if (!usingCustomHeroModel) {
          const stride = isMoving ? Math.sin(elapsed * (dashTimer > 0 ? 22 : 13)) : 0;
          proceduralHero.leftLeg.rotation.x = stride * 0.6;
          proceduralHero.rightLeg.rotation.x = -stride * 0.6;
          proceduralHero.leftArm.rotation.x = -stride * 0.5;
          proceduralHero.rightArm.rotation.x = slashTimer > 0 ? -1.4 : stride * 0.5;

          heroPivot.rotation.set(0, 0, 0);
          heroPivot.position.set(0, 0, 0);

          if (activeEmote === 'dance_groove') {
            heroPivot.position.y = Math.abs(Math.sin(elapsed * 6)) * 0.35;
            heroPivot.rotation.z = Math.sin(elapsed * 6) * 0.16;
            heroPivot.rotation.y = elapsed * 2.5;
            proceduralHero.leftArm.rotation.z = -1.2 + Math.sin(elapsed * 8) * 0.5;
            proceduralHero.rightArm.rotation.z = 1.2 - Math.sin(elapsed * 8) * 0.5;
          } else if (activeEmote === 'backflip_spin' || manualEmoteTimer > 0) {
            const cycle = (elapsed * 1.4) % 1;
            heroPivot.position.y = Math.sin(cycle * Math.PI) * 1.8;
            heroPivot.rotation.x = -cycle * Math.PI * 2;
          } else if (activeEmote === 'fly_patrol') {
            heroPivot.position.y = 1.2 + Math.sin(elapsed * 4) * 0.25;
            heroPivot.rotation.x = isMoving ? 0.35 : 0.08;
          } else if (moveStyle === 'ninja_dash' || dashTimer > 0) {
            heroPivot.rotation.x = isMoving ? 0.32 : 0;
          } else if (moveStyle === 'vehicle_drive') {
            heroPivot.rotation.z = moveX * -0.18;
          }
        } else {
          heroPivot.rotation.set(0, 0, 0);
          heroPivot.position.set(0, 0, 0);
          if (activeEmote === 'backflip_spin' || manualEmoteTimer > 0) {
            const cycle = (elapsed * 1.4) % 1;
            heroPivot.position.y = Math.sin(cycle * Math.PI) * 1.6;
            heroPivot.rotation.x = -cycle * Math.PI * 2;
          } else if (activeEmote === 'dance_groove') {
            heroPivot.rotation.y = Math.sin(elapsed * 4) * 0.6;
          }
        }

        // Camera Modes
        const camMode: GameCameraMode = gameConfig.cameraMode || 'chase';
        if (camMode === 'first_person') {
          const yaw = playerContainer.rotation.y;
          camera.position.set(
            playerContainer.position.x + Math.sin(yaw) * 0.35,
            playerContainer.position.y + 1.9,
            playerContainer.position.z + Math.cos(yaw) * 0.35
          );
          camera.lookAt(
            playerContainer.position.x + Math.sin(yaw) * 12,
            playerContainer.position.y + 1.6,
            playerContainer.position.z + Math.cos(yaw) * 12
          );
        } else if (camMode === 'isometric') {
          _targetPos.set(
            playerContainer.position.x + 12,
            playerContainer.position.y + 14,
            playerContainer.position.z + 12
          );
          camera.position.lerp(_targetPos, 1 - Math.exp(-6 * delta));
          camera.lookAt(playerContainer.position.x, playerContainer.position.y + 1, playerContainer.position.z);
        } else if (camMode === 'cinematic') {
          const orbitAng = elapsed * 0.28;
          _targetPos.set(
            playerContainer.position.x + Math.sin(orbitAng) * 12,
            playerContainer.position.y + 5.5,
            playerContainer.position.z + Math.cos(orbitAng) * 12
          );
          camera.position.lerp(_targetPos, 1 - Math.exp(-4 * delta));
          camera.lookAt(playerContainer.position.x, playerContainer.position.y + 1.4, playerContainer.position.z);
        } else {
          _targetPos.set(
            playerContainer.position.x,
            playerContainer.position.y + 6.5,
            playerContainer.position.z + 11.5
          );
          camera.position.lerp(_targetPos, 1 - Math.exp(-6 * delta));
          camera.lookAt(playerContainer.position.x, playerContainer.position.y + 1.2, playerContainer.position.z);
        }
      } else {
        controls.enabled = true;
        controls.update();
      }

      // Spin Portals/Turrets & Check Ramp Boosts
      for (const wo of animatedWorldObjects) {
        if (wo.type === 'portal' || wo.type === 'ring_gate') {
          wo.group.rotation.y += delta * 0.9;
          if (
            controlModeRef.current === 'play' &&
            Math.hypot(playerContainer.position.x - wo.x, playerContainer.position.z - wo.z) < 2.1
          ) {
            dashTimer = 0.5;
          }
        } else if (wo.type === 'turret') {
          wo.group.rotation.y += delta * 1.1;
        } else if (wo.type === 'ramp') {
          if (
            controlModeRef.current === 'play' &&
            Math.hypot(playerContainer.position.x - wo.x, playerContainer.position.z - wo.z) < 2.6 &&
            playerContainer.position.y < 2.2
          ) {
            playerVy = Math.max(playerVy, 15);
            isGrounded = false;
          }
        }
      }

      // Ally Drone Pet Orbit & Auto-Fire
      if (allyMesh) {
        allyMesh.position.set(
          playerContainer.position.x + Math.cos(elapsed * 2.4) * 2.2,
          playerContainer.position.y + 2.3 + Math.sin(elapsed * 4) * 0.25,
          playerContainer.position.z + Math.sin(elapsed * 2.4) * 2.2
        );
        allyMesh.rotation.y = elapsed * 3;
        allyShotTimer += delta;
        if (allyShotTimer > 1.35 && controlModeRef.current === 'play' && !gameOver && !victory) {
          const targetEnemy = enemies.find((en) => en.alive);
          const aimPos = targetEnemy
            ? targetEnemy.mesh.position
            : bossMesh && bossMesh.visible
            ? bossMesh.position
            : null;
          if (aimPos) {
            allyShotTimer = 0;
            const dir = aimPos.clone().sub(allyMesh.position).setY(0).normalize();
            spawnBolt(allyMesh.position.clone(), dir, 0x38bdf8, true);
          }
        }
      }

      // Update Projectiles
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const p = projectiles[i];
        p.life -= delta;
        p.mesh.position.addScaledVector(p.vel, delta);
        let remove = p.life <= 0;

        if (!remove) {
          for (const en of enemies) {
            if (en.alive && en.mesh.position.distanceTo(p.mesh.position) < 1.35) {
              en.hp -= 35;
              remove = true;
              if (en.hp <= 0) {
                en.alive = false;
                en.mesh.visible = false;
                score += 150;
                setHudScore(score);
              }
              break;
            }
          }
        }

        if (!remove && bossMesh && bossMesh.visible && bossMesh.position.distanceTo(p.mesh.position) < 2.3) {
          bossHp = Math.max(0, bossHp - 35);
          setHudBossHp(bossHp);
          remove = true;
          if (bossHp <= 0) {
            bossMesh.visible = false;
            score += 500;
            setHudScore(score);
          }
        }

        if (remove) {
          scene.remove(p.mesh);
          projectiles.splice(i, 1);
        }
      }

      // Spin Collectibles & Check Pickup
      collectibles.forEach((c, idx) => {
        if (c.collected) return;
        c.mesh.rotation.y = elapsed * 2 + idx;
        c.mesh.position.y = Math.sin(elapsed * 2.5 + idx) * 0.2;
        if (
          controlModeRef.current === 'play' &&
          playerContainer.position.distanceTo(c.mesh.position) < 1.9
        ) {
          c.collected = true;
          c.mesh.visible = false;
          score += 100;
          setHudScore(score);
          if (collectibles.every((item) => item.collected) && (!bossMesh || !bossMesh.visible)) {
            victory = true;
            setHudVictory(true);
          }
        }
      });

      // Move Enemies & Boss
      if (hitCooldown > 0) hitCooldown -= delta;
      enemies.forEach((e) => {
        if (!e.alive) return;
        e.angle += e.speed * delta;
        e.mesh.position.x = Math.cos(e.angle) * e.radius;
        e.mesh.position.z = Math.sin(e.angle) * e.radius;
        e.mesh.rotation.y = -e.angle;
        if (
          !gameConfig.godMode &&
          controlModeRef.current === 'play' &&
          !gameOver &&
          !victory &&
          hitCooldown <= 0 &&
          playerContainer.position.distanceTo(e.mesh.position) < 1.7
        ) {
          hitCooldown = 1.1;
          health = Math.max(0, health - 20);
          setHudHealth(health);
          if (health <= 0) {
            gameOver = true;
            setHudGameOver(true);
          }
        }
      });

      if (bossMesh && bossMesh.visible) {
        const bx = Math.sin(elapsed * 0.45) * 14;
        const bz = -14 + Math.cos(elapsed * 0.45) * 7;
        bossMesh.position.set(bx, Math.sin(elapsed * 2) * 0.25, bz);
        bossMesh.rotation.y += delta * 0.8;
        if (
          !gameConfig.godMode &&
          controlModeRef.current === 'play' &&
          !gameOver &&
          !victory &&
          hitCooldown <= 0 &&
          playerContainer.position.distanceTo(bossMesh.position) < 2.6
        ) {
          hitCooldown = 1.2;
          health = Math.max(0, health - 30);
          setHudHealth(health);
          if (health <= 0) {
            gameOver = true;
            setHudGameOver(true);
          }
        }
      }

      // Weather Animation
      if (weatherPoints && weatherPositions) {
        const fallSpeed =
          weatherType === 'rain' ? 24 : weatherType === 'snow' ? 4.5 : weatherType === 'neon_embers' ? -3.5 : 8;
        for (let i = 0; i < particleCount; i++) {
          weatherPositions[i * 3 + 1] -= fallSpeed * delta;
          if (weatherType === 'sandstorm') weatherPositions[i * 3] += 12 * delta;
          if (weatherPositions[i * 3 + 1] < 0) weatherPositions[i * 3 + 1] = 25;
          if (weatherPositions[i * 3 + 1] > 26) weatherPositions[i * 3 + 1] = 0;
          if (weatherPositions[i * 3] > 35) weatherPositions[i * 3] = -35;
        }
        weatherPoints.geometry.attributes.position.needsUpdate = true;
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    tick();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      renderer.dispose();
    };
  }, [gameConfig, assets]);

  const cycleCameraMode = () => {
    const order: GameCameraMode[] = ['chase', 'first_person', 'isometric', 'cinematic'];
    const current = gameConfig.cameraMode || 'chase';
    const next = order[(order.indexOf(current) + 1) % order.length];
    onQuickConfigPatch?.({ cameraMode: next });
  };

  return (
    <div className="relative w-full h-full min-h-[420px] bg-[#07090E] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" />

      {/* Top HUD (Zero backdrop-filter over WebGL canvas) */}
      <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto rounded-xl border border-slate-700/80 bg-[#0B101B]/95 px-3 py-1.5 flex flex-wrap items-center gap-2.5 text-xs font-mono tabular-nums">
          <span className="font-bold text-amber-300">{gameConfig.title}</span>
          <span className="text-slate-600">·</span>
          <span className="text-emerald-300">Score: {hudScore}</span>
          <span className="text-slate-600">·</span>
          <span className={hudHealth <= 25 ? 'text-rose-400' : 'text-sky-300'}>
            {gameConfig.godMode ? 'GOD SHIELD' : `HP: ${hudHealth}/100`}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {gameConfig.godMode && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2 py-1 text-[10px] font-bold text-amber-200">
              <Shield className="w-3 h-3" />
              GOD MODE
            </span>
          )}
          <span className="rounded-xl border border-slate-700/80 bg-[#0B101B]/95 px-2.5 py-1 text-[11px] text-slate-300">
            {loadStatus}
          </span>
        </div>
      </div>

      {/* Boss HP Bar */}
      {hudBossHp !== null && hudBossHp > 0 && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 w-[260px] sm:w-[320px] rounded-xl border border-rose-500/45 bg-[#0B101B]/95 px-3 py-1.5 space-y-1 pointer-events-none">
          <div className="flex items-center justify-between text-[10px] font-mono text-rose-200">
            <span className="font-bold inline-flex items-center gap-1">
              <Flame className="w-3 h-3 text-rose-400" />
              {gameConfig.bossName || 'Apex Titan Boss'}
            </span>
            <span>
              {hudBossHp}/{hudBossMaxHp}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-rose-500 to-amber-400 transition-all"
              style={{ width: `${Math.round((hudBossHp / Math.max(1, hudBossMaxHp)) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Victory / Game Over Banner */}
      {(hudGameOver || hudVictory) && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#07090E]/85 p-4">
          <div className="max-w-xs w-full rounded-2xl border border-amber-400/40 bg-[#0F1523] p-5 text-center space-y-3">
            <h3 className="text-lg font-bold text-amber-200">
              {hudVictory ? 'Mission Complete!' : 'Game Over'}
            </h3>
            <p className="text-xs font-mono text-slate-300 tabular-nums">
              Final Score: {hudScore}
            </p>
            <button
              type="button"
              onClick={() => {
                resetFlagRef.current = true;
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 cursor-pointer"
            >
              Play Again
            </button>
          </div>
        </div>
      )}

      {/* Mobile Touch D-Pad + Combat / Dash / Emote Buttons */}
      {controlMode === 'play' && !dockCollapsed && (
        <>
          <div className="absolute bottom-20 left-3 flex flex-col items-center gap-1 sm:hidden">
            <button
              type="button"
              onPointerDown={() => {
                touchMoveRef.current.z = -1;
              }}
              onPointerUp={() => {
                touchMoveRef.current.z = 0;
              }}
              className="w-10 h-10 rounded-lg bg-[#0F1523]/95 border border-slate-700 text-xs font-bold text-slate-200"
            >
              ▲
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onPointerDown={() => {
                  touchMoveRef.current.x = -1;
                }}
                onPointerUp={() => {
                  touchMoveRef.current.x = 0;
                }}
                className="w-10 h-10 rounded-lg bg-[#0F1523]/95 border border-slate-700 text-xs font-bold text-slate-200"
              >
                ◀
              </button>
              <button
                type="button"
                onPointerDown={() => {
                  touchMoveRef.current.jump = true;
                }}
                className="w-10 h-10 rounded-lg bg-amber-500/95 text-[10px] font-bold text-slate-950"
              >
                JUMP
              </button>
              <button
                type="button"
                onPointerDown={() => {
                  touchMoveRef.current.x = 1;
                }}
                onPointerUp={() => {
                  touchMoveRef.current.x = 0;
                }}
                className="w-10 h-10 rounded-lg bg-[#0F1523]/95 border border-slate-700 text-xs font-bold text-slate-200"
              >
                ▶
              </button>
            </div>
            <button
              type="button"
              onPointerDown={() => {
                touchMoveRef.current.z = 1;
              }}
              onPointerUp={() => {
                touchMoveRef.current.z = 0;
              }}
              className="w-10 h-10 rounded-lg bg-[#0F1523]/95 border border-slate-700 text-xs font-bold text-slate-200"
            >
              ▼
            </button>
          </div>

          <div className="absolute bottom-20 right-3 flex flex-col gap-1.5 sm:hidden">
            <button
              type="button"
              onPointerDown={() => {
                touchMoveRef.current.attack = true;
              }}
              className="w-12 h-10 rounded-lg bg-rose-500/90 border border-rose-300/40 text-[10px] font-bold text-white inline-flex items-center justify-center gap-1"
            >
              <Swords className="w-3 h-3" />
              ATK
            </button>
            <button
              type="button"
              onPointerDown={() => {
                touchMoveRef.current.dash = true;
              }}
              className="w-12 h-10 rounded-lg bg-sky-500/90 border border-sky-300/40 text-[10px] font-bold text-slate-950 inline-flex items-center justify-center gap-1"
            >
              <Zap className="w-3 h-3" />
              DASH
            </button>
            <button
              type="button"
              onPointerDown={() => {
                touchMoveRef.current.actionPulse = true;
              }}
              className="w-12 h-10 rounded-lg bg-violet-500/90 border border-violet-300/40 text-[10px] font-bold text-white inline-flex items-center justify-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              ACT
            </button>
          </div>
        </>
      )}

      {/* Collapsible Bottom Control Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[96%] flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-slate-700 bg-[#0B101B]/95 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
        >
          {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          {dockCollapsed ? 'Show Controls' : 'Hide Controls'}
        </button>

        {!dockCollapsed && (
          <div className="rounded-xl border border-slate-700/90 bg-[#0B101B]/95 px-2.5 py-2 flex flex-wrap items-center justify-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setControlMode('play')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium whitespace-nowrap cursor-pointer ${
                controlMode === 'play'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              Play
            </button>
            <button
              type="button"
              onClick={() => setControlMode('inspect')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium whitespace-nowrap cursor-pointer ${
                controlMode === 'inspect'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              360°
            </button>
            {onQuickConfigPatch && (
              <button
                type="button"
                onClick={cycleCameraMode}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 whitespace-nowrap cursor-pointer"
                title="Switch 3D Camera Angle"
              >
                <Camera className="w-3.5 h-3.5" />
                {(gameConfig.cameraMode || 'chase').replace('_', ' ')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                touchMoveRef.current.attack = true;
              }}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/30 text-rose-200 whitespace-nowrap cursor-pointer"
            >
              <Swords className="w-3.5 h-3.5" />
              Attack (E)
            </button>
            <button
              type="button"
              onClick={() => {
                touchMoveRef.current.actionPulse = true;
              }}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/20 border border-violet-500/40 hover:bg-violet-500/30 text-violet-200 whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Flip (F)
            </button>
            <button
              type="button"
              onClick={() => {
                resetFlagRef.current = true;
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restart
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
