import * as THREE from "three";

const PHOTO_SOURCES = [
  { url: "/assets/images/image.png", label: "Photo 1" },
  { url: "/assets/images/image%20copy.png", label: "Photo 2" },
  { url: "/assets/images/image%20copy%202.png", label: "Photo 3" },
];

const BASE_FOV = 48;
const BASE_CAMERA_Z = 4.6;
const TARGET_HALF_WIDTH = 1.65;
const GYRO_MAX_DEGREES = 25;
const PARTICLE_COUNT = 54;

let activeTalking = false;
let targetGalleryVisible = true;

export function setTalking(isTalking) {
  activeTalking = Boolean(isTalking);
}

export function setGalleryVisible(visible) {
  targetGalleryVisible = Boolean(visible);
}

function applyCoverFit(texture, targetAspect) {
  const image = texture.image;
  if (!image || !image.width || !image.height) return;

  const imageAspect = image.width / image.height;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;

  if (imageAspect > targetAspect) {
    const repeatX = targetAspect / imageAspect;
    texture.repeat.set(repeatX, 1);
    texture.offset.set((1 - repeatX) / 2, 0);
  } else {
    const repeatY = imageAspect / targetAspect;
    texture.repeat.set(1, repeatY);
    texture.offset.set(0, (1 - repeatY) / 2);
  }
  texture.needsUpdate = true;
}

function createPlaceholderTexture(label) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 682;
  const ctx = canvas.getContext("2d");

  const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  bg.addColorStop(0, "#1c1f26");
  bg.addColorStop(1, "#2a2e38");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "rgba(250, 249, 246, 0.35)";
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);

  ctx.fillStyle = "#FAF9F6";
  ctx.font = "600 32px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSheenTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, "rgba(250, 249, 246, 0)");
  grad.addColorStop(0.38, "rgba(250, 249, 246, 0)");
  grad.addColorStop(0.5, "rgba(255, 255, 255, 0.55)");
  grad.addColorStop(0.56, "rgba(220, 240, 255, 0.25)");
  grad.addColorStop(0.68, "rgba(250, 249, 246, 0)");
  grad.addColorStop(1, "rgba(250, 249, 246, 0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function createParticleTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255, 255, 252, 1)");
  grad.addColorStop(0.35, "rgba(250, 249, 246, 0.55)");
  grad.addColorStop(1, "rgba(250, 249, 246, 0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  return new THREE.CanvasTexture(canvas);
}

function createDepthParticles() {
  const positions = new Float32Array(PARTICLE_COUNT * 3);
  const basePositions = new Float32Array(PARTICLE_COUNT * 3);
  const phases = new Float32Array(PARTICLE_COUNT);
  const speeds = new Float32Array(PARTICLE_COUNT);

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const x = (Math.random() - 0.5) * 5.8;
    const y = (Math.random() - 0.5) * 5.4;
    const z = -2.2 + Math.random() * 4.1;

    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    phases[i] = Math.random() * Math.PI * 2;
    speeds[i] = 0.25 + Math.random() * 0.45;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));

  const material = new THREE.PointsMaterial({
    map: createParticleTexture(),
    color: 0xfaf9f6,
    size: 0.14,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geometry, material);

  function update(elapsed, parallaxX, parallaxY) {
    const attr = geometry.getAttribute("position");
    const arr = attr.array;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const phase = phases[i];
      const speed = speeds[i];

      arr[i3] =
        basePositions[i3] + Math.sin(elapsed * speed + phase) * 0.12;
      arr[i3 + 1] =
        basePositions[i3 + 1] +
        Math.cos(elapsed * speed * 0.8 + phase) * 0.15;
    }

    attr.needsUpdate = true;
    points.rotation.y = parallaxX * 0.14;
    points.rotation.x = -parallaxY * 0.09;
  }

  return { points, update };
}

