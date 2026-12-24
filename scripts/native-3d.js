// 3D battle sprites (desktop app only).
//
// Replaces the animated GIF sprites in a Showdown battle with animated 3D
// models from the bundled pack (/native/pokemon3d). The original <img> stays
// in the page so the battle scene keeps positioning and animating it; a canvas
// is drawn on top and follows the image's box every frame. Pokémon without a
// model in the pack (or when a model fails to load) keep the normal GIF sprite.
//
// Models are conversions of the Scarlet/Violet and Legends: Z-A models from
// nostalgia64.com (free for educational use; Pokémon is a Nintendo/Game Freak
// trademark). See vendor/pokemon3d/README.md.

import * as THREE from 'three';
import { GLTFLoader } from './three/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from './three/jsm/loaders/DRACOLoader.js';

var MANIFEST_URL = '/native/pokemon3d/manifest.json';
var MODEL_BASE = '/native/pokemon3d/';
var SPRITE_RE = /\/sprites\/([a-z0-9-]+)\/([^/?#]+)\.(?:gif|png)(?:[?#]|$)/i;
var MAX_RENDER = 512;

var enabled = false;
var manifest = null;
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
	if (dir.indexOf('shiny') >= 0) return null; // keep the shiny GIF
	if (dir.indexOf('substitute') >= 0) return null;
	var id = toId(decodeURIComponent(m[2]));
	if (!id) return null;
	return { id: id, back: dir.indexOf('-back') >= 0 };
}

function getLoader() {
	if (loader) return loader;
	var draco = new DRACOLoader();
	draco.setDecoderPath('/native/three/draco/');
	loader = new GLTFLoader();
	loader.setDRACOLoader(draco);
	return loader;
}

function loadManifest() {
	if (manifestPromise) return manifestPromise;
	manifestPromise = fetch(MANIFEST_URL, { cache: 'force-cache' })
		.then(function (res) { if (!res.ok) throw new Error('manifest ' + res.status); return res.json(); })
		.then(function (json) { manifest = json || {}; return manifest; })
		.catch(function () { manifest = {}; return manifest; });
	return manifestPromise;
}

function loadBuffer(file) {
	if (buffers.has(file)) return buffers.get(file);
	var p = fetch(MODEL_BASE + file, { cache: 'force-cache' })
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

function pickClip(clips) {
	if (!clips || !clips.length) return null;
	var patterns = [/defaultwait01/i, /battlewait/i, /battleidle/i, /idle01/i, /defaultwait/i, /^idle$/i];
	for (var p = 0; p < patterns.length; p++) {
		for (var i = 0; i < clips.length; i++) {
			if (patterns[p].test(clips[i].name || '')) return clips[i];
		}
	}
	for (var j = 0; j < clips.length; j++) {
		if (/wait|idle/i.test(clips[j].name || '')) return clips[j];
	}
	return clips[0];
}

function measure(root) {
	// Skinned meshes ignore their own node transforms, so Box3.setFromObject
	// can be wildly off. Skin the vertices once on the CPU in the current pose.
	root.updateMatrixWorld(true);
	var box = new THREE.Box3();
	var tmp = new THREE.Box3();
	var v = new THREE.Vector3();
	root.traverse(function (o) {
		if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
		if (o.isSkinnedMesh && o.skeleton && typeof o.applyBoneTransform === 'function') {
			try {
				if (o.skeleton.update) o.skeleton.update();
				var pos = o.geometry.attributes.position;
				var count = Math.min(pos.count, 40000);
				for (var i = 0; i < count; i++) {
					v.fromBufferAttribute(pos, i);
					o.applyBoneTransform(i, v);
					v.applyMatrix4(o.matrixWorld);
					box.expandByPoint(v);
				}
				return;
			} catch (e) {}
		}
		if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
		if (o.geometry.boundingBox) {
			tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
			box.union(tmp);
		}
	});
	return box;
}

function silhouette(root, center, angle, scale) {
	// Half-width and half-height of the model as seen from the camera after
	// turning it by `angle` around Y (in normalized model units).
	var cos = Math.cos(angle), sin = Math.sin(angle);
	var hw = 0, hh = 0;
	var v = new THREE.Vector3();
	function add(v3) {
		var x = v3.x - center.x, y = v3.y - center.y, z = v3.z - center.z;
		var px = Math.abs(cos * x + sin * z) / scale;
		var py = Math.abs(y) / scale;
		if (px > hw) hw = px;
		if (py > hh) hh = py;
	}
	root.traverse(function (o) {
		if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
		if (o.isSkinnedMesh && o.skeleton && typeof o.applyBoneTransform === 'function') {
			try {
				var pos = o.geometry.attributes.position;
				var count = Math.min(pos.count, 40000);
				for (var i = 0; i < count; i++) {
					v.fromBufferAttribute(pos, i);
					o.applyBoneTransform(i, v);
					v.applyMatrix4(o.matrixWorld);
					add(v);
				}
				return;
			} catch (e) {}
		}
		var g = o.geometry;
		var posAttr = g.attributes.position;
		var c = Math.min(posAttr.count, 40000);
		for (var j = 0; j < c; j++) {
			v.fromBufferAttribute(posAttr, j);
			v.applyMatrix4(o.matrixWorld);
			add(v);
		}
	});
	return { hw: hw, hh: hh };
}

function buildModel(gltf, back) {
	var root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
	if (!root) throw new Error('empty model');
	root.updateMatrixWorld(true);
	var box = measure(root);
	if (box.isEmpty()) box = new THREE.Box3().setFromObject(root);
	var size = box.getSize(new THREE.Vector3());
	var center = box.getCenter(new THREE.Vector3());
	var maxDim = Math.max(size.x, size.y, size.z) || 1;

	var scene = new THREE.Scene();
	var pivot = new THREE.Group();
	root.position.sub(center);
	pivot.add(root);
	pivot.scale.setScalar(1 / maxDim);
	var holder = new THREE.Group();
	holder.add(pivot);
	// 3D models face the camera. Back sprites face away, but only turn most of
	// the way round (150 degrees, not 180) so some of the side still shows,
	// like Showdown's back sprites.
	holder.rotation.y = back ? (Math.PI * 5 / 6) : 0;
	// Turn the model slightly so it reads well as a battle sprite.
	scene.add(holder);
	scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7280, 2.4));
	var dir = new THREE.DirectionalLight(0xffffff, 1.7);
	dir.position.set(1.2, 2.2, 3);
	scene.add(dir);

	var camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
	camera.position.set(0, 0, 2.3);
	camera.lookAt(0, 0, 0);

	var mixer = null;
	var clip = pickClip(gltf.animations);
	if (clip) {
		mixer = new THREE.AnimationMixer(root);
		var action = mixer.clipAction(clip);
		action.play();
		action.time = Math.random() * Math.min(clip.duration || 1, 6);
	}
	var ext = silhouette(root, center, holder.rotation.y, maxDim);
	return { scene: scene, camera: camera, mixer: mixer, extent: { w: ext.hw * 2, h: ext.hh * 2 } };
}

