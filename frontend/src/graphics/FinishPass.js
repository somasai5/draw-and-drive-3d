/**
 * FinishPass.js — Speed-reactive chromatic aberration, subtle film grain,
 * radial edge vignette, and Time-of-Day color grading post-processing pass.
 */
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export function createFinishPass() {
  const shader = {
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uSpeedRatio: { value: 0 },
      uVignette: { value: 0.28 },
      uGrain: { value: 0.022 },
      uWarmth: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uSpeedRatio;
      uniform float uVignette;
      uniform float uGrain;
      uniform vec3 uWarmth;
      varying vec2 vUv;

      float rand(vec2 co) {
        return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
      }

      void main() {
        vec2 centered = vUv - 0.5;
        float dist = length(centered);
        float ca = uSpeedRatio * 0.0028 * dist;
        vec2 dir = dist > 0.0001 ? centered / dist : vec2(0.0);

        float r = texture2D(tDiffuse, vUv + dir * ca).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, vUv - dir * ca).b;
        vec3 col = vec3(r, g, b) * uWarmth;

        // Subtle vignette (stronger at high speed)
        float vig = 1.0 - smoothstep(0.36, 0.85, dist) * (uVignette + uSpeedRatio * 0.16);
        col *= vig;

        // Subtle film grain
        float grain = (rand(vUv + fract(uTime)) - 0.5) * uGrain;
        col += grain;

        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }
    `,
  };
  return new ShaderPass(shader);
}