function createPhotoGallery() {
  const group = new THREE.Group();
  group.position.set(0, 0.82, 0);

  const loader = new THREE.TextureLoader();
  const cardWidth = 0.72;
  const cardHeight = 0.96;
  const cardAspect = cardWidth / cardHeight;

  const arcLayout = [
    { x: -0.92, y: -0.05, z: -0.22, rotY: 0.28 },
    { x: 0, y: 0.06, z: 0.22, rotY: 0 },
    { x: 0.92, y: -0.05, z: -0.22, rotY: -0.28 },
  ];

  const fadeMaterials = [];
  const baseSheenTexture = createSheenTexture();

  const cards = PHOTO_SOURCES.map((source, index) => {
    const cardGroup = new THREE.Group();
    const layout = arcLayout[index];
    cardGroup.position.set(layout.x, layout.y, layout.z);
    cardGroup.rotation.y = layout.rotY;

    const placeholderTexture = createPlaceholderTexture(source.label);
    const photoMaterial = new THREE.MeshBasicMaterial({
      map: placeholderTexture,
      transparent: true,
      opacity: 1,
      side: THREE.FrontSide,
    });

    loader.load(
      source.url,
      (loadedTexture) => {
        loadedTexture.colorSpace = THREE.SRGBColorSpace;
        applyCoverFit(loadedTexture, cardAspect);
        photoMaterial.map = loadedTexture;
        photoMaterial.needsUpdate = true;
        placeholderTexture.dispose();
      },
      undefined,
      () => {
        // Keep placeholder if image fails to load
      }
    );

    const photoMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(cardWidth, cardHeight),
      photoMaterial
    );
    photoMesh.position.z = 0.012;

    const sheenTexture = baseSheenTexture.clone();
    sheenTexture.needsUpdate = true;
    const sheenMaterial = new THREE.MeshBasicMaterial({
      map: sheenTexture,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sheenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(cardWidth, cardHeight),
      sheenMaterial
    );
    sheenMesh.position.z = 0.016;

    const frameMaterial = new THREE.MeshStandardMaterial({
      color: 0xf5f5f0,
      roughness: 0.3,
      metalness: 0.16,
      emissive: 0xfaf9f6,
      emissiveIntensity: 0.14,
      transparent: true,
      opacity: 1,
    });
    const frameMesh = new THREE.Mesh(
      new THREE.BoxGeometry(cardWidth + 0.045, cardHeight + 0.045, 0.018),
      frameMaterial
    );

    const borderMaterial = new THREE.LineBasicMaterial({
      color: 0xfaf9f6,
      transparent: true,
      opacity: 0.9,
    });
    const borderGlow = new THREE.LineSegments(
      new THREE.EdgesGeometry(
        new THREE.BoxGeometry(cardWidth + 0.052, cardHeight + 0.052, 0.022)
      ),
      borderMaterial
    );

    fadeMaterials.push(
      { material: photoMaterial, maxOpacity: 1 },
      { material: sheenMaterial, maxOpacity: 0.22 },
      { material: frameMaterial, maxOpacity: 1 },
      { material: borderMaterial, maxOpacity: 0.9 }
    );

    cardGroup.add(frameMesh, photoMesh, sheenMesh, borderGlow);
    group.add(cardGroup);

    return {
      mesh: cardGroup,
      sheenTexture,
      sheenMaterial,
      frameMaterial,
      baseX: layout.x,
      baseY: layout.y,
      baseZ: layout.z,
      baseRotY: layout.rotY,
      phase: index * 1.45,
    };
  });

  let visibilityBlend = 1;

  function update(elapsed, delta, parallaxX, parallaxY) {
    const target = targetGalleryVisible ? 1 : 0;
    visibilityBlend += (target - visibilityBlend) * Math.min(1, delta * 8);

    group.visible = visibilityBlend > 0.01;
    const scale = 0.86 + visibilityBlend * 0.14;
    group.scale.setScalar(scale);

    for (const item of fadeMaterials) {
      item.material.opacity = item.maxOpacity * visibilityBlend;
    }

    const tiltMagnitude = Math.min(1, Math.hypot(parallaxX, parallaxY));

    for (const card of cards) {
      card.mesh.position.y =
        card.baseY + Math.sin(elapsed * 1.35 + card.phase) * 0.05;
      card.mesh.rotation.y =
        card.baseRotY +
        Math.sin(elapsed * 0.8 + card.phase) * 0.035 +
        parallaxX * 0.08;
      card.mesh.rotation.x =
        Math.cos(elapsed * 1.05 + card.phase) * 0.025 - parallaxY * 0.055;

      card.sheenTexture.offset.set(
        THREE.MathUtils.clamp(parallaxX * 0.45 + card.baseX * 0.12, -0.55, 0.55),
        THREE.MathUtils.clamp(-parallaxY * 0.35, -0.45, 0.45)
      );
      card.sheenMaterial.opacity =
        (0.14 + tiltMagnitude * 0.22) * visibilityBlend;
      card.frameMaterial.emissiveIntensity = 0.12 + tiltMagnitude * 0.14;
    }
  }

  return { group, update };
}

