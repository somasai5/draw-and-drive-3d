import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { buildDrawnCarMesh, buildDrawStudioEnv } from '../utils/drawCar3D';
import { buildCarProfileFromStroke, STARTER_STROKES } from '../utils/drawCarGeometry';

export default function HomeScene3D({ paintId = 'cobalt', presetKey = 'coupe' }) {
  const hostRef = useRef(null);
  const carHolderRef = useRef(null);
  const carMeshRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0 });

  // Build WebGL 3D showroom once
  useEffect(() => {
    const container = hostRef.current;
    if (!container) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      return undefined;
    }

    const w = Math.max(320, container.clientWidth || window.innerWidth);
    const h = Math.max(320, container.clientHeight || window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#040814');
    scene.fog = new THREE.FogExp2('#040814', 0.022);

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 120);
    camera.position.set(4.8, 2.35, 6.4);

    // Studio PBR environment reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = buildDrawStudioEnv();
    const envRT = pmrem.fromScene(envScene, 0.04);
    envScene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    scene.environment = envRT.texture;
    pmrem.dispose();

    // Key, rim, and underglow lighting
    const hemi = new THREE.HemisphereLight('#7dd3fc', '#0b1120', 0.75);
    const keyLight = new THREE.DirectionalLight('#f8fafc', 2.2);
    keyLight.position.set(6, 9, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.03;
    const rimLight = new THREE.DirectionalLight('#38bdf8', 2.4);
    rimLight.position.set(-7, 4, -6);
    const amberLight = new THREE.PointLight('#f59e0b', 1.6, 18);
    amberLight.position.set(4, 2.5, -4);
    scene.add(hemi, keyLight, rimLight, amberLight);

    // Reflective dark floor + neon grid
    const floorGeo = new THREE.CircleGeometry(38, 48);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#060b18',
      roughness: 0.22,
      metalness: 0.75,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(64, 32, '#0ea5e9', '#13213d');
    grid.position.y = 0.025;
    if (Array.isArray(grid.material)) {
      grid.material.forEach((m) => { m.transparent = true; m.opacity = 0.36; });
    } else {
      grid.material.transparent = true;
      grid.material.opacity = 0.36;
    }
    scene.add(grid);

    // Dual-ring carbon turntable stage
    const stageGrp = new THREE.Group();
    const plinthGeo = new THREE.CylinderGeometry(2.65, 2.85, 0.22, 48);
    const plinthMat = new THREE.MeshStandardMaterial({ color: '#0b1224', roughness: 0.35, metalness: 0.8 });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = 0.11;
    plinth.receiveShadow = true;
    stageGrp.add(plinth);

    const ringGeo = new THREE.TorusGeometry(2.72, 0.045, 10, 64);
    ringGeo.rotateX(Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.23;
    stageGrp.add(ring);

    const outerRingGeo = new THREE.TorusGeometry(3.45, 0.025, 8, 64);
    outerRingGeo.rotateX(Math.PI * 0.5);
    const outerRingMat = new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.6 });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.position.y = 0.06;
    stageGrp.add(outerRing);
    scene.add(stageGrp);

    // Background 3D skyline silhouettes + stunt rings
    const bgGrp = new THREE.Group();
    const bldGeo = new THREE.BoxGeometry(1, 1, 1);
    const bldMat = new THREE.MeshStandardMaterial({
      color: '#0b162e',
      emissive: '#0c234a',
      emissiveIntensity: 0.5,
      roughness: 0.4,
      metalness: 0.6,
    });
    const winLineMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.35 });
    for (let i = 0; i < 22; i++) {
      const angle = (i / 22) * Math.PI * 2;
      const dist = 16 + (i % 3) * 4.5;
      const bh = 4 + (i * 3.7 % 11);
      const bw = 1.6 + (i % 3) * 0.6;
      const bld = new THREE.Mesh(bldGeo, bldMat);
      bld.scale.set(bw, bh, bw);
      bld.position.set(Math.cos(angle) * dist, bh * 0.5, Math.sin(angle) * dist);
      bgGrp.add(bld);
      if (i % 2 === 0) {
        const crown = new THREE.Mesh(bldGeo, winLineMat);
        crown.scale.set(bw * 1.03, 0.14, bw * 1.03);
        crown.position.set(bld.position.x, bh - 0.35, bld.position.z);
        bgGrp.add(crown);
      }
    }
    // Floating stunt arch behind the stage
    const stuntArchGeo = new THREE.TorusGeometry(4.2, 0.09, 10, 48);
    const stuntArchMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.42 });
    const stuntArch = new THREE.Mesh(stuntArchGeo, stuntArchMat);
    stuntArch.position.set(-4.5, 3.2, -7.5);
    stuntArch.rotation.y = 0.5;
    bgGrp.add(stuntArch);
    scene.add(bgGrp);

    // Drifting 3D energy motes
    const moteCount = 140;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 3.5 + Math.random() * 18;
      motePos[i * 3] = Math.cos(a) * r;
      motePos[i * 3 + 1] = 0.3 + Math.random() * 7.5;
      motePos[i * 3 + 2] = Math.sin(a) * r;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDpr: { value: Math.min(window.devicePixelRatio || 1, 1.75) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float uTime;
        uniform float uDpr;
        varying float vSeed;
        void main() {
          vec3 p = position;
          vSeed = p.x * 0.37 + p.z * 0.53;
          p.y += sin(uTime * 1.15 + vSeed * 2.0) * 0.38;
          p.x += cos(uTime * 0.65 + p.y) * 0.16;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(24.0 * uDpr / max(1.0, -mv.z), 2.0, 14.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying float vSeed;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float glow = smoothstep(0.5, 0.06, d);
          vec3 col = mix(vec3(0.22, 0.74, 0.97), vec3(0.98, 0.75, 0.14), 0.5 + 0.5 * sin(vSeed + uTime * 0.8));
          gl_FragColor = vec4(col, glow * 0.68);
        }
      `,
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    scene.add(motes);

    // Car holder on turntable
    const carHolder = new THREE.Group();
    carHolder.position.y = 0.22;
    scene.add(carHolder);
    carHolderRef.current = carHolder;

    // Initial car
    const prof = buildCarProfileFromStroke(STARTER_STROKES[presetKey] || STARTER_STROKES.coupe);
    const initialCar = buildDrawnCarMesh(prof, paintId, { turret: false });
    carHolder.add(initialCar);
    carMeshRef.current = initialCar;

    const onResize = () => {
      if (!container) return;
      const nw = Math.max(320, container.clientWidth || window.innerWidth);
      const nh = Math.max(320, container.clientHeight || window.innerHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    const onPointerMove = (e) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      pointerRef.current.x = nx;
      pointerRef.current.y = ny;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    let rafId = 0;
    let last = performance.now();
    let t = 0;

    const animate = (now) => {
      rafId = requestAnimationFrame(animate);
      if (document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!reducedMotion) {
        t += dt;
        moteMat.uniforms.uTime.value = t;
        carHolder.rotation.y += dt * 0.38;
        motes.rotation.y -= dt * 0.06;
        stuntArch.rotation.z = Math.sin(t * 0.7) * 0.08;
        if (carMeshRef.current) {
          for (const wMesh of carMeshRef.current.userData.wheels || []) {
            wMesh.rotation.x -= dt * 4.5;
          }
          for (const fl of carMeshRef.current.userData.flames || []) {
            fl.visible = true;
            fl.scale.set(0.85, 0.75 + Math.sin(t * 28) * 0.25, 0.85);
          }
        }
      }

      const isDesktop = window.innerWidth >= 880;
      const targetCamX = (isDesktop ? 4.4 : 4.8) + (reducedMotion ? 0 : pointerRef.current.x * 0.65);
      const targetCamY = (isDesktop ? 2.25 : 2.65) - (reducedMotion ? 0 : pointerRef.current.y * 0.3);
      camera.position.x += (targetCamX - camera.position.x) * 0.06;
      camera.position.y += (targetCamY - camera.position.y) * 0.06;
      // Offset look target slightly right on desktop so the car sits cleanly on the left showcase side
      camera.lookAt(isDesktop ? 1.45 : 0, isDesktop ? 0.85 : 0.45, 0);

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      carHolderRef.current = null;
      carMeshRef.current = null;
    };
  }, []);

  // Swap live 3D car when paint or preset changes
  useEffect(() => {
    const holder = carHolderRef.current;
    if (!holder) return;
    if (carMeshRef.current) {
      holder.remove(carMeshRef.current);
      carMeshRef.current.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
    const prof = buildCarProfileFromStroke(STARTER_STROKES[presetKey] || STARTER_STROKES.coupe);
    const nextCar = buildDrawnCarMesh(prof, paintId, { turret: false });
    holder.add(nextCar);
    carMeshRef.current = nextCar;
  }, [paintId, presetKey]);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none',
      }}
    />
  );
}
