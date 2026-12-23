// Spiegelnder Hallenboden (Stufe „Hoch“): die Szene wird gespiegelt in halber Auflösung gerendert und
// winkelabhängig (Fresnel) sowie leicht verwischt auf den lackierten Boden gelegt.
import * as THREE from 'three';

export class FloorReflection {
  constructor(renderer, scene, floor, k = 0.5) {
    this.r = renderer; this.scene = scene; this.floor = floor; this.k = k; this.cam = new THREE.PerspectiveCamera(); this.M = new THREE.Matrix4(); this.hide = [];
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0 }); this.on = { value: 1 }; this.px = { value: new THREE.Vector2(1, 1) }; this.size = new THREE.Vector2();
    const U = { tMir: { value: this.rt.texture }, mMir: { value: this.M }, uMir: this.on, uPx: this.px };
    floor.material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mMir; varying vec4 vMir; varying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wpM=modelMatrix*vec4(transformed,1.); vWp=wpM.xyz; vMir=mMir*wpM;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tMir; uniform float uMir; uniform vec2 uPx; varying vec4 vMir; varying vec3 vWp;')
        .replace('#include <opaque_fragment>', `if(uMir>.5){ vec2 uv=vMir.xy/vMir.w; vec3 vd=normalize(cameraPosition-vWp); float fr=.035+.55*pow(1.-clamp(vd.y,0.,1.),4.); float d=length(cameraPosition-vWp); vec3 m=vec3(0.); float W=0.;
          for(int i=-3;i<=3;i++) for(int j=-1;j<=1;j++){ float w=exp(-.16*float(i*i)-.5*float(j*j)); m+=min(texture2D(tMir,uv+uPx*vec2(float(j)*1.6,float(i)*2.4)).rgb,vec3(3.))*w; W+=w; } m/=W;
          outgoingLight=mix(outgoingLight,m,clamp(fr*(1.35-roughnessFactor),0.,.6)); }
          #include <opaque_fragment>`);
    };
    floor.material.customProgramCacheKey = () => 'spiegelboden'; floor.material.needsUpdate = true;
  }
  render(camera) {
    if (camera.position.y > 16) { this.on.value = 0; return; } this.on.value = 1;
    const r = this.r, c = this.cam; r.getDrawingBufferSize(this.size); const w = Math.max(2, Math.round(this.size.x * this.k)), h = Math.max(2, Math.round(this.size.y * this.k)); if (this.rt.width !== w || this.rt.height !== h) { this.rt.setSize(w, h); this.px.value.set(1 / w, 1 / h); }
    // Kamera an der Bodenebene spiegeln
    const p = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    c.position.set(p.x, -p.y, p.z); c.up.set(u.x, -u.y, u.z).negate(); c.up.set(-c.up.x, -c.up.y, -c.up.z); c.lookAt(p.x + f.x, -p.y - f.y, p.z + f.z); c.near = camera.near; c.far = camera.far; c.updateMatrixWorld(); c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.M.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // nichts unterhalb des Bodens zeigen (schräge Schnittebene)
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0).applyMatrix4(c.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), pm = c.projectionMatrix.elements, qv = new THREE.Vector4((Math.sign(cp.x) + pm[8]) / pm[0], (Math.sign(cp.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
    cp.multiplyScalar(2 / cp.dot(qv)); pm[2] = cp.x; pm[6] = cp.y; pm[10] = cp.z + 1; pm[14] = cp.w;
    const vis = []; for (const o of [this.floor, ...this.hide]) if (o.visible) { vis.push(o); o.visible = false; }
    const sh = r.shadowMap.autoUpdate, tm = r.toneMapping; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, c); r.setRenderTarget(null); r.shadowMap.autoUpdate = sh; r.toneMapping = tm;
    for (const o of vis) o.visible = true;
  }
}