function createProceduralAvatar() {
  const group = new THREE.Group();

  const offWhiteShell = new THREE.MeshStandardMaterial({
    color: 0xfaf9f6,
    roughness: 0.25,
    metalness: 0.12,
    emissive: 0xf5f5f0,
    emissiveIntensity: 0.08,
  });

  const visorMaterial = new THREE.MeshStandardMaterial({
    color: 0x161820,
    roughness: 0.16,
    metalness: 0.45,
  });

  const eyeMaterial = new THREE.MeshStandardMaterial({
    color: 0xfaf9f6,
    emissive: 0xfaf9f6,
    emissiveIntensity: 1.25,
    roughness: 0.15,
  });

  const blushMaterial = new THREE.MeshStandardMaterial({
    color: 0xff9ebb,
    emissive: 0xff85a8,
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 36, 28),
    offWhiteShell
  );
  head.scale.set(1.12, 0.96, 1.0);
  head.position.y = 0.22;

  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.245, 32, 24),
    visorMaterial
  );
  visor.scale.set(1.06, 0.72, 0.52);
  visor.position.set(0, 0.21, 0.18);

  const eyeGeo = new THREE.SphereGeometry(0.052, 20, 16);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMaterial);
  leftEye.scale.set(0.92, 1.15, 0.65);
  leftEye.position.set(-0.095, 0.23, 0.28);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMaterial);
  rightEye.scale.set(0.92, 1.15, 0.65);
  rightEye.position.set(0.095, 0.23, 0.28);

  const blushGeo = new THREE.SphereGeometry(0.036, 16, 12);
  const leftBlush = new THREE.Mesh(blushGeo, blushMaterial);
  leftBlush.scale.set(1.3, 0.72, 0.4);
  leftBlush.position.set(-0.15, 0.15, 0.26);

  const rightBlush = new THREE.Mesh(blushGeo, blushMaterial);
  rightBlush.scale.set(1.3, 0.72, 0.4);
  rightBlush.position.set(0.15, 0.15, 0.26);

  const antennaStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.018, 0.1, 12),
    offWhiteShell
  );
  antennaStem.position.set(0, 0.52, 0);

  const antennaTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.044, 18, 18),
    eyeMaterial
  );
  antennaTip.position.set(0, 0.585, 0);

  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.21, 32, 24),
    offWhiteShell
  );
  body.scale.set(1.02, 1.05, 0.92);
  body.position.y = -0.18;

  const handGeo = new THREE.SphereGeometry(0.056, 18, 16);
  const leftHand = new THREE.Mesh(handGeo, offWhiteShell);
  leftHand.position.set(-0.28, -0.16, 0.06);

  const rightHand = new THREE.Mesh(handGeo, offWhiteShell);
  rightHand.position.set(0.28, -0.16, 0.06);

  group.add(
    head,
    visor,
    leftEye,
    rightEye,
    leftBlush,
    rightBlush,
    antennaStem,
    antennaTip,
    body,
    leftHand,
    rightHand
  );

  let talkingBlend = 0;
  let tapBounce = 0;

  function triggerBounce() {
    tapBounce = 1;
  }

  function update(elapsed, isTalking, delta, tiltX = 0, tiltY = 0) {
    const targetBlend = isTalking ? 1 : 0;
    talkingBlend += (targetBlend - talkingBlend) * Math.min(1, delta * 8);

    if (tapBounce > 0) {
      tapBounce = Math.max(0, tapBounce - delta * 3.2);
    }
    const bounceArc = Math.sin(tapBounce * Math.PI);

    const idleFloat = Math.sin(elapsed * 2.1) * 0.06;
    const talkBounce =
      Math.abs(Math.sin(elapsed * 10)) * 0.045 * talkingBlend;
    group.position.y = idleFloat + talkBounce + bounceArc * 0.14;
    group.scale.setScalar(1 + bounceArc * 0.08);

    group.rotation.y =
      Math.sin(elapsed * 0.8) * 0.16 - 0.16 + tiltX * 0.28;
    group.rotation.z =
      Math.sin(elapsed * 4.5) * 0.05 * talkingBlend - tiltX * 0.12;
    group.rotation.x =
      Math.sin(elapsed * 8) * 0.05 * talkingBlend + tiltY * 0.16;

    leftHand.position.y = -0.16 + Math.sin(elapsed * 2.8) * 0.035;
    rightHand.position.y =
      -0.16 +
      Math.cos(elapsed * 2.8) * 0.035 +
      Math.sin(elapsed * 10) * 0.03 * talkingBlend;

    eyeMaterial.emissiveIntensity =
      1.2 + Math.sin(elapsed * 3) * 0.15 + 0.55 * talkingBlend;

    const blinkCycle = elapsed % 3.8;
    const isBlinking = blinkCycle > 3.65 && !isTalking;
    const eyeScaleY = isBlinking ? 0.14 : 1.15 + talkingBlend * 0.1;
    leftEye.scale.y = eyeScaleY;
    rightEye.scale.y = eyeScaleY;
  }

  return { group, update, triggerBounce };
}

