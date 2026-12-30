import * as THREE from 'three';

export interface PlanarReflectionSystem {
  renderTarget: THREE.WebGLRenderTarget;
  textureMatrix: THREE.Matrix4;
  planeY: number;
  render: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    planeY: number,
    hiddenObjects: THREE.Object3D[],
    skyMesh?: THREE.Mesh,
  ) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

const _camPos = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _up = new THREE.Vector3();
const _biasMat = new THREE.Matrix4().set(
  0.5, 0.0, 0.0, 0.5,
  0.0, 0.5, 0.0, 0.5,
  0.0, 0.0, 0.5, 0.5,
  0.0, 0.0, 0.0, 1.0,
);
const _savedSkyPos = new THREE.Vector3();
const _savedVisibility: boolean[] = [];

export function createPlanarReflection(
  width: number,
  height: number,
  isSoftwareGl: boolean,
): PlanarReflectionSystem {
  const scale = isSoftwareGl ? 0.35 : 0.5;
  const rtW = Math.max(192, Math.min(isSoftwareGl ? 320 : 960, Math.round(width * scale)));
  const rtH = Math.max(108, Math.min(isSoftwareGl ? 180 : 540, Math.round(height * scale)));

  const renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: isSoftwareGl ? THREE.UnsignedByteType : THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const virtualCam = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  let currentPlaneY = 18.0;

  const render = (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    planeY: number,
    hiddenObjects: THREE.Object3D[],
    skyMesh?: THREE.Mesh,
  ) => {
    currentPlaneY = planeY;

    camera.getWorldPosition(_camPos);
    camera.getWorldDirection(_camDir);

    // Avoid degenerate reflection when camera dips beneath road plane
    if (_camPos.y <= planeY + 0.05) {
      return;
    }

    // Mirror camera position, target, and up vector across horizontal plane y = planeY
    virtualCam.fov = camera.fov;
    virtualCam.aspect = camera.aspect;
    virtualCam.near = camera.near;
    virtualCam.far = camera.far;
    virtualCam.updateProjectionMatrix();

    _lookAt.copy(_camPos).add(_camDir);
    _camPos.y = 2.0 * planeY - _camPos.y;
    _lookAt.y = 2.0 * planeY - _lookAt.y;

    _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    _up.y = -_up.y;

    virtualCam.position.copy(_camPos);
    virtualCam.up.copy(_up);
    virtualCam.lookAt(_lookAt);
    virtualCam.updateMatrixWorld(true);

    // Build projective texture matrix for sampling planar reflection in world space
    textureMatrix.copy(_biasMat);
    textureMatrix.multiply(virtualCam.projectionMatrix);
    textureMatrix.multiply(virtualCam.matrixWorldInverse);

    // Hide road meshes so they don't self-reflect
    _savedVisibility.length = hiddenObjects.length;
    for (let i = 0; i < hiddenObjects.length; i++) {
      _savedVisibility[i] = hiddenObjects[i].visible;
      hiddenObjects[i].visible = false;
    }

    // Center sky dome on virtual camera so horizon never clips
    if (skyMesh) {
      _savedSkyPos.copy(skyMesh.position);
      skyMesh.position.copy(virtualCam.position);
    }

    // Enable hardware clip plane slightly below planeY so submerged terrain doesn't occlude reflections
    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevClip = renderer.clippingPlanes;
    const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY + 0.12);

    renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = [clipPlane];
    renderer.setRenderTarget(renderTarget);
    renderer.clear();
    renderer.render(scene, virtualCam);

    // Restore renderer state
    renderer.setRenderTarget(prevTarget);
    renderer.clippingPlanes = prevClip;
    renderer.shadowMap.autoUpdate = prevShadowAuto;

    if (skyMesh) {
      skyMesh.position.copy(_savedSkyPos);
    }
    for (let i = 0; i < hiddenObjects.length; i++) {
      hiddenObjects[i].visible = _savedVisibility[i];
    }
  };

  const resize = (w: number, h: number) => {
    const nextW = Math.max(192, Math.min(isSoftwareGl ? 320 : 960, Math.round(w * scale)));
    const nextH = Math.max(108, Math.min(isSoftwareGl ? 180 : 540, Math.round(h * scale)));
    renderTarget.setSize(nextW, nextH);
  };

  const dispose = () => {
    renderTarget.dispose();
  };

  return {
    renderTarget,
    textureMatrix,
    get planeY() {
      return currentPlaneY;
    },
    render,
    resize,
    dispose,
  };
}