function attach(img, info) {
	var file = manifest && manifest[info.id];
	if (!file) return;
	var entry = { img: img, id: info.id, back: info.back, canvas: null, ctx: null, scene: null, camera: null, mixer: null, extent: null, ready: false, dead: false };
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
		entry.extent = model.extent;
		if (!entry.canvas) {
			entry.canvas = document.createElement('canvas');
			entry.canvas.className = 'psn-3d-canvas';
			entry.canvas.setAttribute('aria-hidden', 'true');
			entry.ctx = entry.canvas.getContext('2d');
		}
		if (entry.img.parentNode) entry.img.parentNode.appendChild(entry.canvas);
		entry.ready = true;
	}).catch(function () {
		// No usable model: restore the normal GIF sprite.
		detach(entry);
	});
}

function disposeEntry(entry) {
	entry.dead = true;
	if (entry.mixer) { try { entry.mixer.stopAllAction(); } catch (e) {} entry.mixer = null; }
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
			if (cur.id === info.id && cur.back === info.back) continue;
			detach(cur);
		}
		if (manifest[info.id]) attach(img, info);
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
				if (cur && (!info || cur.id !== info.id || cur.back !== info.back)) detach(cur);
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
		// Fit the model's silhouette to the sprite box with a small margin.
		var aspect = pw / ph;
		var halfFov = (30 * Math.PI / 180) / 2;
		var tanFov = Math.tan(halfFov);
		var ext = sp.extent || { w: 1, h: 1 };
		var distH = (ext.h * 0.625) / tanFov;
		var distW = (ext.w * 0.625) / (tanFov * aspect);
		sp.camera.aspect = aspect;
		sp.camera.position.set(0, 0, Math.max(distH, distW, 1.2));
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