function createSpatialInputController() {
  let hasGyro = false;
  let baseBeta = null;
  let baseGamma = null;
  let permissionRequested = false;
  let gyroListening = false;
  let pointerActive = false;
  let lastPointerTime = 0;

  const target = { x: 0, y: 0 };

  function handleDeviceOrientation(event) {
    if (typeof event.beta !== "number" || typeof event.gamma !== "number") {
      return;
    }

    if (baseBeta === null || baseGamma === null) {
      baseBeta = event.beta;
      baseGamma = event.gamma;
    }

    const deltaGamma = event.gamma - baseGamma;
    const deltaBeta = event.beta - baseBeta;

    target.x = THREE.MathUtils.clamp(deltaGamma / GYRO_MAX_DEGREES, -1, 1);
    target.y = THREE.MathUtils.clamp(deltaBeta / GYRO_MAX_DEGREES, -1, 1);
    hasGyro = true;
  }

  function startGyroListener() {
    if (gyroListening || typeof window === "undefined") return;
    window.addEventListener("deviceorientation", handleDeviceOrientation, {
      passive: true,
    });
    gyroListening = true;
  }

  function requestPermissionIfNeeded() {
    if (permissionRequested) return;
    permissionRequested = true;

    if (
      typeof DeviceOrientationEvent !== "undefined" &&
      typeof DeviceOrientationEvent.requestPermission === "function"
    ) {
      DeviceOrientationEvent.requestPermission()
        .then((state) => {
          if (state === "granted") {
            startGyroListener();
          }
        })
        .catch(() => {
          // Silently fall back to pointer/ambient sway
        });
    } else {
      startGyroListener();
    }
  }

  if (
    typeof DeviceOrientationEvent !== "undefined" &&
    typeof DeviceOrientationEvent.requestPermission !== "function"
  ) {
    startGyroListener();
  }

  function setPointer(clientX, clientY) {
    pointerActive = true;
    lastPointerTime = performance.now();
    if (hasGyro) return;

    const nx = (clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    const ny = (clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
    target.x = THREE.MathUtils.clamp(nx, -1, 1);
    target.y = THREE.MathUtils.clamp(ny, -1, 1);
  }

  function clearPointer() {
    pointerActive = false;
  }

  function updateFallback(elapsed) {
    if (hasGyro) return;
    const idleMs = performance.now() - lastPointerTime;
    if (!pointerActive && idleMs > 2400) {
      target.x = Math.sin(elapsed * 0.55) * 0.28;
      target.y = Math.cos(elapsed * 0.42) * 0.18;
    }
  }

  function dispose() {
    if (gyroListening) {
      window.removeEventListener("deviceorientation", handleDeviceOrientation);
      gyroListening = false;
    }
  }

  return {
    target,
    requestPermissionIfNeeded,
    setPointer,
    clearPointer,
    updateFallback,
    dispose,
  };
}

export function initARScene(container, { onAvatarTap } = {}) {
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(
    BASE_FOV,
    container.clientWidth / Math.max(container.clientHeight, 1),
    0.1,
    100
  );

  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = "ar-canvas";
  container.appendChild(renderer.domElement);

  const ambientLight = new THREE.AmbientLight(0xfaf9f6, 1.0);
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
  keyLight.position.set(-2, 3, 4);
  const glidingLight = new THREE.PointLight(0xfaf9f6, 2.1, 12);
  glidingLight.position.set(0, 0.9, 2.8);
  const rimLight = new THREE.PointLight(0xdceeff, 0.9, 10);
  rimLight.position.set(-1.8, -0.6, 2.0);
  scene.add(ambientLight, keyLight, glidingLight, rimLight);

  const sceneRoot = new THREE.Group();
  scene.add(sceneRoot);

  const particles = createDepthParticles();
  scene.add(particles.points);

  const gallery = createPhotoGallery();
  sceneRoot.add(gallery.group);

  const avatarAnchor = new THREE.Group();
  const AVATAR_BASE_X = 0.88;
  const AVATAR_BASE_Y = -0.82;
  const AVATAR_BASE_Z = 0.62;
  avatarAnchor.position.set(AVATAR_BASE_X, AVATAR_BASE_Y, AVATAR_BASE_Z);
  sceneRoot.add(avatarAnchor);

  const proceduralAvatar = createProceduralAvatar();
  let currentAvatarObject = proceduralAvatar.group;
  let customAvatarUpdater = null;
  avatarAnchor.add(currentAvatarObject);

  function setAvatarModel(modelGroup, customUpdate = null) {
    if (currentAvatarObject) {
      avatarAnchor.remove(currentAvatarObject);
    }
    currentAvatarObject = modelGroup;
    customAvatarUpdater = customUpdate;
    avatarAnchor.add(currentAvatarObject);
  }

  const spatialInput = createSpatialInputController();
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const pointerDownPos = { x: 0, y: 0 };
  let isDragging = false;
  let baseCameraZ = BASE_CAMERA_Z;

  const smooth = { x: 0, y: 0 };
  const robotInertia = { x: 0, y: 0 };

  function handleFirstGesture() {
    spatialInput.requestPermissionIfNeeded();
  }

  function handlePointerDown(event) {
    isDragging = true;
    pointerDownPos.x = event.clientX;
    pointerDownPos.y = event.clientY;
    spatialInput.requestPermissionIfNeeded();
    spatialInput.setPointer(event.clientX, event.clientY);
  }

  function hitTestAvatar(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    return raycaster.intersectObjects(avatarAnchor.children, true).length > 0;
  }

  function handlePointerMove(event) {
    if (event.pointerType === "mouse" || isDragging) {
      spatialInput.setPointer(event.clientX, event.clientY);
    }
    if (event.pointerType === "mouse") {
      renderer.domElement.style.cursor = hitTestAvatar(
        event.clientX,
        event.clientY
      )
        ? "pointer"
        : "default";
    }
  }

  function handlePointerUp(event) {
    if (isDragging && event.type === "pointerup") {
      const dx = event.clientX - pointerDownPos.x;
      const dy = event.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) < 14 && hitTestAvatar(event.clientX, event.clientY)) {
        proceduralAvatar.triggerBounce();
        onAvatarTap?.();
      }
    }

    isDragging = false;
    spatialInput.clearPointer();
  }

  function handleResize() {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const aspect = width / Math.max(height, 1);

    camera.aspect = aspect;
    const minDistanceForWidth =
      TARGET_HALF_WIDTH /
      (Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * aspect);
    baseCameraZ = Math.max(BASE_CAMERA_Z, minDistanceForWidth);
    camera.position.z = baseCameraZ;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  }

  handleResize();

  window.addEventListener("resize", handleResize);
  document.addEventListener("pointerdown", handleFirstGesture, { once: true });
  document.addEventListener("touchstart", handleFirstGesture, { once: true });
  renderer.domElement.addEventListener("pointerdown", handlePointerDown);
  window.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", handlePointerUp);
  window.addEventListener("pointercancel", handlePointerUp);

  const clock = new THREE.Clock();
  let animationFrameId = 0;

  function animate() {
    animationFrameId = requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.1);
    const elapsed = clock.elapsedTime;

    spatialInput.updateFallback(elapsed);

    const smoothFactor = 1 - Math.exp(-delta * 6.5);
    smooth.x += (spatialInput.target.x - smooth.x) * smoothFactor;
    smooth.y += (spatialInput.target.y - smooth.y) * smoothFactor;

    const inertiaFactor = 1 - Math.exp(-delta * 4.5);
    robotInertia.x += (smooth.x - robotInertia.x) * inertiaFactor;
    robotInertia.y += (smooth.y - robotInertia.y) * inertiaFactor;

    camera.position.x = smooth.x * 0.48;
    camera.position.y = -smooth.y * 0.28;
    camera.position.z = baseCameraZ;
    camera.lookAt(0, 0, 0);

    glidingLight.position.set(smooth.x * 2.6, 0.9 - smooth.y * 1.8, 2.8);

    avatarAnchor.position.x = AVATAR_BASE_X + robotInertia.x * 0.14;
    avatarAnchor.position.y = AVATAR_BASE_Y - robotInertia.y * 0.09;
    avatarAnchor.position.z = AVATAR_BASE_Z;

    particles.update(elapsed, smooth.x, smooth.y);
    gallery.update(elapsed, delta, smooth.x, smooth.y);

    if (customAvatarUpdater) {
      customAvatarUpdater(elapsed, activeTalking, delta);
    } else if (currentAvatarObject === proceduralAvatar.group) {
      proceduralAvatar.update(
        elapsed,
        activeTalking,
        delta,
        robotInertia.x,
        robotInertia.y
      );
    }

    renderer.render(scene, camera);
  }

  animate();

  function dispose() {
    cancelAnimationFrame(animationFrameId);
    spatialInput.dispose();
    window.removeEventListener("resize", handleResize);
    document.removeEventListener("pointerdown", handleFirstGesture);
    document.removeEventListener("touchstart", handleFirstGesture);
    renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerUp);
    renderer.dispose();
    renderer.domElement.remove();
  }

  return {
    setTalking,
    setGalleryVisible,
    setAvatarModel,
    dispose,
  };
}
