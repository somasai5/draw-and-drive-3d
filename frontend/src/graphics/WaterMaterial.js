/**
 * WaterMaterial.js — Dual-scrolling normal-map + Fresnel sky-reflection water material.
 */
import * as THREE from 'three';

export function createWaterNormalTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const h = (x, y) =>
    Math.sin(x * 0.098 + y * 0.049) * 0.5 +
    Math.cos(x * 0.196 - y * 0.147) * 0.3 +
    Math.sin((x + y) * 0.294) * 0.2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h((x + 1) % size, y) - h((x - 1 + size) % size, y)) * 1.8;
      const dy = (h(x, (y + 1) % size) - h(x, (y - 1 + size) % size)) * 1.8;
      const len = Math.hypot(dx, dy, 1);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 10);
  tex.anisotropy = 4;
  return tex;
}

export function createHarborWaterMaterial(normalMap) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#0b465c',
    roughness: 0.28,
    metalness: 0.06,
    clearcoat: 0.45,
    clearcoatRoughness: 0.26,
    normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    envMapIntensity: 1.0,
  });

  mat.userData.uTime = { value: 0 };
  mat.userData.uQuality = { value: 1 };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = mat.userData.uTime;
    shader.uniforms.uWaterQuality = mat.userData.uQuality;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWaterWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uWaterTime;\nuniform float uWaterQuality;\nvarying vec3 vWaterWorldPos;'
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
        float fresnel = pow(1.0 - clamp(viewDirW.y, 0.0, 1.0), 3.2);
        vec3 shallowCol = vec3(0.08, 0.42, 0.52);
        vec3 deepCol = vec3(0.03, 0.18, 0.28);
        vec3 skyTint = vec3(0.58, 0.76, 0.90);
        // Shoreline proximity to harbor quay walls (z = -120 and x = 136)
        float distZ = abs(vWaterWorldPos.z + 120.0);
        float distX = abs(vWaterWorldPos.x - 136.0);
        float shoreDist = min(distZ, distX);
        float shoreBlend = 1.0 - smoothstep(0.0, 22.0, shoreDist);
        diffuseColor.rgb = mix(deepCol, shallowCol, shoreBlend);
        if (uWaterQuality > 0.5) {
          float waveFoam = sin(shoreDist * 1.4 - uWaterTime * 3.2 + sin(vWaterWorldPos.x * 0.25) * 2.0);
          float foam = (1.0 - smoothstep(0.0, 3.8, shoreDist)) * smoothstep(0.2, 0.85, waveFoam);
          float ripple = sin(vWaterWorldPos.x * 0.18 + uWaterTime * 1.6) * cos(vWaterWorldPos.z * 0.22 - uWaterTime * 1.3);
          diffuseColor.rgb += vec3(0.02, 0.05, 0.07) * ripple;
          diffuseColor.rgb = mix(diffuseColor.rgb, skyTint, fresnel * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.95, 1.0), foam * 0.72);
        }`
      );
  };

  return mat;
}
