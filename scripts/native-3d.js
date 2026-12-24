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
// The battle backdrop is replaced with an arena picture (/native/arenas):
// stadiums from Pokémon Sword and Shield and outdoor fields in the same
// style. The battle's normal backdrop image picks a group of arenas (snow,
// water, forest, cave, ...) and one of them is picked at random. The picture
// is shifted so the models stand on the ground: each model stands upright on
// the near or far ground line of the picture, with a camera above it that
// looks down at the field like the arena camera does. The canvas of every
// sprite is larger than its 2D sprite box, and the camera is fitted to the
// model's real (perspective) silhouette, so moving poses are not cut off.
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
var MAX_RENDER = 768;
var FILL = 0.86; // fraction of the visible sprite box the model's silhouette fills
// Extra canvas room around the sprite box, as a fraction of the box size (and
// a minimum in layout pixels), so moving poses (idle bobbing, tails, wings,
// attacks) are not cut off by the canvas edge. The model keeps the size it
// has in the sprite box; the extra room is only for motion.
var VIEW_PAD_X = 0.55;
var VIEW_PAD_Y = 0.55;
var VIEW_PAD_MIN = 20;
var CLOUD_PER_POSE = 420; // model points kept per idle pose for the camera fit
var GROUND_BAND = 0.05; // part of the model height counted as touching the ground
// Height of the camera above the ground point, in radians (about 17 degrees):
// the model is seen a little from above, like the arena camera sees the field.
// The model itself stays upright, so its feet and tail rest on the ground.
var MODEL_ELEVATION = 0.30;
// Enemy (front) sprites turn a little toward the player's Pokémon on the left
// instead of facing the camera straight on. Player (back) sprites face away,
// but only turn most of the way round (150 degrees, not 180) so some of the
// side still shows, like Showdown's back sprites.
var FRONT_TURN = -Math.PI / 15;
var BACK_TURN = Math.PI * 5 / 6;
var STAGE_MARGIN = 6; // px kept clear at the stage edges (layout px)
var STAGE_BOTTOM_RESERVE = 72; // px at the bottom of the stage kept clear for the message bar
var IDLE_SAMPLES = 8; // poses sampled across the idle loop to size the model
var FIT_PAD = 1.05; // extra room for poses between the samples
var BG_ASPECT = 16 / 9;
var BG_MIN_W = 960;
var BG_MAX_W = 1360;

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
var bgStages = new Map(); // .innerbattle element -> { canvas, ctx }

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
// When `cloud` is given, every `stride`-th vertex is also added to it as
// rotated-frame points (x, y, z) for the perspective camera fit.
function viewBounds(root, angle, cloud, stride) {
	var cos = Math.cos(angle), sin = Math.sin(angle);
	var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
	var n = 0;
	eachVertex(root, function (v) {
		var px = cos * v.x + sin * v.z;
		var pz = -sin * v.x + cos * v.z;
		if (px < minX) minX = px;
		if (px > maxX) maxX = px;
		if (v.y < minY) minY = v.y;
		if (v.y > maxY) maxY = v.y;
		if (pz < minZ) minZ = pz;
		if (pz > maxZ) maxZ = pz;
		n++;
		if (cloud && (n % stride) === 0) cloud.push(px, v.y, pz);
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
	var idleDur = 0;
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
		idleDur = (idleAction.getClip && idleAction.getClip().duration) || clips[0].duration || 0;
		idleAction.time = Math.min(idleDur * 0.35, 2);
		mixer.update(0);
		root.updateMatrixWorld(true);
	}

	var angle = back ? BACK_TURN : FRONT_TURN;

	// Center the model on its projected silhouette, not its bounding box, so
	// long tails or wide wings do not push the body off-center. Measure the
	// union of several poses across the idle loop so parts that move (wings,
	// tails, arms) stay inside the view. The same samples give a small cloud
	// of points (in the rotated frame) that the draw step projects to fit the
	// camera to the real silhouette of every Pokémon.
	var cos = Math.cos(angle), sin = Math.sin(angle);
	root.position.sub(center);
	var idleHold = Math.min(idleDur * 0.35, 2);
	var samples = idleDur > 0.05 ? IDLE_SAMPLES : 1;
	var total = 0;
	root.traverse(function (o) {
		if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
			total += Math.min(o.geometry.attributes.position.count, 40000);
		}
	});
	var stride = Math.max(1, Math.ceil(total / CLOUD_PER_POSE));
	var cloud = [];
	var vb = null;
	for (var s = 0; s < samples; s++) {
		if (samples > 1) {
			idleAction.time = idleDur * (s / samples);
			mixer.update(0);
		}
		root.updateMatrixWorld(true);
		var b = viewBounds(root, angle, cloud, stride);
		if (!vb) {
			vb = b;
		} else {
			if (b.minX < vb.minX) vb.minX = b.minX;
			if (b.maxX > vb.maxX) vb.maxX = b.maxX;
			if (b.minY < vb.minY) vb.minY = b.minY;
			if (b.maxY > vb.maxY) vb.maxY = b.maxY;
			if (b.minZ < vb.minZ) vb.minZ = b.minZ;
			if (b.maxZ > vb.maxZ) vb.maxZ = b.maxZ;
		}
	}
	if (samples > 1) {
		idleAction.time = idleHold;
		mixer.update(0);
		root.updateMatrixWorld(true);
	}
	// Center the model left-right and front-back on its silhouette, and set its
	// lowest point (feet, tail) on the ground at y = 0.
	var cx = (vb.minX + vb.maxX) / 2, cy = vb.minY, cz = (vb.minZ + vb.maxZ) / 2;
	// Inverse rotation of (-cx, -cy, -cz) back into the holder's local space.
	root.position.x += cos * -cx - sin * -cz;
	root.position.y += -cy;
	root.position.z += sin * -cx + cos * -cz;
	root.updateMatrixWorld(true);
	var rawH = Math.max(vb.maxY - vb.minY, 0.001);
	var ground = [];
	for (var k = 0; k < cloud.length; k += 3) {
		cloud[k] -= cx;
		cloud[k + 1] -= cy;
		cloud[k + 2] -= cz;
		// Points near the ground (paws, feet, tail tip): the shadow goes there.
		if (cloud[k + 1] <= rawH * GROUND_BAND) ground.push(cloud[k], cloud[k + 1], cloud[k + 2]);
	}
	var ext = {
		w: Math.max(vb.maxX - vb.minX, 0.001) * FIT_PAD,
		h: rawH * FIT_PAD
	};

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
		extent: ext,
		points: cloud,
		ground: ground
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
	var entry = { img: img, id: info.id, back: info.back, shiny: info.shiny, canvas: null, ctx: null, scene: null, camera: null, mixer: null, idle: null, actions: null, oneshot: null, extent: null, points: null, ground: null, fit: null, ready: false, dead: false };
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
		entry.points = model.points;
		entry.ground = model.ground;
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
	entry.canvas = null; entry.ctx = null; entry.scene = null; entry.camera = null; entry.extent = null; entry.points = null; entry.ground = null; entry.fit = null; entry.ready = false;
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
	syncBackgrounds();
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

// ---------------------------------------------------------------------------
// Arena backgrounds
// ---------------------------------------------------------------------------

// The battle arena is a stadium screenshot from Pokémon Sword and Shield
// (see vendor/arenas/README.md). The picture is drawn zoomed and shifted so
// the floor lines up with the 3D models: the player's Pokémon stands on the
// near side of the pitch and the opponent on the far side, both below the
// wall at the back of the field.
var ARENA_BASE = '/native/arenas/';
// In the arena picture (fraction of the picture height): feet lines of the
// player's Pokémon (near) and the opponent (far) as they stand in the game.
var ARENA_NEAR_SRC = 0.86;
var ARENA_FAR_SRC = 0.70;
// On the battle stage (fraction of the stage height): feet lines of the near
// and far 3D sprite models, about the bottom of their sprite boxes.
var ARENA_NEAR_Y = 0.77;
var ARENA_FAR_Y = 0.54;
// Horizontal centre of the visible part of the picture (fraction of width).
// The crop drops the side edges of the stadium.
var ARENA_FOCUS_X = 0.5;

var arenaImages = {}; // arena name -> { img, ok, failed }

function arenaImage(name) {
	var rec = arenaImages[name];
	if (rec) return rec;
	rec = { img: new Image(), ok: false, failed: false };
	rec.img.onload = function () { rec.ok = true; };
	rec.img.onerror = function () { rec.failed = true; };
	rec.img.src = ARENA_BASE + name + '.jpg';
	arenaImages[name] = rec;
	return rec;
}

// Arena choices for each type of Showdown backdrop. A battle picks one of
// the arenas in its list at random, so the same kind of backdrop does not
// always give the same picture.
var ARENA_SETS = {
	snow: ['circhester', 'snowfield'],
	desert: ['motostoke', 'canyon'],
	water: ['hulbury', 'lake'],
	forest: ['turffield', 'woods', 'route'],
	cave: ['hammerlocke', 'cave'],
	dark: ['ballonlea', 'route'],
	city: ['standard', 'turffield'],
	meadow: ['wyndon', 'route', 'lake'],
};
function arenaCandidates(backdrop) {
	var s = String(backdrop || '').toLowerCase();
	if (/snow|ice/.test(s)) return ARENA_SETS.snow;
	if (/desert|sand/.test(s)) return ARENA_SETS.desert;
	if (/beach|shore|sea|ocean|water|river|aquacorde/.test(s)) return ARENA_SETS.water;
	if (/forest/.test(s)) return ARENA_SETS.forest;
	if (/cave|volcano|thunder|damp|earthy/.test(s)) return ARENA_SETS.cave;
	if (/dark|night/.test(s)) return ARENA_SETS.dark;
	if (/city|library|arena|skypillar|drake|wallace|indoors/.test(s)) return ARENA_SETS.city;
	return ARENA_SETS.meadow;
}

function backdropEl(stage) {
	for (var i = 0; i < stage.children.length; i++) {
		var el = stage.children[i];
		if (el.classList && el.classList.contains('backdrop')) return el;
	}
	return null;
}

function attachBackground(stage) {
	if (bgStages.has(stage)) return;
	if (stage.querySelector(':scope > canvas.psn-3d-bg')) return;
	var c = document.createElement('canvas');
	c.className = 'psn-3d-bg';
	c.setAttribute('aria-hidden', 'true');
	c.width = 1280;
	c.height = 720;
	var bd = backdropEl(stage);
	if (bd && bd.parentNode === stage) stage.insertBefore(c, bd.nextSibling);
	else stage.insertBefore(c, stage.firstChild);
	stage.classList.add('psn-3d-bg-on');
	bgStages.set(stage, { canvas: c, ctx: c.getContext('2d'), key: null, name: '', w: 0, h: 0, ready: false });
}

function removeBackground(stage, rec) {
	if (rec && rec.canvas && rec.canvas.parentNode) rec.canvas.parentNode.removeChild(rec.canvas);
	if (stage) stage.classList.remove('psn-3d-bg-on');
}

function syncBackgrounds() {
	var stages = document.querySelectorAll('.innerbattle');
	for (var i = 0; i < stages.length; i++) attachBackground(stages[i]);
	bgStages.forEach(function (rec, stage) {
		if (!stage.isConnected) {
			removeBackground(stage, rec);
			bgStages.delete(stage);
		}
	});
}

// Draw the arena picture so that the picture's near and far feet lines land
// on the near and far sprite feet lines of the stage.
function drawArena(rec, arena) {
	var c = rec.canvas, x = rec.ctx;
	var w = c.width, h = c.height;
	var zoom = (ARENA_NEAR_Y - ARENA_FAR_Y) / (ARENA_NEAR_SRC - ARENA_FAR_SRC);
	var top = ARENA_NEAR_Y - zoom * ARENA_NEAR_SRC;
	x.imageSmoothingEnabled = true;
	x.imageSmoothingQuality = 'high';
	if (!arena.ok) {
		// Picture not loaded yet (or missing): plain field and stand colours.
		var g = x.createLinearGradient(0, 0, 0, h);
		g.addColorStop(0, '#3a4a5c');
		g.addColorStop(0.46, '#3a4a5c');
		g.addColorStop(0.47, '#4d7a4a');
		g.addColorStop(1, '#3f6a3d');
		x.fillStyle = g;
		x.fillRect(0, 0, w, h);
		return;
	}
	var img = arena.img;
	var drawH = h * zoom;
	var drawW = drawH * (img.naturalWidth / img.naturalHeight);
	x.fillStyle = '#000000';
	x.fillRect(0, 0, w, h);
	x.drawImage(img, w * ARENA_FOCUS_X - drawW / 2, h * top, drawW, drawH);
}

function renderBackgrounds() {
	if (!bgStages.size) return;
	var dpr = Math.min(window.devicePixelRatio || 1, 2);
	bgStages.forEach(function (rec, stage) {
		var bd = backdropEl(stage);
		var key = bd ? bd.style.backgroundImage : '';
		// New battle or new backdrop: pick an arena for it at random.
		if (rec.key !== key) {
			rec.key = key;
			var list = arenaCandidates(key);
			rec.name = list[Math.floor(Math.random() * list.length)];
			rec.w = 0;
		}
		var rect = stage.getBoundingClientRect();
		var w = Math.round((rect.width || 640) * dpr);
		w = Math.max(BG_MIN_W, Math.min(BG_MAX_W, w));
		var h = Math.round(w / BG_ASPECT);
		var arena = arenaImage(rec.name);
		if (rec.w === w && rec.h === h && rec.ready === arena.ok) return;
		if (rec.canvas.width !== w || rec.canvas.height !== h) {
			rec.canvas.width = w;
			rec.canvas.height = h;
		}
		rec.w = w;
		rec.h = h;
		rec.ready = arena.ok;
		drawArena(rec, arena);
	});
}

// Camera for one sprite: fit the model's projected silhouette (the points
// sampled across the idle loop) into the target size, centred left-right in
// the viewport, with its lowest point on the feet line (bottomNdc). The
// camera sits above the ground in front of the model (MODEL_ELEVATION) and is
// aimed down at it. Distance, pitch and sideways offset are solved in a few
// fixed-point steps because a perspective projection does not scale linearly
// with distance, so the fit is exact for every model whatever its depth.
function fitCamera(sp, aspect, bottomNdc, fitW, fitH) {
	var key = aspect.toFixed(4) + ',' + bottomNdc.toFixed(4) + ',' + fitW.toFixed(4) + ',' + fitH.toFixed(4);
	if (sp.fit && sp.fit.key === key) return sp.fit;
	var tanFov = Math.tan(15 * Math.PI / 180);
	var sinE = Math.sin(MODEL_ELEVATION), cosE = Math.cos(MODEL_ELEVATION);
	var ext = sp.extent || { w: 1, h: 1 };
	var pts = sp.points;
	if (!pts || pts.length < 9) {
		// No point cloud (should not happen): use the corners of the bounds.
		var hw = ext.w / 2, hh = ext.h / FIT_PAD;
		pts = [-hw, 0, 0, hw, 0, 0, -hw, hh, 0, hw, hh, 0, -hw, hh * 0.5, hw * 0.3, hw, hh * 0.5, -hw * 0.3];
	}
	fitW = Math.max(fitW, 0.01);
	fitH = Math.max(fitH, 0.01);
	var kx = 1 / (tanFov * aspect), ky = 1 / tanFov;
	var D = (ext.h * cosE / (2 * fitH * tanFov) + ext.w / (2 * fitW * tanFov * aspect)) * 0.65;
	var alpha = MODEL_ELEVATION - Math.atan(-bottomNdc * tanFov);
	var ox = 0;
	var minX = 0, maxX = 0, minY = 0, maxY = 0;
	for (var it = 0; it < 12; it++) {
		var camY = D * sinE, camZ = D * cosE;
		var ca = Math.cos(alpha), sa = Math.sin(alpha);
		minX = Infinity; maxX = -Infinity; minY = Infinity; maxY = -Infinity;
		for (var i = 0; i < pts.length; i += 3) {
			var dx = pts[i] - ox, dy = pts[i + 1] - camY, dz = pts[i + 2] - camZ;
			var depth = -dy * sa - dz * ca;
			if (depth < 0.01) depth = 0.01;
			var px = dx * kx / depth;
			var py = (dy * ca - dz * sa) * ky / depth;
			if (px < minX) minX = px;
			if (px > maxX) maxX = px;
			if (py < minY) minY = py;
			if (py > maxY) maxY = py;
		}
		var curW = Math.max(maxX - minX, 1e-4), curH = Math.max(maxY - minY, 1e-4);
		var sc = Math.max(curW / (2 * fitW), curH / (2 * fitH));
		if (sc < 0.5) sc = 0.5;
		if (sc > 2) sc = 2;
		D = Math.min(D * sc, 900);
		var da = (bottomNdc - minY) * tanFov;
		if (da < -0.1) da = -0.1;
		if (da > 0.1) da = 0.1;
		alpha += da;
		ox += ((minX + maxX) / 2) * D * tanFov * aspect;
	}
	// Final projection with the solved camera, and the shadow spot under the
	// points that touch the ground.
	var camY = D * sinE, camZ = D * cosE;
	var ca = Math.cos(alpha), sa = Math.sin(alpha);
	minX = Infinity; maxX = -Infinity; minY = Infinity; maxY = -Infinity;
	for (var j = 0; j < pts.length; j += 3) {
		var dx2 = pts[j] - ox, dy2 = pts[j + 1] - camY, dz2 = pts[j + 2] - camZ;
		var depth2 = -dy2 * sa - dz2 * ca;
		if (depth2 < 0.01) depth2 = 0.01;
		var px2 = dx2 * kx / depth2;
		var py2 = (dy2 * ca - dz2 * sa) * ky / depth2;
		if (px2 < minX) minX = px2;
		if (px2 > maxX) maxX = px2;
		if (py2 < minY) minY = py2;
		if (py2 > maxY) maxY = py2;
	}
	var gx = (minX + maxX) / 2, gy = bottomNdc, gw = (maxX - minX) * 0.25;
	var gp = sp.ground;
	if (gp && gp.length >= 3) {
		var gminX = Infinity, gmaxX = -Infinity, gsumY = 0, gn = 0;
		for (var g = 0; g < gp.length; g += 3) {
			var gdx = gp[g] - ox, gdy = gp[g + 1] - camY, gdz = gp[g + 2] - camZ;
			var gd = -gdy * sa - gdz * ca;
			if (gd < 0.01) gd = 0.01;
			var gpx = gdx * kx / gd;
			var gpy = (gdy * ca - gdz * sa) * ky / gd;
			if (gpx < gminX) gminX = gpx;
			if (gpx > gmaxX) gmaxX = gpx;
			gsumY += gpy;
			gn++;
		}
		if (gn && isFinite(gminX)) {
			gx = (gminX + gmaxX) / 2;
			gy = gsumY / gn;
			gw = Math.max((gmaxX - gminX) * 0.5, (maxX - minX) * 0.16);
		}
	}
	sp.fit = {
		key: key,
		D: D,
		ox: ox,
		alpha: alpha,
		sinE: sinE,
		cosE: cosE,
		yLook: camY - camZ * Math.tan(alpha),
		minX: minX,
		maxX: maxX,
		gx: gx,
		gy: gy,
		gw: gw
	};
	return sp.fit;
}

function draw(now) {
	rafId = window.requestAnimationFrame(draw);
	if (!enabled) return;
	var dt = lastTime ? Math.min(0.1, (now - lastTime) / 1000) : 0;
	lastTime = now;
	renderBackgrounds();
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
		// Sprite box: the 2D sprite's layout box. The model keeps the size it
		// has in this box.
		var box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
		var stage = img.closest ? img.closest('.innerbattle') : null;
		var stageBox = null;
		// Screen y of the arena floor line the feet of the model stand on.
		var feetY = null;
		var scl = 1, scly = 1;
		if (stage && stage.offsetWidth && stage.offsetHeight) {
			var sr = stage.getBoundingClientRect();
			scl = sr.width / stage.offsetWidth;
			scly = sr.height / stage.offsetHeight;
			if (!scl || !isFinite(scl)) scl = 1;
			if (!scly || !isFinite(scly)) scly = 1;
			stageBox = {
				left: sr.left + STAGE_MARGIN * scl,
				top: sr.top + STAGE_MARGIN * scly,
				right: sr.right - STAGE_MARGIN * scl,
				bottom: sr.bottom - STAGE_BOTTOM_RESERVE * scly
			};
			// The sprite box clipped to the battle stage, above the message bar.
			box.left = Math.max(box.left, stageBox.left);
			box.top = Math.max(box.top, stageBox.top);
			box.right = Math.min(box.right, stageBox.right);
			box.bottom = Math.min(box.bottom, stageBox.bottom);
			// Stand on the arena floor: the feet of the model follow the floor
			// line of the arena picture (near side for the player, far side for
			// the opponent). The box is extended down to that line, so a short
			// sprite box (small Pokémon) still reaches the floor.
			feetY = sr.top + (sp.back ? ARENA_NEAR_Y : ARENA_FAR_Y) * sr.height;
			var needBottom = Math.min(feetY + 10 * scly, stageBox.bottom);
			if (needBottom > box.bottom) box.bottom = needBottom;
		}
		var bw = box.right - box.left, bh = box.bottom - box.top;
		if (bw < 6 || bh < 6) {
			if (sp.canvas.style.display !== 'none') sp.canvas.style.display = 'none';
			return;
		}
		// Viewport: the sprite box plus room on every side for moving poses
		// (idle bobbing, tails, wings, attacks), kept inside the battle stage
		// and centred on the sprite. The model is still sized from the sprite
		// box, so the extra room never makes it bigger.
		var view = { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
		var padX = Math.max(bw * VIEW_PAD_X, VIEW_PAD_MIN * scl);
		var padY = Math.max(bh * VIEW_PAD_Y, VIEW_PAD_MIN * scly);
		var cx = (box.left + box.right) / 2;
		view.top = box.top - padY;
		view.bottom = Math.max(box.bottom, feetY === null ? box.bottom : feetY + 10 * scly) + padY;
		if (stageBox) {
			// If one side hits the stage edge, pull the other side in by the
			// same amount so the sprite stays in the middle of its canvas.
			var halfW = Math.min(bw / 2 + padX, cx - stageBox.left, stageBox.right - cx);
			view.left = cx - halfW;
			view.right = cx + halfW;
			if (view.top < stageBox.top) view.top = stageBox.top;
			if (view.bottom > stageBox.bottom) view.bottom = stageBox.bottom;
		} else {
			view.left = box.left - padX;
			view.right = box.right + padX;
		}
		var vw = view.right - view.left, vh = view.bottom - view.top;
		if (vw < 6 || vh < 6) {
			if (sp.canvas.style.display !== 'none') sp.canvas.style.display = 'none';
			return;
		}
		// Where the feet line is in the canvas (0 top..1 bottom).
		var feetFrac;
		if (feetY === null || feetY > view.bottom) feetFrac = (1 + FILL) / 2;
		else if (feetY < view.top) feetFrac = 0;
		else feetFrac = (feetY - view.top) / vh;
		// Size target: the model fills the same part of the sprite box as
		// before (FILL of the box height above the feet line, or of its
		// width), not of the bigger viewport.
		var feetFracBox;
		if (feetY === null || feetY > box.bottom) feetFracBox = (1 + FILL) / 2;
		else if (feetY < box.top) feetFracBox = 0;
		else feetFracBox = (feetY - box.top) / bh;
		var fitH = Math.min(FILL, Math.max(0.2, feetFracBox - 0.03)) * bh / vh / FIT_PAD;
		var fitW = FILL * bw / vw / FIT_PAD;
		// Canvas resolution: match the displayed viewport, capped.
		var ratio = Math.min(1, MAX_RENDER / Math.max(vw * dpr, vh * dpr));
		var pw = Math.max(8, Math.round(vw * dpr * ratio));
		var ph = Math.max(8, Math.round(vh * dpr * ratio));
		// The canvas is absolutely positioned inside the same container as the
		// sprite image. The battle stage is often CSS-scaled to fit the window,
		// so convert the viewport's screen box back into the container's layout
		// pixels (divide by the scale between layout and screen size).
		var op = img.offsetParent || document.body;
		var opr = op.getBoundingClientRect();
		var sx = op.offsetWidth ? opr.width / op.offsetWidth : 1;
		var sy = op.offsetHeight ? opr.height / op.offsetHeight : 1;
		if (!sx || !isFinite(sx)) sx = 1;
		if (!sy || !isFinite(sy)) sy = 1;
		sp.canvas.style.left = ((view.left - opr.left) / sx - (op.clientLeft || 0) + op.scrollLeft) + 'px';
		sp.canvas.style.top = ((view.top - opr.top) / sy - (op.clientTop || 0) + op.scrollTop) + 'px';
		sp.canvas.style.width = (vw / sx) + 'px';
		sp.canvas.style.height = (vh / sy) + 'px';
		sp.canvas.style.opacity = String(opacity);
		sp.canvas.style.display = 'block';
		if (sp.mixer) sp.mixer.update(dt);
		// Fit the camera to the model's projected silhouette: centred in the
		// viewport, lowest point on the floor line (feetFrac), as large as the
		// sprite box allows. The model stands upright on y = 0 in its scene and
		// the camera sits above it (MODEL_ELEVATION), so its feet and tail rest
		// on the ground.
		var aspect = pw / ph;
		var fit = fitCamera(sp, aspect, 1 - 2 * feetFrac, fitW, fitH);
		sp.camera.aspect = aspect;
		sp.camera.position.set(fit.ox, fit.D * fit.sinE, fit.D * fit.cosE);
		sp.camera.lookAt(fit.ox, fit.yLook, 0);
		sp.camera.updateProjectionMatrix();
		gl.setSize(pw, ph, false);
		gl.render(sp.scene, sp.camera);
		if (fb.w !== pw || fb.h !== ph) {
			fb.canvas.width = pw; fb.canvas.height = ph; fb.w = pw; fb.h = ph;
		}
		fb.ctx.clearRect(0, 0, pw, ph);
		fb.ctx.drawImage(gl.domElement, 0, 0);
		if (sp.canvas.width !== pw || sp.canvas.height !== ph) {
			sp.canvas.width = pw; sp.canvas.height = ph;
		}
		// Soft contact shadow on the ground under the model, then the model.
		var sh = sp.ctx;
		sh.clearRect(0, 0, pw, ph);
		var rx = Math.max((fit.maxX - fit.minX) * pw * 0.2125, fit.gw * pw * 0.45, 2.5);
		var ry = Math.max(rx * 0.26, 2);
		if (rx > 2) {
			var shX = (1 + fit.gx) / 2 * pw;
			var shY = (1 - fit.gy) / 2 * ph;
			var below = Math.max(ph - shY, 3);
			if (ry > below) ry = below;
			sh.save();
			sh.translate(shX, shY);
			sh.scale(rx, ry);
			var sg = sh.createRadialGradient(0, 0, 0.1, 0, 0, 1);
			sg.addColorStop(0, 'rgba(0,0,0,0.55)');
			sg.addColorStop(0.55, 'rgba(0,0,0,0.3)');
			sg.addColorStop(1, 'rgba(0,0,0,0)');
			sh.fillStyle = sg;
			sh.beginPath();
			sh.arc(0, 0, 1, 0, Math.PI * 2);
			sh.fill();
			sh.restore();
		}
		sh.drawImage(fb.canvas, 0, 0);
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
	bgStages.forEach(function (rec, stage) { removeBackground(stage, rec); });
	bgStages.clear();
	Array.prototype.slice.call(document.querySelectorAll('canvas.psn-3d-bg')).forEach(function (el) {
		if (el.parentNode) el.parentNode.removeChild(el);
	});
	Array.prototype.slice.call(document.querySelectorAll('.innerbattle.psn-3d-bg-on')).forEach(function (el) {
		el.classList.remove('psn-3d-bg-on');
	});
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
