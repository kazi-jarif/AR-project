import * as THREE from "three";

const PHOTO_SOURCES = [
  { url: "/assets/images/image.png", label: "Photo 1" },
  { url: "/assets/images/image%20copy.png", label: "Photo 2" },
  { url: "/assets/images/image%20copy%202.png", label: "Photo 3" },
];

const BASE_FOV = 48;
const BASE_CAMERA_Z = 4.6;
const TARGET_HALF_WIDTH = 1.65;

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

function createPhotoGallery() {
  const group = new THREE.Group();
  group.position.set(0, 0.82, 0);

  const loader = new THREE.TextureLoader();
  const cardWidth = 0.72;
  const cardHeight = 0.96;
  const cardAspect = cardWidth / cardHeight;

  const arcLayout = [
    { x: -0.9, y: -0.04, z: 0.16, rotY: 0.24 },
    { x: 0, y: 0.06, z: 0, rotY: 0 },
    { x: 0.9, y: -0.04, z: 0.16, rotY: -0.24 },
  ];

  const fadeMaterials = [];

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

    const frameMaterial = new THREE.MeshStandardMaterial({
      color: 0xf5f5f0,
      roughness: 0.35,
      metalness: 0.1,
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
      { material: frameMaterial, maxOpacity: 1 },
      { material: borderMaterial, maxOpacity: 0.9 }
    );

    cardGroup.add(frameMesh, photoMesh, borderGlow);
    group.add(cardGroup);

    return {
      mesh: cardGroup,
      baseY: layout.y,
      baseRotY: layout.rotY,
      phase: index * 1.45,
    };
  });

  let visibilityBlend = 1;

  function update(elapsed, delta) {
    const target = targetGalleryVisible ? 1 : 0;
    visibilityBlend += (target - visibilityBlend) * Math.min(1, delta * 8);

    group.visible = visibilityBlend > 0.01;
    const scale = 0.86 + visibilityBlend * 0.14;
    group.scale.setScalar(scale);

    for (const item of fadeMaterials) {
      item.material.opacity = item.maxOpacity * visibilityBlend;
    }

    for (const card of cards) {
      card.mesh.position.y =
        card.baseY + Math.sin(elapsed * 1.35 + card.phase) * 0.05;
      card.mesh.rotation.y =
        card.baseRotY + Math.sin(elapsed * 0.8 + card.phase) * 0.035;
      card.mesh.rotation.x = Math.cos(elapsed * 1.05 + card.phase) * 0.025;
    }
  }

  return { group, update };
}

function createProceduralAvatar() {
  const group = new THREE.Group();

  const offWhiteShell = new THREE.MeshStandardMaterial({
    color: 0xfaf9f6,
    roughness: 0.28,
    metalness: 0.08,
    emissive: 0xf5f5f0,
    emissiveIntensity: 0.08,
  });

  const visorMaterial = new THREE.MeshStandardMaterial({
    color: 0x161820,
    roughness: 0.18,
    metalness: 0.35,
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

  function update(elapsed, isTalking, delta) {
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

    group.rotation.y = Math.sin(elapsed * 0.8) * 0.18 - 0.16;
    group.rotation.z = Math.sin(elapsed * 4.5) * 0.05 * talkingBlend;
    group.rotation.x = Math.sin(elapsed * 8) * 0.05 * talkingBlend;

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

  const ambientLight = new THREE.AmbientLight(0xfaf9f6, 1.05);
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
  keyLight.position.set(-2, 3, 4);
  const accentLight = new THREE.PointLight(0xf5f5f0, 1.5, 10);
  accentLight.position.set(1.4, -0.4, 2.2);
  scene.add(ambientLight, keyLight, accentLight);

  const sceneRoot = new THREE.Group();
  scene.add(sceneRoot);

  const gallery = createPhotoGallery();
  sceneRoot.add(gallery.group);

  const avatarAnchor = new THREE.Group();
  avatarAnchor.position.set(0.88, -0.82, 0.35);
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

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const pointerTarget = { x: 0, y: 0 };
  const pointerCurrent = { x: 0, y: 0 };
  const pointerDownPos = { x: 0, y: 0 };
  let isDragging = false;

  function updatePointer(clientX, clientY) {
    const nx = (clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    const ny = (clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
    pointerTarget.x = THREE.MathUtils.clamp(nx, -1, 1);
    pointerTarget.y = THREE.MathUtils.clamp(ny, -1, 1);
  }

  function handlePointerDown(event) {
    isDragging = true;
    pointerDownPos.x = event.clientX;
    pointerDownPos.y = event.clientY;
    updatePointer(event.clientX, event.clientY);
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
      updatePointer(event.clientX, event.clientY);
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
    pointerTarget.x = 0;
    pointerTarget.y = 0;
  }

  function handleResize() {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const aspect = width / Math.max(height, 1);

    camera.aspect = aspect;
    const minDistanceForWidth =
      TARGET_HALF_WIDTH /
      (Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * aspect);
    camera.position.z = Math.max(BASE_CAMERA_Z, minDistanceForWidth);
    camera.updateProjectionMatrix();

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  }

  handleResize();

  window.addEventListener("resize", handleResize);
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

    const damping = Math.min(1, delta * 6);
    pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * damping;
    pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * damping;

    sceneRoot.rotation.y = pointerCurrent.x * 0.18;
    sceneRoot.rotation.x = -pointerCurrent.y * 0.11;

    gallery.update(elapsed, delta);

    if (customAvatarUpdater) {
      customAvatarUpdater(elapsed, activeTalking, delta);
    } else if (currentAvatarObject === proceduralAvatar.group) {
      proceduralAvatar.update(elapsed, activeTalking, delta);
    }

    renderer.render(scene, camera);
  }

  animate();

  function dispose() {
    cancelAnimationFrame(animationFrameId);
    window.removeEventListener("resize", handleResize);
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
