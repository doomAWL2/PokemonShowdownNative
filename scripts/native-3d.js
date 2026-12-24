// 3D battle sprites (desktop app only).
//
// Replaces the animated GIF sprites in a Showdown battle with animated 3D
// models from the bundled pack (/native/pokemon3d). The original <img> stays
// in the page so the battle scene keeps positioning and animating it; a canvas
// is drawn on top and follows the image's box every frame. Pokémon without a
// model in the pack (or when a model fails to load) keep the normal GIF sprite.
//
// Normal and shiny sprites both use models: shiny sprites look up the shiny
// model file (<id>-shiny.glb). Each model carries clips renamed to the roles
// `idle`, `attack`, `special` (ranged attack) and `hit`; the viewer hooks the
// battle scene's move/damage methods to play the attack and hit clips once and
// fade back to the idle loop.
//
// Models are conversions of the Scarlet/Violet and Legends: Z-A models from
// nostalgia64.com (free for educational use; Pokémon is a Nintendo/Game Freak
// trademark). See vendor/pokemon3d/README.md.

import * as THREE from 'three';
import { GLTFLoader } from './three/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from './three/jsm/loaders/DRACOLoader.js';

var MANIFEST_URL = '/native/pokemon3d/manifest.json';
var SHINY_MANIFEST_URL = '/native/pokemon3d/manifest-shiny.json';
var MODEL_BASE = '/native/pokemon3d/';
var SPRITE_RE = /\/sprites\/([a-z0-9-]+)\/([^/?#]+)\.(?:gif|png)(?:[?#]|$)/i;
var MAX_RENDER = 512;
var FILL = 0.86; // fraction of the sprite box the model's silhouette fills

var enabled = false;
var manifest = null;
var shinyManifest = null;
var manifestPromise = null;
var loader = null;
var renderer = null;
var buffers = new Map(); // file -> Promise<ArrayBuffer>
var sprites = new Set();
var framebuffer = null; // {canvas, ctx, w, h}
var rafId = 0;
var lastTime = 0;
var observer = null;

function toId(text) {
	return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function spriteInfo(img) {
	if (!img || img.tagName !== 'IMG' || !img.getAttribute) return null;
	var src = img.getAttribute('src') || '';
	var m = SPRITE_RE.exec(src);
	if (!m) return null;
	var dir = m[1].toLowerCase();
	if (dir.indexOf('substitute') >= 0) return null;
	var shiny = dir.indexOf('shiny') >= 0;
	var raw = decodeURIComponent(m[2]);
	// Female sprites use a "-f" suffix on the file name (pikachu-f.gif).
	if (/-f$/i.test(raw)) raw = raw.slice(0, -2);
	var id = toId(raw);
	if (!id) return null;
	return { id: id, back: dir.indexOf('-back') >= 0, shiny: shiny };
}

function modelFile(info) {
	if (info.shiny) {
		var map = shinyManifest || {};
		if (info.id.slice(-5) === 'shiny' && map[info.id.slice(0, -5)]) return map[info.id.slice(0, -5)];
		return map[info.id] || null;
	}
	return (manifest && manifest[info.id]) || null;
}

function hasModel(info) {
	return !!modelFile(info);
}

function getLoader() {
	if (loader) return loader;
	var draco = new DRACOLoader();
	draco.setDecoderPath('/native/three/draco/');
	loader = new GLTFLoader();
	loader.setDRACOLoader(draco);
	return loader;
}

function fetchJson(url) {
	return fetch(url)
		.then(function (res) { if (!res.ok) throw new Error('manifest ' + res.status); return res.json(); })
		.then(function (json) { return json || {}; })
		.catch(function () { return {}; });
}

function loadManifest() {
	if (manifestPromise) return manifestPromise;
	manifestPromise = Promise.all([fetchJson(MANIFEST_URL), fetchJson(SHINY_MANIFEST_URL)])
		.then(function (r) { manifest = r[0]; shinyManifest = r[1]; return manifest; });
	return manifestPromise;
}

function loadBuffer(file) {
	if (buffers.has(file)) return buffers.get(file);
	var p = fetch(MODEL_BASE + file)
		.then(function (res) { if (!res.ok) throw new Error('model ' + res.status); return res.arrayBuffer(); })
		.catch(function (err) { buffers.delete(file); throw err; });
	buffers.set(file, p);
	return p;
}

function getRenderer() {
	if (renderer) return renderer;
	renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
	renderer.setPixelRatio(1);
	renderer.setClearColor(0x000000, 0);
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	return renderer;
}

function getFramebuffer() {
	if (framebuffer) return framebuffer;
	var c = document.createElement('canvas');
	c.width = 8; c.height = 8;
	framebuffer = { canvas: c, ctx: c.getContext('2d'), w: 8, h: 8 };
	return framebuffer;
}

// Visit every vertex of the model in its current pose (skinned meshes are
// transformed on the CPU because their geometry is stored in bind pose).
function eachVertex(root, fn) {
	var v = new THREE.Vector3();
	root.updateMatrixWorld(true);
	root.traverse(function (o) {
		if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
		var pos = o.geometry.attributes.position;
		var count = Math.min(pos.count, 40000);
		if (o.isSkinnedMesh && o.skeleton && typeof o.applyBoneTransform === 'function') {
			try {
				if (o.skeleton.update) o.skeleton.update();
				for (var i = 0; i < count; i++) {
					v.fromBufferAttribute(pos, i);
					o.applyBoneTransform(i, v);
					v.applyMatrix4(o.matrixWorld);
					fn(v);
				}
				return;
			} catch (e) {}
		}
		for (var j = 0; j < count; j++) {
			v.fromBufferAttribute(pos, j);
			v.applyMatrix4(o.matrixWorld);
			fn(v);
		}
	});
}

function measure(root) {
	var box = new THREE.Box3();
	eachVertex(root, function (v) { box.expandByPoint(v); });
	return box;
}

// Bounds of the model as seen by the camera after turning it by `angle`
// around Y: projected horizontal extent, vertical extent and view-space depth.
function viewBounds(root, angle) {
	var cos = Math.cos(angle), sin = Math.sin(angle);
	var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
	eachVertex(root, function (v) {
		var px = cos * v.x + sin * v.z;
		var pz = -sin * v.x + cos * v.z;
		if (px < minX) minX = px;
		if (px > maxX) maxX = px;
		if (v.y < minY) minY = v.y;
		if (v.y > maxY) maxY = v.y;
		if (pz < minZ) minZ = pz;
		if (pz > maxZ) maxZ = pz;
	});
	if (!isFinite(minX)) return { minX: -0.5, maxX: 0.5, minY: -0.5, maxY: 0.5, minZ: -0.5, maxZ: 0.5 };
	return { minX: minX, maxX: maxX, minY: minY, maxY: maxY, minZ: minZ, maxZ: maxZ };
}

function buildModel(gltf, back) {
	var root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
	if (!root) throw new Error('empty model');
	root.updateMatrixWorld(true);
	var box = measure(root);
	if (box.isEmpty()) box = new THREE.Box3().setFromObject(root);
	var center = box.getCenter(new THREE.Vector3());

	// Pose the model like it stands in battle before measuring, so a wide
	// bind/T-pose does not make the sprite look tiny.
	var clips = gltf.animations || [];
	var mixer = null;
	var actions = {};
	var idleAction = null;
	if (clips.length) {
		mixer = new THREE.AnimationMixer(root);
		for (var i = 0; i < clips.length; i++) {
			var role = String(clips[i].name || '').toLowerCase();
			if (!actions[role]) actions[role] = mixer.clipAction(clips[i]);
		}
		if (!actions.idle) {
			// Fallback: use the first clip as idle.
			actions.idle = mixer.clipAction(clips[0]);
		}
		idleAction = actions.idle;
		idleAction.setLoop(THREE.LoopRepeat, Infinity);
		idleAction.play();
		var dur = clips[0].duration || 0;
		idleAction.time = Math.min(dur * 0.35, 2);
		mixer.update(0);
		root.updateMatrixWorld(true);
	}

	// 3D models face the camera. Back sprites face away, but only turn most of
	// the way round (150 degrees, not 180) so some of the side still shows,
	// like Showdown's back sprites.
	var angle = back ? (Math.PI * 5 / 6) : 0;

	// Center the model on its projected silhouette, not its bounding box, so
	// long tails or wide wings do not push the body off-center.
	var cos = Math.cos(angle), sin = Math.sin(angle);
	root.position.sub(center);
	root.updateMatrixWorld(true);
	var vb = viewBounds(root, angle);
	var cx = (vb.minX + vb.maxX) / 2, cy = (vb.minY + vb.maxY) / 2, cz = (vb.minZ + vb.maxZ) / 2;
	// Inverse rotation of (-cx, -cy, -cz) back into the holder's local space.
	root.position.x += cos * -cx - sin * -cz;
	root.position.y += -cy;
	root.position.z += sin * -cx + cos * -cz;
	root.updateMatrixWorld(true);
	vb = viewBounds(root, angle);
	var ext = { w: Math.max(vb.maxX - vb.minX, 0.001), h: Math.max(vb.maxY - vb.minY, 0.001) };

	var scene = new THREE.Scene();
	var holder = new THREE.Group();
	holder.rotation.y = angle;
	holder.add(root);
	scene.add(holder);
	scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7280, 2.4));
	var dir = new THREE.DirectionalLight(0xffffff, 1.7);
	dir.position.set(1.2, 2.2, 3);
	scene.add(dir);

	var camera = new THREE.PerspectiveCamera(30, 1, 0.01, 1000);
	camera.position.set(0, 0, 2.3);
	camera.lookAt(0, 0, 0);

	if (mixer) {
		mixer.addEventListener('finished', function (e) {
			var entry = mixer.__psn3dEntry;
			if (!entry) return;
			if (entry.oneshot && e.action === entry.oneshot) {
				entry.oneshot = null;
				e.action.fadeOut(0.15);
				if (entry.idle) {
					entry.idle.enabled = true;
					entry.idle.fadeIn(0.15);
					entry.idle.play();
				}
			}
		});
	}

	return {
		scene: scene,
		camera: camera,
		mixer: mixer,
		idle: idleAction,
		actions: actions,
		extent: ext
	};
}

// Play a one-shot clip (`attack`, `special` or `hit`) once, then fade back to
// the idle loop. Calling it again while the clip plays restarts the clip.
function playRole(entry, role) {
	if (!entry || !entry.ready || !entry.mixer || !entry.actions) return;
	var a = entry.actions[role];
	if (!a && role === 'special') a = entry.actions.attack;
	if (!a && role === 'attack') a = entry.actions.special;
	if (!a && role === 'hit') a = entry.actions.attack || entry.actions.special;
	if (!a || a === entry.idle) return;
	if (entry.oneshot === a && a.isRunning() && !a.paused) {
		a.reset();
		a.setLoop(THREE.LoopOnce, 1);
		a.clampWhenFinished = true;
		a.play();
		return;
	}
	if (entry.oneshot) entry.oneshot.fadeOut(0.08);
	if (entry.idle) entry.idle.fadeOut(0.08);
	a.reset();
	a.setEffectiveWeight(1);
	a.setLoop(THREE.LoopOnce, 1);
	a.clampWhenFinished = true;
	a.fadeIn(0.08);
	a.play();
	entry.oneshot = a;
}

function spriteImgOf(pokemon) {
	if (!pokemon || !pokemon.sprite) return null;
	var el = pokemon.sprite.$el;
	if (!el) return null;
	if (el[0] && el[0].tagName === 'IMG') return el[0];
	if (el.tagName === 'IMG') return el;
	// Some sprites are wrapped; find the image inside.
	try {
		var img = el.jquery ? el.find('img')[0] : (el.querySelector ? el.querySelector('img') : null);
		if (img) return img;
	} catch (e) {}
	return null;
}

function entryOfPokemon(pokemon) {
	var img = spriteImgOf(pokemon);
	return img && img.__psn3d ? img.__psn3d : null;
}

function hookBattle() {
	var BS = window.BattleScene;
	if (!BS || !BS.prototype || BS.prototype.__psn3dHooked) return;
	BS.prototype.__psn3dHooked = true;
	if (typeof BS.prototype.runMoveAnim === 'function') {
		var origMove = BS.prototype.runMoveAnim;
		BS.prototype.runMoveAnim = function (moveid, participants) {
			try {
				if (enabled && participants && participants.length) {
					var attacker = entryOfPokemon(participants[0]);
					if (attacker) {
						var role = 'attack';
						try {
							var dex = (this.battle && this.battle.dex) || window.Dex;
							var move = dex && dex.moves && dex.moves.get(moveid);
							if (move && move.category === 'Special') role = 'special';
						} catch (e) {}
						playRole(attacker, role);
					}
					if (participants[1] && participants[1] !== participants[0]) {
						var defender = entryOfPokemon(participants[1]);
						if (defender) {
							window.setTimeout(function () {
								if (defender.ready && !defender.dead) playRole(defender, 'hit');
							}, 180);
						}
					}
				}
			} catch (e) {}
			return origMove.apply(this, arguments);
		};
	}
	if (typeof BS.prototype.damageAnim === 'function') {
		var origDamage = BS.prototype.damageAnim;
		BS.prototype.damageAnim = function (pokemon, damage) {
			try {
				if (enabled) {
					var entry = entryOfPokemon(pokemon);
					if (entry) playRole(entry, 'hit');
				}
			} catch (e) {}
			return origDamage.apply(this, arguments);
		};
	}
}

function attach(img, info, file) {
	var entry = { img: img, id: info.id, back: info.back, shiny: info.shiny, canvas: null, ctx: null, scene: null, camera: null, mixer: null, idle: null, actions: null, oneshot: null, extent: null, ready: false, dead: false };
	sprites.add(entry);
	img.__psn3d = entry;
	img.classList.add('psn-3d-sprite');
	loadBuffer(file).then(function (buf) {
		if (entry.dead || !enabled) return;
		return new Promise(function (resolve, reject) {
			try { getLoader().parse(buf, '', resolve, reject); } catch (err) { reject(err); }
		});
	}).then(function (gltf) {
		if (!gltf || entry.dead || !enabled) return;
		var model = buildModel(gltf, entry.back);
		entry.scene = model.scene;
		entry.camera = model.camera;
		entry.mixer = model.mixer;
		entry.idle = model.idle;
		entry.actions = model.actions;
		entry.extent = model.extent;
		if (entry.mixer) entry.mixer.__psn3dEntry = entry;
		if (!entry.canvas) {
			entry.canvas = document.createElement('canvas');
			entry.canvas.className = 'psn-3d-canvas';
			entry.canvas.setAttribute('aria-hidden', 'true');
			entry.ctx = entry.canvas.getContext('2d');
		}
		if (entry.img.parentNode) entry.img.parentNode.appendChild(entry.canvas);
		entry.ready = true;
	}).catch(function (err) {
		// No usable model: restore the normal GIF sprite.
		console.warn('3D sprite failed for ' + file + ':', err);
		detach(entry);
	});
}

function disposeEntry(entry) {
	entry.dead = true;
	entry.oneshot = null;
	entry.actions = null;
	if (entry.mixer) {
		try { entry.mixer.stopAllAction(); entry.mixer.__psn3dEntry = null; } catch (e) {}
		entry.mixer = null;
	}
	entry.idle = null;
	if (entry.canvas && entry.canvas.parentNode) entry.canvas.parentNode.removeChild(entry.canvas);
	entry.canvas = null; entry.ctx = null; entry.scene = null; entry.camera = null; entry.extent = null; entry.ready = false;
	if (entry.img) {
		entry.img.classList.remove('psn-3d-sprite');
		if (entry.img.__psn3d === entry) entry.img.__psn3d = null;
	}
	sprites.delete(entry);
}

function detach(entry) {
	disposeEntry(entry);
}

function sameInfo(a, b) {
	return a.id === b.id && a.back === b.back && !!a.shiny === !!b.shiny;
}

function scan() {
	if (!enabled || !manifest) return;
	var imgs = document.querySelectorAll('img[src*="/sprites/"]');
	for (var i = 0; i < imgs.length; i++) {
		var img = imgs[i];
		var info = spriteInfo(img);
		if (!info) {
			var prev = img.__psn3d;
			if (prev) detach(prev);
			continue;
		}
		var cur = img.__psn3d;
		if (cur) {
			if (sameInfo(cur, info)) continue;
			detach(cur);
		}
		var file = modelFile(info);
		if (file) attach(img, info, file);
	}
	// Drop entries whose image left the document.
	sprites.forEach(function (sp) {
		if (!sp.img.isConnected) detach(sp);
	});
}

function ensureObserver() {
	if (observer) return;
	observer = new MutationObserver(function (mutations) {
		if (!enabled) return;
		for (var i = 0; i < mutations.length; i++) {
			var m = mutations[i];
			if (m.type === 'attributes' && m.target && m.target.tagName === 'IMG') {
				var img = m.target;
				var info = spriteInfo(img);
				var cur = img.__psn3d;
				if (cur && (!info || !sameInfo(cur, info))) detach(cur);
			}
		}
		scheduleScan();
	});
	observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
}

var scanScheduled = false;
function scheduleScan() {
	if (scanScheduled || !enabled) return;
	scanScheduled = true;
	window.requestAnimationFrame(function () {
		scanScheduled = false;
		scan();
	});
}

function draw(now) {
	rafId = window.requestAnimationFrame(draw);
	if (!enabled) return;
	var dt = lastTime ? Math.min(0.1, (now - lastTime) / 1000) : 0;
	lastTime = now;
	if (!sprites.size) return;
	var fb = getFramebuffer();
	var gl = getRenderer();
	var dpr = Math.min(window.devicePixelRatio || 1, 2);
	sprites.forEach(function (sp) {
		var img = sp.img;
		if (!img.isConnected) { detach(sp); return; }
		if (!sp.ready || !sp.canvas || !sp.scene) return;
		var cs = window.getComputedStyle(img);
		var opacity = parseFloat(cs.opacity);
		if (cs.display === 'none' || cs.visibility === 'hidden' || !(opacity > 0.01)) {
			if (sp.canvas.style.display !== 'none') sp.canvas.style.display = 'none';
			return;
		}
		var r = img.getBoundingClientRect();
		if (r.width < 2 || r.height < 2) {
			if (sp.canvas.style.display !== 'none') sp.canvas.style.display = 'none';
			return;
		}
		// Canvas resolution: match the displayed sprite box, capped.
		var ratio = Math.min(1, MAX_RENDER / Math.max(r.width * dpr, r.height * dpr));
		var pw = Math.max(8, Math.round(r.width * dpr * ratio));
		var ph = Math.max(8, Math.round(r.height * dpr * ratio));
		// The canvas is absolutely positioned inside the same container as the
		// sprite image. The battle stage is often CSS-scaled to fit the window,
		// so convert the image's screen box back into the container's layout
		// pixels (divide by the scale between layout and screen size).
		var op = img.offsetParent || document.body;
		var opr = op.getBoundingClientRect();
		var sx = op.offsetWidth ? opr.width / op.offsetWidth : 1;
		var sy = op.offsetHeight ? opr.height / op.offsetHeight : 1;
		if (!sx || !isFinite(sx)) sx = 1;
		if (!sy || !isFinite(sy)) sy = 1;
		sp.canvas.style.left = ((r.left - opr.left) / sx - (op.clientLeft || 0) + op.scrollLeft) + 'px';
		sp.canvas.style.top = ((r.top - opr.top) / sy - (op.clientTop || 0) + op.scrollTop) + 'px';
		sp.canvas.style.width = (r.width / sx) + 'px';
		sp.canvas.style.height = (r.height / sy) + 'px';
		sp.canvas.style.opacity = String(opacity);
		sp.canvas.style.display = 'block';
		if (sp.mixer) sp.mixer.update(dt);
		// Fit the model's (idle-pose) silhouette to the sprite box. The model
		// is centered on that silhouette, so the camera only needs the right
		// distance to make the silhouette fill FILL of the box.
		var aspect = pw / ph;
		var halfFov = (30 * Math.PI / 180) / 2;
		var tanFov = Math.tan(halfFov);
		var ext = sp.extent || { w: 1, h: 1 };
		var distH = (ext.h * 0.5 / FILL) / tanFov;
		var distW = (ext.w * 0.5 / FILL) / (tanFov * aspect);
		sp.camera.aspect = aspect;
		sp.camera.position.set(0, 0, Math.min(Math.max(distH, distW), 900));
		sp.camera.lookAt(0, 0, 0);
		sp.camera.updateProjectionMatrix();
		gl.setSize(pw, ph, false);
		gl.render(sp.scene, sp.camera);
		if (fb.w !== pw || fb.h !== ph) {
			fb.canvas.width = pw; fb.canvas.height = ph; fb.w = pw; fb.h = ph;
		}
		fb.ctx.clearRect(0, 0, pw, ph);
		fb.ctx.drawImage(gl.domElement, 0, 0);
		sp.canvas.width = pw; sp.canvas.height = ph;
		sp.ctx.clearRect(0, 0, pw, ph);
		sp.ctx.drawImage(fb.canvas, 0, 0);
	});
}

function start() {
	var boot = function () {
		if (!enabled || !manifest) return;
		ensureObserver();
		hookBattle();
		scan();
		lastTime = 0;
		if (!rafId) rafId = window.requestAnimationFrame(draw);
	};
	if (manifest) boot();
	else loadManifest().then(boot);
}

function stop() {
	sprites.forEach(function (sp) { disposeEntry(sp); });
	Array.prototype.slice.call(document.querySelectorAll('img.psn-3d-sprite')).forEach(function (img) {
		img.classList.remove('psn-3d-sprite');
		img.__psn3d = null;
	});
	if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
}

export function setEnabled(on) {
	on = !!on;
	if (on === enabled) {
		if (on) start();
		return;
	}
	enabled = on;
	if (on) start();
	else stop();
}

export function isEnabled() {
	return enabled;
}
