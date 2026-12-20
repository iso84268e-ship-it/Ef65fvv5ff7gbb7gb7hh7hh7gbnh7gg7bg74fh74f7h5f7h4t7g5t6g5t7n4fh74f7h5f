import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface QiblaKaaba3DProps {
  /** Signed rotation delta from current facing direction to Qibla in degrees (-180..180). */
  relativeAngleDeg: number;
  /** True when user is aligned with Qibla within ±5°. */
  isAligned: boolean;
  /** Active UI dark mode flag to harmonize sky & horizon fog. */
  isDarkTheme?: boolean;
  /** Optional drag callback allowing desktop users to rotate manually without compass sensors. */
  onManualRotateDelta?: (deltaDeg: number) => void;
}

const _camTarget = new THREE.Vector3(0, 1.15, 0);

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createKiswahTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0d0f13';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle silk jacquard chevron & diamond weave
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
  ctx.lineWidth = 1.5;
  const step = 32;
  for (let y = 0; y < 512; y += step) {
    for (let x = 0; x < 512; x += step) {
      ctx.beginPath();
      ctx.moveTo(x + step / 2, y + 3);
      ctx.lineTo(x + step - 3, y + step / 2);
      ctx.lineTo(x + step / 2, y + step - 3);
      ctx.lineTo(x + 3, y + step / 2);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = 'rgba(220, 185, 95, 0.018)';
      ctx.beginPath();
      ctx.arc(x + step / 2, y + step / 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Faint calligraphic bands woven into the black silk
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 2;
  for (let y = 96; y < 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, y + 18);
    ctx.lineTo(512, y + 18);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createHizamTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  // Dark embroidered Kiswah base inside the belt
  ctx.fillStyle = '#0c0d11';
  ctx.fillRect(0, 0, 1024, 192);

  // Outer gold brocade frame
  const goldGrad = ctx.createLinearGradient(0, 0, 0, 192);
  goldGrad.addColorStop(0, '#f3dc93');
  goldGrad.addColorStop(0.5, '#cf9b33');
  goldGrad.addColorStop(1, '#9d7018');

  ctx.fillStyle = goldGrad;
  ctx.fillRect(0, 0, 1024, 20);
  ctx.fillRect(0, 172, 1024, 20);
  ctx.fillRect(0, 30, 1024, 5);
  ctx.fillRect(0, 157, 1024, 5);

  // Cartouche border dividers
  for (let i = 0; i < 4; i++) {
    const x = i * 256;
    ctx.strokeStyle = goldGrad;
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 12, 42, 232, 108);

    // Ornate scalloped inner corners
    ctx.fillStyle = '#e2be62';
    ctx.beginPath();
    ctx.arc(x + 28, 96, 6, 0, Math.PI * 2);
    ctx.arc(x + 228, 96, 6, 0, Math.PI * 2);
    ctx.fill();

    // Stylized geometric calligraphic strokes
    ctx.strokeStyle = '#f2da8d';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 54, 114);
    ctx.quadraticCurveTo(x + 86, 64, x + 118, 104);
    ctx.quadraticCurveTo(x + 148, 134, x + 178, 86);
    ctx.quadraticCurveTo(x + 194, 62, x + 206, 102);
    ctx.stroke();

    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x + 68, 72);
    ctx.lineTo(x + 68, 118);
    ctx.moveTo(x + 104, 64);
    ctx.lineTo(x + 104, 100);
    ctx.moveTo(x + 142, 66);
    ctx.lineTo(x + 142, 108);
    ctx.moveTo(x + 188, 74);
    ctx.lineTo(x + 188, 118);
    ctx.stroke();

    // Diamond diacritic accents
    ctx.fillStyle = '#f6e3a4';
    [82, 126, 162].forEach((dx) => {
      ctx.beginPath();
      ctx.moveTo(x + dx, 58);
      ctx.lineTo(x + dx + 4.5, 64);
      ctx.lineTo(x + dx, 70);
      ctx.lineTo(x + dx - 4.5, 64);
      ctx.closePath();
      ctx.fill();
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createDoorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 256, 384);
  bg.addColorStop(0, '#f4da8b');
  bg.addColorStop(0.5, '#c8952e');
  bg.addColorStop(1, '#8c6112');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 384);

  // Double leaf recess
  ctx.strokeStyle = '#5a3d0a';
  ctx.lineWidth = 5;
  ctx.strokeRect(12, 12, 232, 360);
  ctx.beginPath();
  ctx.moveTo(128, 12);
  ctx.lineTo(128, 372);
  ctx.stroke();

  // Ornate arch crest & lower medallions
  [68, 188].forEach((cx) => {
    ctx.fillStyle = '#4f3509';
    ctx.fillRect(cx - 42, 46, 84, 72);
    ctx.strokeStyle = '#fae5a6';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 38, 50, 76, 64);

    ctx.beginPath();
    ctx.arc(cx, 192, 32, 0, Math.PI * 2);
    ctx.fillStyle = '#f8e39e';
    ctx.fill();
    ctx.strokeStyle = '#6c490c';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, 192, 18, 0, Math.PI * 2);
    ctx.strokeStyle = '#6c490c';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#4f3509';
    ctx.fillRect(cx - 40, 268, 80, 72);
    ctx.strokeStyle = '#f7e19c';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 36, 272, 72, 64);
  });

  // Ring knockers
  ctx.strokeStyle = '#4f3509';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(106, 232, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(150, 232, 8, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createMatafTexture(maxAnisotropy: number, isDark: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const c = 512;

  const baseGrad = ctx.createRadialGradient(c, c, 80, c, c, 512);
  if (isDark) {
    baseGrad.addColorStop(0, '#cfc7b7');
    baseGrad.addColorStop(0.55, '#aba293');
    baseGrad.addColorStop(0.88, '#6e6a63');
    baseGrad.addColorStop(1, '#313835');
  } else {
    baseGrad.addColorStop(0, '#fbf8f1');
    baseGrad.addColorStop(0.55, '#ece4d4');
    baseGrad.addColorStop(0.88, '#dcd2be');
    baseGrad.addColorStop(1, '#c8bca6');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle concentric marble tawaf guidance rings
  [175, 225, 275, 325, 375, 425, 468].forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx === 5 ? 'rgba(14, 90, 74, 0.35)' : 'rgba(140, 118, 78, 0.22)';
    ctx.lineWidth = idx === 5 ? 4 : 2;
    ctx.stroke();
  });

  // Radial marble tile joints
  for (let i = 0; i < 36; i++) {
    const a = (i * Math.PI * 2) / 36;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 140, c + Math.sin(a) * 140);
    ctx.lineTo(c + Math.cos(a) * 468, c + Math.sin(a) * 468);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(130, 110, 70, 0.22)' : 'rgba(130, 110, 70, 0.1)';
    ctx.lineWidth = i % 3 === 0 ? 2 : 1;
    ctx.stroke();
  }

  // Outer brass compass ticks
  for (let deg = 0; deg < 360; deg += 5) {
    const a = ((deg - 90) * Math.PI) / 180;
    const isMajor = deg % 90 === 0;
    const isMid = deg % 30 === 0;
    const r0 = isMajor ? 430 : isMid ? 444 : 454;
    const r1 = 468;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.strokeStyle = isMajor ? '#0e5a4a' : isMid ? '#9b7421' : 'rgba(140, 110, 50, 0.45)';
    ctx.lineWidth = isMajor ? 6 : isMid ? 3 : 1.5;
    ctx.stroke();
  }

  // Arabic cardinal markers around the outer ring
  ctx.font = 'bold 34px "Amiri", "Tajawal", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cardinals: Array<{ label: string; deg: number; color: string }> = [
    { label: 'ش', deg: 0, color: '#0e5a4a' },
    { label: 'شر', deg: 90, color: '#7a5d22' },
    { label: 'ج', deg: 180, color: '#7a5d22' },
    { label: 'غ', deg: 270, color: '#7a5d22' },
  ];
  cardinals.forEach(({ label, deg, color }) => {
    const a = ((deg - 90) * Math.PI) / 180;
    ctx.fillStyle = color;
    ctx.fillText(label, c + Math.cos(a) * 400, c + Math.sin(a) * 400);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 124);
  grad.addColorStop(0, 'rgba(10, 8, 6, 0.52)');
  grad.addColorStop(0.55, 'rgba(10, 8, 6, 0.22)');
  grad.addColorStop(1, 'rgba(10, 8, 6, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const QiblaKaaba3D: React.FC<QiblaKaaba3DProps> = ({
  relativeAngleDeg,
  isAligned,
  isDarkTheme = false,
  onManualRotateDelta,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const propsRef = useRef({
    relativeAngleDeg,
    isAligned,
    isDarkTheme,
    onManualRotateDelta,
  });
  propsRef.current = { relativeAngleDeg, isAligned, isDarkTheme, onManualRotateDelta };

  const triggerRenderRef = useRef<(() => void) | null>(null);
  const updateThemeRef = useRef<((dark: boolean) => void) | null>(null);

  useEffect(() => {
    updateThemeRef.current?.(isDarkTheme);
    triggerRenderRef.current?.();
  }, [relativeAngleDeg, isAligned, isDarkTheme]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 260);
    const height = Math.max(container.clientHeight, 260);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

    const scene = new THREE.Scene();
    const initialBg = propsRef.current.isDarkTheme ? 0x0f1a16 : 0xf4eee0;
    scene.background = new THREE.Color(initialBg);
    scene.fog = new THREE.FogExp2(initialBg, 0.036);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 80);

    // Warm/cool studio 3-point lighting rig
    const hemiLight = new THREE.HemisphereLight(0xdfe9f5, 0xbfa987, 1.05);
    hemiLight.position.set(0, 14, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    keyLight.position.set(6.5, 9.5, 6.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 26;
    const d = 6;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd2e4ff, 1.0);
    rimLight.position.set(-6, 5.5, -5.5);
    scene.add(rimLight);

    const doorGlowLight = new THREE.PointLight(0xffd680, 1.4, 5, 2);
    doorGlowLight.position.set(1.5, 1.5, 0.5);
    scene.add(doorGlowLight);

    // Track disposable assets
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      textures.push(t);
      return t;
    };

    const kiswahTex = trackTex(createKiswahTexture(maxAnisotropy));
    const hizamTex = trackTex(createHizamTexture(maxAnisotropy));
    const doorTex = trackTex(createDoorTexture(maxAnisotropy));
    const matafLightTex = trackTex(createMatafTexture(maxAnisotropy, false));
    const matafDarkTex = trackTex(createMatafTexture(maxAnisotropy, true));
    const shadowTex = trackTex(createContactShadowTexture());

    // World pivot that rotates cleanly toward Qibla relative to viewer heading
    const compassGroup = new THREE.Group();
    scene.add(compassGroup);

    // 1. Mataf Courtyard Base Plinth & Disc
    const plinthMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: propsRef.current.isDarkTheme ? 0x263530 : 0xd5c9b2,
        roughness: 0.72,
        metalness: 0.08,
      })
    );
    const plinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.55, 4.78, 0.28, 64)), plinthMat);
    plinth.position.y = -0.14;
    plinth.receiveShadow = true;
    compassGroup.add(plinth);

    const matafMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: propsRef.current.isDarkTheme ? matafDarkTex : matafLightTex,
        roughness: 0.42,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const matafDisc = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.42, 4.42, 0.06, 64)), matafMat);
    matafDisc.position.y = 0.01;
    matafDisc.receiveShadow = true;
    compassGroup.add(matafDisc);

    // Outer brass compass rim
    const goldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdcb352,
        metalness: 0.92,
        roughness: 0.22,
      })
    );
    const darkBronzeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7d5d1b,
        metalness: 0.85,
        roughness: 0.34,
      })
    );
    const rimRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.44, 0.065, 16, 80)), goldMat);
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.04;
    compassGroup.add(rimRing);

    // Soft radial contact shadow directly beneath the Kaaba
    const shadowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.46,
      })
    );
    const shadowPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.8, 4.8)), shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.045;
    compassGroup.add(shadowPlane);

    // 2. Kaaba Sanctuary Group (grounded flush at Y = 0.04)
    const kaabaGroup = new THREE.Group();
    kaabaGroup.position.y = 0.04;
    compassGroup.add(kaabaGroup);

    const marbleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf1ece1,
        roughness: 0.32,
        metalness: 0.05,
      })
    );

    // Al-Shadharwan stepped marble base
    const shadhBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.38, 0.14, 2.08)), marbleMat);
    shadhBase.position.y = 0.07;
    shadhBase.castShadow = true;
    shadhBase.receiveShadow = true;
    kaabaGroup.add(shadhBase);

    const shadhStep = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.22, 0.11, 1.92)), marbleMat);
    shadhStep.position.y = 0.18;
    shadhStep.castShadow = true;
    shadhStep.receiveShadow = true;
    kaabaGroup.add(shadhStep);

    // Main Kiswah-covered masonry body (authentic proportion ~12.8 x 11 x 13 m)
    const kiswahMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: kiswahTex,
        color: 0xffffff,
        roughness: 0.84,
        metalness: 0.08,
      })
    );
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 2.38, 1.82)), kiswahMat);
    body.position.y = 0.22 + 1.19;
    body.castShadow = true;
    body.receiveShadow = true;
    kaabaGroup.add(body);

    // Flat pale marble roof recessed slightly inside parapet
    const roof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.94, 0.05, 1.66)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.65, metalness: 0.02 }))
    );
    roof.position.y = 2.61;
    roof.receiveShadow = true;
    kaabaGroup.add(roof);

    // Roofline marble cornice & gilded trim band
    const cornice = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.16, 0.06, 1.88)), darkBronzeMat);
    cornice.position.y = 2.6;
    kaabaGroup.add(cornice);

    const topGoldTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.17, 0.03, 1.89)), goldMat);
    topGoldTrim.position.y = 2.64;
    kaabaGroup.add(topGoldTrim);

    // Golden Hizam calligraphy belt wrapping upper third of all four sides
    const hizamMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: hizamTex,
        roughness: 0.34,
        metalness: 0.72,
      })
    );
    const hizamBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.125, 0.36, 1.845)), hizamMat);
    hizamBand.position.y = 1.98;
    kaabaGroup.add(hizamBand);

    // Lower subtle woven gold rope trim near base of Kiswah
    const lowerBelt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.118, 0.05, 1.838)), goldMat);
    lowerBelt.position.y = 0.56;
    kaabaGroup.add(lowerBelt);

    // Bab al-Kaaba (Golden double doors on the front +X face)
    const doorFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.96, 0.58)), darkBronzeMat);
    doorFrame.position.set(1.06, 1.06, 0.16);
    kaabaGroup.add(doorFrame);

    const doorPanel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.06, 0.86, 0.48)),
      trackMat(
        new THREE.MeshStandardMaterial({
          map: doorTex,
          roughness: 0.24,
          metalness: 0.88,
        })
      )
    );
    doorPanel.position.set(1.08, 1.06, 0.16);
    kaabaGroup.add(doorPanel);

    // Al-Sitarah (ornate curtain medallion panel above the door)
    const sitarah = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.3, 0.54)), hizamMat);
    sitarah.position.set(1.068, 1.66, 0.16);
    kaabaGroup.add(sitarah);

    // Corner Qandil gold medallions on each face
    const medGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 20));
    [
      [1.065, 1.48, -0.52, 0, Math.PI / 2],
      [1.065, 1.48, 0.68, 0, Math.PI / 2],
      [-1.065, 1.48, -0.45, 0, Math.PI / 2],
      [-1.065, 1.48, 0.45, 0, Math.PI / 2],
    ].forEach(([mx, my, mz, rx, rz]) => {
      const m = new THREE.Mesh(medGeo, goldMat);
      m.position.set(mx, my, mz);
      m.rotation.set(rx, 0, rz);
      kaabaGroup.add(m);
    });

    // Hajar al-Aswad (Black Stone) inside sculpted oval silver housing on front-right corner
    const silverMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6ebef,
        metalness: 0.94,
        roughness: 0.18,
      })
    );
    const stoneBezel = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.11, 0.03, 14, 24)), silverMat);
    stoneBezel.position.set(1.05, 0.72, 0.91);
    stoneBezel.rotation.y = Math.PI / 4;
    kaabaGroup.add(stoneBezel);

    const blackStone = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.075, 16, 16)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.25, metalness: 0.3 }))
    );
    blackStone.position.set(1.06, 0.72, 0.91);
    kaabaGroup.add(blackStone);

    // Meezab al-Rahmah (Golden rainwater spout projecting toward Hijr Ismail on -Z side)
    const meezab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.09, 0.56)), goldMat);
    meezab.position.set(0, 2.57, -1.1);
    meezab.castShadow = true;
    kaabaGroup.add(meezab);

    // 3. Hijr Ismail (Hatim) semicircular low marble wall on -Z side
    const hatimShape = new THREE.Shape();
    hatimShape.absarc(0, 0, 1.38, Math.PI, Math.PI * 2, false);
    hatimShape.absarc(0, 0, 1.2, Math.PI * 2, Math.PI, true);
    const hatimGeo = trackGeo(
      new THREE.ExtrudeGeometry(hatimShape, {
        depth: 0.42,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.025,
        bevelThickness: 0.025,
      })
    );
    hatimGeo.rotateX(Math.PI / 2);
    const hatim = new THREE.Mesh(hatimGeo, marbleMat);
    hatim.position.set(0, 0.44, -1.14);
    hatim.castShadow = true;
    hatim.receiveShadow = true;
    kaabaGroup.add(hatim);

    // Small brass lantern finials capping the ends of Hijr Ismail
    const finialGeo = trackGeo(new THREE.SphereGeometry(0.055, 14, 14));
    [-1.29, 1.29].forEach((fx) => {
      const f = new THREE.Mesh(finialGeo, goldMat);
      f.position.set(fx, 0.5, -1.14);
      kaabaGroup.add(f);
    });

    // 4. Maqam Ibrahim gilded domed pavilion resting near Bab al-Kaaba
    const maqamGroup = new THREE.Group();
    maqamGroup.position.set(2.35, 0.04, 0.52);
    const maqamBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.14, 8)), marbleMat);
    maqamBase.position.y = 0.07;
    maqamGroup.add(maqamBase);
    const maqamBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.17, 0.18, 0.36, 8)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xd9be74,
          metalness: 0.78,
          roughness: 0.28,
        })
      )
    );
    maqamBody.position.y = 0.32;
    maqamGroup.add(maqamBody);
    const maqamDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2)), goldMat);
    maqamDome.position.y = 0.5;
    maqamGroup.add(maqamDome);
    const maqamSpire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.03, 0.16, 10)), goldMat);
    maqamSpire.position.y = 0.74;
    maqamGroup.add(maqamSpire);
    compassGroup.add(maqamGroup);

    // 5. Luminous Qibla Alignment Ring & Directional Pointer Arrow
    const ringMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0e5a4a,
        emissive: 0x0e5a4a,
        emissiveIntensity: 0.25,
        metalness: 0.6,
        roughness: 0.25,
        transparent: true,
        opacity: 0.9,
      })
    );
    const pointerGroup = new THREE.Group();
    scene.add(pointerGroup);

    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.55);
    arrowShape.lineTo(-0.34, -0.2);
    arrowShape.lineTo(0, -0.02);
    arrowShape.lineTo(0.34, -0.2);
    arrowShape.closePath();

    const arrowGeo = trackGeo(
      new THREE.ExtrudeGeometry(arrowShape, {
        depth: 0.08,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 2,
      })
    );
    arrowGeo.rotateX(-Math.PI / 2);
    const qiblaArrow = new THREE.Mesh(arrowGeo, ringMat);
    qiblaArrow.position.set(0, 0.06, -4.92);
    pointerGroup.add(qiblaArrow);

    const alignmentHalo = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(4.62, 0.035, 12, 80)),
      ringMat
    );
    alignmentHalo.rotation.x = Math.PI / 2;
    alignmentHalo.position.y = 0.07;
    scene.add(alignmentHalo);

    // Theme updater without tearing down WebGL context
    updateThemeRef.current = (dark: boolean) => {
      const bgHex = dark ? 0x0f1a16 : 0xf4eee0;
      scene.background = new THREE.Color(bgHex);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.setHex(bgHex);
      }
      matafMat.map = dark ? matafDarkTex : matafLightTex;
      matafMat.needsUpdate = true;
      plinthMat.color.setHex(dark ? 0x263530 : 0xd5c9b2);
      hemiLight.intensity = dark ? 0.92 : 1.1;
      keyLight.intensity = dark ? 2.0 : 2.3;
    };

    // Interactive orbit & compass smoothing state
    let currentYaw = THREE.MathUtils.degToRad(-propsRef.current.relativeAngleDeg);
    let userOrbitYaw = 0;
    let userOrbitPitch = 0.48; // ~27.5° elevated sacred view
    let isDragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const targetYaw = THREE.MathUtils.degToRad(-propsRef.current.relativeAngleDeg);
      // Shortest-path angular wrap damping
      let yawDelta = targetYaw - currentYaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      currentYaw = isSoftwareGl
        ? targetYaw
        : currentYaw + yawDelta * (1 - Math.exp(-8 * dt));

      compassGroup.rotation.y = currentYaw + userOrbitYaw;
      pointerGroup.rotation.y = currentYaw + userOrbitYaw;

      const aligned = propsRef.current.isAligned;
      ringMat.color.setHex(aligned ? 0x10b981 : 0xdcb352);
      ringMat.emissive.setHex(aligned ? 0x059669 : 0x7c5b14);
      ringMat.emissiveIntensity = aligned ? 0.85 : 0.25;

      const radius = 10.6;
      const clampedPitch = THREE.MathUtils.clamp(userOrbitPitch, 0.22, 1.15);
      camera.position.set(
        Math.sin(0) * Math.cos(clampedPitch) * radius,
        Math.sin(clampedPitch) * radius + 1.0,
        Math.cos(0) * Math.cos(clampedPitch) * radius
      );
      camera.lookAt(_camTarget);

      renderer.render(scene, camera);

      const needsMore = Math.abs(yawDelta) > 0.002 && !isSoftwareGl;
      return needsMore;
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const needsMore = drawFrame(now);
        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || needsMore)) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    triggerRenderRef.current = requestRender;

    // Pre-warm shaders once on real GPUs
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    // Pointer drag interaction (rotate smoothly around 3D Kaaba)
    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;

      if (propsRef.current.onManualRotateDelta) {
        propsRef.current.onManualRotateDelta(dx * 0.45);
      } else {
        userOrbitYaw += dx * 0.009;
      }
      userOrbitPitch = THREE.MathUtils.clamp(userOrbitPitch + dy * 0.005, 0.22, 1.15);
      requestRender();
    };

    const onPointerUp = (e: PointerEvent) => {
      isDragging = false;
      renderer.domElement.releasePointerCapture?.(e.pointerId);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(container.clientWidth, 240);
      const h = Math.max(container.clientHeight, 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      requestRender();
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      triggerRenderRef.current = null;
      updateThemeRef.current = null;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  if (webglFailed) {
    return (
      <div className="w-full h-72 rounded-md border border-[var(--line)] bg-[var(--surface-2)] flex flex-col items-center justify-center gap-2 p-6 text-center">
        <div
          className="w-20 h-20 rounded-sm bg-[#101216] border-2 border-[var(--gold)] flex items-center justify-center transition-transform duration-300"
          style={{ transform: `rotate(${relativeAngleDeg}deg)` }}
        >
          <div className="w-full h-2.5 bg-[var(--gold)] -mt-7" />
        </div>
        <p className="text-xs text-[var(--ink-2)]">
          تعذّر تشغيل العرض ثلاثي الأبعاد على هذا الجهاز — يمكنك استخدام وضع البوصلة الكلاسيكية.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="w-full h-80 sm:h-96 rounded-md overflow-hidden border border-[var(--line)] bg-[var(--surface-2)] cursor-grab active:cursor-grabbing select-none"
      aria-label="عرض ثلاثي الأبعاد للكعبة المشرفة واتجاه القبلة"
    />
  );
};
