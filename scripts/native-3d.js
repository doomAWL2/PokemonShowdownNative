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
// The battle backdrop is replaced with a stadium drawn in code (no pictures):
// lit stands, an LED board and a lined pitch in the colours of the battle's
// own backdrop group (snow, water, forest, cave, ...). Models stand upright
// on the near or far ground line of the pitch, with a camera above them that
// looks down at the field like the arena camera does. Models are sized from
// their real height in metres and drawn on a battlefield canvas (the whole
// stage in the fullscreen 2.0.0 battle UI); the camera is fitted to each
// model's real (perspective) outline, and the canvas (plus a small size cut
// for big movers) keeps every idle, attack, special and hit pose inside it.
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
var MAX_RENDER = 1024;
// The model pack is in metres, so a model's height is its real height. The
// model outline is sized as a fraction of the stage height:
var SIZE_NEAR_PER_M = 0.28; // player's (back) sprite: typical 1.5-2 m Pokémon
var SIZE_NEAR_MIN = 0.37; // small Pokémon (Eevee, Pikachu) still look big
var SIZE_NEAR_MAX = 0.57;
var SIZE_FAR_PER_M = 0.185; // opponent's (front) sprite is a little smaller
var SIZE_FAR_MIN = 0.25;
var SIZE_FAR_MAX = 0.41;
var SIZE_MAX_W = 0.62; // widest outline allowed, fraction of stage height
var SIZE_PAD = 0.97; // keep a little room inside those limits
var CROWD_SCALE = 0.80; // doubles and FFA: more Pokémon on the field
// Battlefield in layout pixels of the 640x360 battle stage. The 3D canvases
// cover the field, so a moving model is only cut at its edges (and the solve
// step keeps every pose inside them).
var CARD_WIDTH = 100; // classic layout: side card width (measured at runtime)
var FIELD_EDGE = 4; // gap between the field and the stage edge / side card
var FIELD_TOP = 4;
var FULL_FIELD_TOP = 40; // fullscreen battle: strip at the top for turn / weather / message
var VIEW_PAD = 3; // layout px kept clear at the viewport edges
var STATBAR_TOP = 6; // classic layout: HP bars in the top corners in 3D mode
var STAGE_BOTTOM_RESERVE = 72; // classic layout: px kept clear for the message bar
// Fullscreen battle slots (layout px of the 640x360 stage). The near Pokémon
// stands left of centre, the far one right of centre, like the Sword/Shield
// games. scripts/native-battle.js uses the same numbers for GIF fallbacks.
var FULL_NEAR_X = 218;
var FULL_FAR_X = 438;
var SHOW_NEAR_X = 210;
var SHOW_FAR_X = 430;
var FULL_SLOT_STEP = 132; // fullscreen doubles: distance between partners of one side
var CLOUD_PER_POSE = 300; // model points kept per pose for the camera fit
// Directions whose furthest points of a pose are always kept: the 6 axes, the
// 12 face diagonals and the 8 corner diagonals of the model's box. They pin
// the outline (ear tips, wing tips, tails) so the camera fit is exact.
var EXTREME_DIRS = (function () {
	var dirs = [];
	for (var x = -1; x <= 1; x++) {
		for (var y = -1; y <= 1; y++) {
			for (var z = -1; z <= 1; z++) {
				if (!x && !y && !z) continue;
				var len = Math.sqrt(x * x + y * y + z * z);
				dirs.push(x / len, y / len, z / len);
			}
		}
	}
	return dirs;
})();
var GROUND_BAND = 0.05; // part of the model height counted as touching the ground
// Height of the camera above the ground point, in radians (about 11 degrees):
// the model is seen a little from above, like the arena camera sees the field.
// The model itself stays upright, so its feet and tail rest on the ground.
var MODEL_ELEVATION = 0.19;
var TAN_FOV = Math.tan(15 * Math.PI / 180);
var SIN_E = Math.sin(MODEL_ELEVATION);
var COS_E = Math.cos(MODEL_ELEVATION);
// Battle poses: a model at rotation 0 faces the camera (+Z), a positive turn
// moves its face toward +X (the right of the screen). Enemy (front) models
// turn their face toward the player's Pokémon on the left; player (back)
// models show their back, turned toward the enemy on the right.
var FRONT_TURN = -0.75;
var BACK_TURN = Math.PI - 0.66;
var IDLE_SAMPLES = 8; // poses sampled across the idle loop
var ONESHOT_ROLES = ['attack', 'special', 'hit']; // clips whose poses must stay in view
var ONESHOT_RATE = 12; // poses per second sampled from a one-shot clip
var FIT_PAD = 1.05; // extra room for poses between the samples
var BG_ASPECT = 16 / 9;
var BG_MIN_W = 1280;
var BG_MAX_W = 1920;
// Feet lines of the models on the stage (fraction of the stage height). They
// are where the Sword/Shield stadium picture's own pitch lines put them.
var ARENA_NEAR_Y = 0.775;
var ARENA_FAR_Y = 0.545;
var ARENA_BASE = '/native/arenas/';
var ARENA_NEAR_SRC = 0.86; // near feet line in the picture (fraction of height)
var ARENA_FAR_SRC = 0.70; // far feet line in the picture
// Fullscreen battle: the whole field is seen by one shared camera, like the
// arena camera of the games, so the near and far Pokémon stand in the same
// 3D space as the stadium behind them. The camera horizon lies on the horizon
// of the stadium picture, and its height is solved so the near feet line gets
// the SIZE_NEAR_PER_M scale; the far feet line then falls on its own depth.
var ARENA_HORIZON_SRC = 0.46; // horizon of the pitch in the stadium pictures
var FULL_ELEV = 0.20; // camera looks down by about 11.5 degrees
var FULL_HORIZON_Y = ARENA_NEAR_Y - (ARENA_NEAR_SRC - ARENA_HORIZON_SRC) * ((ARENA_NEAR_Y - ARENA_FAR_Y) / (ARENA_NEAR_SRC - ARENA_FAR_SRC));
var FULL_F = (0.5 - FULL_HORIZON_Y) * 360 / Math.tan(FULL_ELEV); // focal length in layout px
var FULL_CAM_H = (ARENA_NEAR_Y - FULL_HORIZON_Y) * 360 * Math.cos(FULL_ELEV) / (SIZE_NEAR_PER_M * 360); // camera height in metres
var FULL_SIN = Math.sin(FULL_ELEV), FULL_COS = Math.cos(FULL_ELEV);
// Depth of each side: ppm = layout px per metre, D = distance along the
// camera axis, Z = distance down the pitch from the camera.
var FULL_SIDE = (function () {
	var out = {};
	var sides = [['near', ARENA_NEAR_Y], ['far', ARENA_FAR_Y]];
	for (var i = 0; i < sides.length; i++) {
		var yPx = sides[i][1] * 360;
		var ppm = (yPx - FULL_HORIZON_Y * 360) * FULL_COS / FULL_CAM_H;
		var D = FULL_F / ppm;
		out[sides[i][0]] = { ppm: ppm, D: D, Z: (D - FULL_CAM_H * FULL_SIN) / FULL_COS };
	}
	return out;
})();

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
// When `cloud` is given, points of the pose are added to it as rotated-frame
// points (x, y, z) for the perspective camera fit: every `stride`-th vertex,
// plus the furthest point in each of the EXTREME_DIRS directions so the
// outline of the pose is always exact.
function viewBounds(root, angle, cloud, stride) {
	var cos = Math.cos(angle), sin = Math.sin(angle);
	var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
	var nd = EXTREME_DIRS.length / 3;
	var best = null, bestP = null;
	if (cloud) {
		best = new Array(nd);
		bestP = new Array(nd * 3);
		for (var bi = 0; bi < nd; bi++) best[bi] = -Infinity;
	}
	var n = 0;
	eachVertex(root, function (v) {
		var px = cos * v.x + sin * v.z;
		var py = v.y;
		var pz = -sin * v.x + cos * v.z;
		if (px < minX) minX = px;
		if (px > maxX) maxX = px;
		if (py < minY) minY = py;
		if (py > maxY) maxY = py;
		if (pz < minZ) minZ = pz;
		if (pz > maxZ) maxZ = pz;
		n++;
		if (cloud && (n % stride) === 0) cloud.push(px, py, pz);
		if (best) {
			for (var d = 0, di = 0; d < nd; d++, di += 3) {
				var dot = EXTREME_DIRS[di] * px + EXTREME_DIRS[di + 1] * py + EXTREME_DIRS[di + 2] * pz;
				if (dot > best[d]) {
					best[d] = dot;
					bestP[di] = px;
					bestP[di + 1] = py;
					bestP[di + 2] = pz;
				}
			}
		}
	});
	if (best && n) {
		for (var k = 0; k < nd * 3; k += 3) cloud.push(bestP[k], bestP[k + 1], bestP[k + 2]);
	}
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
	// Sample the attack, special and hit clips too. A Pokémon must not leave
	// its viewport while it moves, so the draw step checks these poses and
	// makes the model smaller (or moves it sideways) when a move would not fit.
	var moves = [];
	if (mixer) {
		mixer.stopAllAction();
		var movesStride = stride * 3;
		for (var ri = 0; ri < ONESHOT_ROLES.length; ri++) {
			var one = actions[ONESHOT_ROLES[ri]];
			if (!one || one === idleAction) continue;
			var oneDur = (one.getClip && one.getClip().duration) || 0;
			if (!(oneDur > 0.05)) continue;
			one.reset();
			one.setLoop(THREE.LoopOnce, 1);
			one.clampWhenFinished = true;
			one.play();
			var oneSamples = Math.max(3, Math.min(24, Math.ceil(oneDur * ONESHOT_RATE)));
			for (var mi = 0; mi < oneSamples; mi++) {
				one.time = oneDur * (mi / oneSamples);
				mixer.update(0);
				root.updateMatrixWorld(true);
				viewBounds(root, angle, moves, movesStride);
			}
		}
		// Put the idle loop back in its battle pose.
		mixer.stopAllAction();
		idleAction.reset();
		idleAction.setLoop(THREE.LoopRepeat, Infinity);
		idleAction.play();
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
	for (var mk = 0; mk < moves.length; mk += 3) {
		moves[mk] -= cx;
		moves[mk + 1] -= cy;
		moves[mk + 2] -= cz;
	}
	var allPts = moves.length ? cloud.concat(moves) : cloud;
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
		holder: holder,
		camera: camera,
		mixer: mixer,
		idle: idleAction,
		actions: actions,
		extent: ext,
		points: cloud,
		motion: allPts,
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
	var entry = { img: img, id: info.id, back: info.back, shiny: info.shiny, canvas: null, ctx: null, scene: null, holder: null, camera: null, mixer: null, idle: null, actions: null, oneshot: null, extent: null, points: null, motion: null, ground: null, fit: null, slotCx: null, slotShow: null, slotMoveAt: 0, ready: false, dead: false };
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
		entry.holder = model.holder;
		entry.camera = model.camera;
		entry.mixer = model.mixer;
		entry.idle = model.idle;
		entry.actions = model.actions;
		entry.extent = model.extent;
		entry.points = model.points;
		entry.motion = model.motion;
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
	entry.canvas = null; entry.ctx = null; entry.scene = null; entry.holder = null; entry.camera = null; entry.extent = null; entry.points = null; entry.motion = null; entry.ground = null; entry.fit = null; entry.slotCx = null; entry.slotShow = null; entry.slotMoveAt = 0; entry.ready = false;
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
		if (!info || !img.closest || !img.closest('.innerbattle')) {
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

// Arena pictures: the real Pokémon Sword and Shield stadium screenshots
// from vendor/arenas (copied to /native/arenas by scripts/prepare-dist.mjs).
// Each battle picks a stadium that fits its Showdown backdrop group. Nothing
// is drawn in code: the 3D Pokémon stand on the stadium's own pitch.
var ARENA_SETS = {
	snow: ['circhester'],
	desert: ['motostoke'],
	water: ['hulbury'],
	forest: ['turffield'],
	cave: ['hammerlocke'],
	dark: ['ballonlea'],
	city: ['wyndon', 'standard'],
	meadow: ['wyndon', 'turffield', 'motostoke', 'standard'],
};
function arenaCandidates(backdrop) {
	var s = String(backdrop || '').toLowerCase();
	if (/dark/.test(s)) return ARENA_SETS.dark;
	if (/snow|ice|hail|winter/.test(s)) return ARENA_SETS.snow;
	if (/desert|sand|canyon|earth/.test(s)) return ARENA_SETS.desert;
	if (/forest|wood|grove/.test(s)) return ARENA_SETS.forest;
	if (/cave|mine|thunder|power/.test(s)) return ARENA_SETS.cave;
	if (/beach|shore|sea|ocean|water|river|rain|harbor|lake|aqua|wallace/.test(s)) return ARENA_SETS.water;
	if (/city|library|arena|sky|pillar|indoors|stadium|league|drake/.test(s)) return ARENA_SETS.city;
	return ARENA_SETS.meadow;
}
function arenaPick(backdrop, key) {
	var list = arenaCandidates(backdrop);
	return list[hashStr(key) % list.length];
}

function hashStr(s) {
	var h = 2166136261;
	s = String(s || '');
	for (var i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

var arenaImages = {};
function arenaImage(name) {
	var entry = arenaImages[name];
	if (!entry) {
		entry = { img: new Image(), ready: false, failed: false };
		entry.img.onload = function () { entry.ready = true; };
		entry.img.onerror = function () { entry.failed = true; };
		entry.img.src = ARENA_BASE + name + '.jpg';
		arenaImages[name] = entry;
	}
	return entry;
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
	bgStages.set(stage, { canvas: c, ctx: c.getContext('2d'), key: null, name: '', w: 0, h: 0, ready: false, layout: null });
}

function removeBackground(stage, rec) {
	if (rec && rec.canvas && rec.canvas.parentNode) rec.canvas.parentNode.removeChild(rec.canvas);
	if (stage) {
		stage.classList.remove('psn-3d-bg-on');
		// Put the HP bars back where Showdown put them.
		var bars = stage.querySelectorAll('.statbar');
		for (var i = 0; i < bars.length; i++) bars[i].style.transform = '';
	}
}

// Fullscreen battle (2.0.0): the stage of the battle room that is shown on
// screen in the fullscreen battle UI.
function isFullBattle(stage) {
	var room = stage.closest ? stage.closest('.ps-room') : null;
	return !!(room && room.classList.contains('psn-battle-active') && document.body && document.body.classList.contains('psn-battle-full'));
}

// Battlefield viewport of one stage, in the stage's layout pixels. In the
// fullscreen battle it is the whole stage (the side cards are pokéball rows
// and the HP bars are corner plates set by CSS). In the classic layout it is
// the space between the two side cards, below the top edge and above the
// message bar, with the HP bars moved to the top corners. Returns the
// viewport and the size factor for crowded fields (doubles / FFA).
function layoutStage(stage) {
	var W = stage.offsetWidth || 640, H = stage.offsetHeight || 360;
	if (isFullBattle(stage)) {
		var fbars = stage.querySelectorAll('.statbar');
		for (var fb = 0; fb < fbars.length; fb++) {
			if (fbars[fb].style.transform) fbars[fb].style.transform = '';
		}
		// The HP bars are HTML panels here, so doubles and FFA are counted from
		// the Pokémon on the field (the 2D sprites of both sides): more than
		// two Pokémon need more room.
		var fvis = stage.querySelectorAll('img[src*="/sprites/"]').length;
		// The 3D field is the whole stage, so every model shares one camera
		// with its centre on the stage centre.
		return {
			field: { w: W, h: H, left: 0, right: W, top: 0, bottom: H },
			crowd: fvis > 2 ? CROWD_SCALE : 1,
			full: true
		};
	}
	var cardL = CARD_WIDTH, cardR = CARD_WIDTH;
	for (var i = 0; i < stage.children.length; i++) {
		var el = stage.children[i];
		if (!el.classList) continue;
		if (el.classList.contains('leftbar') && el.offsetWidth) cardL = el.offsetWidth;
		else if (el.classList.contains('rightbar') && el.offsetWidth) cardR = el.offsetWidth;
	}
	var field = {
		w: W,
		h: H,
		left: cardL + FIELD_EDGE,
		right: W - cardR - FIELD_EDGE,
		top: FIELD_TOP,
		bottom: H - STAGE_BOTTOM_RESERVE
	};
	var bars = stage.querySelectorAll('.statbar');
	var nearIdx = 0, farIdx = 0, visible = 0;
	for (var b = 0; b < bars.length; b++) {
		var bar = bars[b];
		if (window.getComputedStyle(bar).display === 'none') continue;
		visible++;
		var isNear = bar.classList.contains('rstatbar');
		var idx = isNear ? nearIdx++ : farIdx++;
		var bw = bar.offsetWidth || 162;
		var step = Math.max(bar.offsetHeight || 44, 40) + 4;
		var bx = isNear ? field.left : field.right - bw;
		var by = STATBAR_TOP + idx * step;
		var dx = bx - bar.offsetLeft, dy = by - bar.offsetTop;
		var tf = 'translate(' + Math.round(dx) + 'px,' + Math.round(dy) + 'px)';
		if (bar.style.transform !== tf) bar.style.transform = tf;
	}
	return { field: field, crowd: visible > 2 ? CROWD_SCALE : 1, full: false };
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

// Draw the stadium in code: roof lights, lit stands with a crowd, an LED
// board, and a lined pitch with perspective mowing stripes. The pitch starts
// just above the far feet line, so both models stand on the field.
// Draw the stadium picture so that the picture's near and far feet lines
// (ARENA_NEAR_SRC / ARENA_FAR_SRC) land on the models' foot lines
// (ARENA_NEAR_Y / ARENA_FAR_Y), wide enough to cover the whole stage.
function drawArena(rec, entry) {
	var c = rec.canvas, x = rec.ctx;
	var w = c.width, h = c.height;
	x.clearRect(0, 0, w, h);
	if (!entry || !entry.ready) {
		x.fillStyle = '#0c131c';
		x.fillRect(0, 0, w, h);
		return;
	}
	var img = entry.img;
	var aspect = (img.naturalWidth && img.naturalHeight) ? (img.naturalWidth / img.naturalHeight) : BG_ASPECT;
	var zoom = (ARENA_NEAR_Y - ARENA_FAR_Y) / (ARENA_NEAR_SRC - ARENA_FAR_SRC);
	var dh = zoom * h;
	var dw = dh * aspect;
	if (dw < w) {
		var k = w / dw;
		dw = w;
		dh *= k;
		zoom *= k;
	}
	var dx = (w - dw) / 2;
	var dy = ARENA_NEAR_Y * h - zoom * ARENA_NEAR_SRC * h;
	x.imageSmoothingEnabled = true;
	try { x.imageSmoothingQuality = 'high'; } catch (e) {}
	x.drawImage(img, dx, dy, dw, dh);
}

function renderBackgrounds() {
	if (!bgStages.size) return;
	var dpr = Math.min(window.devicePixelRatio || 1, 2);
	bgStages.forEach(function (rec, stage) {
		rec.layout = layoutStage(stage);
		var bd = backdropEl(stage);
		var key = bd ? ((bd.style.backgroundImage || '') + ' ' + (bd.className || '')) : 'plain';
		var name = arenaPick(key, hashStr(key));
		var rect = stage.getBoundingClientRect();
		var w = Math.round((rect.width || 640) * dpr);
		w = Math.max(BG_MIN_W, Math.min(BG_MAX_W, w));
		var h = Math.round(w / BG_ASPECT);
		if (rec.name === name && rec.w === w && rec.h === h && rec.drawn) return;
		if (rec.canvas.width !== w || rec.canvas.height !== h) {
			rec.canvas.width = w;
			rec.canvas.height = h;
		}
		var entry = arenaImage(name);
		rec.name = name;
		rec.w = w;
		rec.h = h;
		rec.key = key;
		drawArena(rec, entry);
		rec.drawn = entry.ready;
	});
}

// Project a flat list of points (x, y, z) with the camera at
// (ox, D * sinE, D * cosE) pitched down by alpha, into NDC bounds.
function projectBounds(pts, D, alpha, ox, kx, ky, out) {
	var camY = D * SIN_E, camZ = D * COS_E;
	var ca = Math.cos(alpha), sa = Math.sin(alpha);
	var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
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
	out.minX = minX; out.maxX = maxX; out.minY = minY; out.maxY = maxY;
	return out;
}

function fallbackPoints(ext) {
	var hw = (ext && ext.w ? ext.w : 1) / 2, hh = (ext && ext.h ? ext.h : 1) / FIT_PAD;
	return [-hw, 0, 0, hw, 0, 0, -hw, hh, 0, hw, hh, 0, -hw, hh * 0.4, hw * 0.3, hw, hh * 0.4, -hw * 0.3];
}

// Solve the camera for one sprite, in the stage's layout pixels:
//   vw, vh   battlefield viewport size
//   feetRel  y of the sprite's floor line inside the viewport (from its top)
//   slotCx   x of the sprite's slot inside the viewport
//   targetH  wanted outline height of the model
//   targetW  widest outline allowed
// The model is fitted to its idle outline: centred on its slot, lowest point
// on the floor line, as tall as targetH allows. Then the poses of the attack,
// special and hit clips are projected too. If one of them would leave the
// viewport, the model is moved sideways inside the field, or made smaller,
// until every move of the Pokémon stays in view. The camera sits above the
// ground in front of the model (MODEL_ELEVATION) and is aimed down at it;
// distance, pitch and sideways offset are solved in a few fixed-point steps
// because a perspective projection does not scale linearly with distance.
function solveSprite(sp, vw, vh, feetRel, slotCx, targetH, targetW) {
	var key = vw.toFixed(1) + ',' + vh.toFixed(1) + ',' + feetRel.toFixed(1) + ',' + slotCx.toFixed(1) + ',' + targetH.toFixed(1) + ',' + targetW.toFixed(1);
	if (sp.fit && sp.fit.key === key) return sp.fit;
	var aspect = vw / vh;
	var kx = 1 / (TAN_FOV * aspect), ky = 1 / TAN_FOV;
	var bottomNdc = 1 - 2 * feetRel / vh;
	var ext = sp.extent || { w: 1, h: 1 };
	var pts = sp.points && sp.points.length >= 9 ? sp.points : fallbackPoints(ext);
	var motion = sp.motion && sp.motion.length >= 9 ? sp.motion : pts;
	var pad = VIEW_PAD;
	var fitH = Math.max(targetH, 8) / vh;
	var initH = fitH;
	var fitW = Math.max(targetW, 8) / vw;
	var centerPx = Math.max(8, Math.min(vw - 8, slotCx));
	var ib = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
	var mb = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
	var D = 10, alpha = 0, ox = 0;
	for (var round = 0; round < 12; round++) {
		// 1) Fit the idle outline at the wanted size, centred on centerPx.
		var targetX = (centerPx - vw / 2) / (vw / 2);
		D = (ext.h * COS_E / (2 * fitH * TAN_FOV) + ext.w / (2 * fitW * TAN_FOV * aspect)) * 0.65;
		if (!(D > 0.1) || !isFinite(D)) D = 5;
		alpha = MODEL_ELEVATION - Math.atan(-bottomNdc * TAN_FOV);
		ox = 0;
		for (var it = 0; it < 14; it++) {
			projectBounds(pts, D, alpha, ox, kx, ky, ib);
			var curW = Math.max(ib.maxX - ib.minX, 1e-4), curH = Math.max(ib.maxY - ib.minY, 1e-4);
			var sc = Math.max(curW / (2 * fitW), curH / (2 * fitH));
			if (sc < 0.5) sc = 0.5;
			if (sc > 2) sc = 2;
			D = Math.min(D * sc, 900);
			var da = (bottomNdc - ib.minY) * TAN_FOV;
			if (da < -0.1) da = -0.1;
			if (da > 0.1) da = 0.1;
			alpha += da;
			ox += ((ib.minX + ib.maxX) / 2 - targetX) * D * TAN_FOV * aspect;
		}
		projectBounds(pts, D, alpha, ox, kx, ky, ib);
		projectBounds(motion, D, alpha, ox, kx, ky, mb);
		var ix0 = (ib.minX * 0.5 + 0.5) * vw, ix1 = (ib.maxX * 0.5 + 0.5) * vw;
		var mx0 = (mb.minX * 0.5 + 0.5) * vw, mx1 = (mb.maxX * 0.5 + 0.5) * vw;
		var my0 = (0.5 - mb.maxY * 0.5) * vh;
		// 2) Sideways: the centre can be anywhere in a range. Its lower and
		//    upper limit keep the idle outline inside the view pad and keep
		//    every sampled move inside the view too.
		var ihalf = Math.max(4, (ix1 - ix0) / 2);
		var cLo = Math.max(pad + ihalf, centerPx + (pad - mx0));
		var cHi = Math.min(vw - pad - ihalf, centerPx + ((vw - pad) - mx1));
		if (cLo > cHi) {
			// No centre fits: the idle outline or a move is wider than the
			// view. Shrink by the ratio that makes it fit, with a little slack
			// so the next round finds a valid centre, and put the widest
			// outline (idle or motion) in the middle of the view.
			var wide = Math.max(ix1 - ix0, mx1 - mx0);
			var sSide = (vw - 2 * pad - 2) / Math.max(wide, 1e-4);
			var nh = Math.max(fitH * Math.max(sSide, 0.35), initH * 0.4);
			if (nh >= fitH - 1e-6) break;
			fitW *= nh / fitH;
			fitH = nh;
			centerPx = Math.max(8, Math.min(vw - 8, centerPx + (vw - wide) / 2));
			continue;
		}
		// Closest valid centre to the sprite's slot.
		var want = Math.max(cLo, Math.min(cHi, slotCx));
		if (Math.abs(want - centerPx) > 0.5) {
			centerPx = want;
			continue;
		}
		// 3) Vertical: the highest move must stay below the top edge. Put the
		//    highest point on the pad line by shrinking around the floor line.
		var shrink = 1;
		if (my0 < pad && feetRel - my0 > 1) {
			var sUp = (feetRel - pad) / (feetRel - my0);
			if (sUp < shrink) shrink = sUp;
		}
		if (shrink < 0.985) {
			var nh2 = Math.max(fitH * Math.max(shrink, 0.35), initH * 0.4);
			if (nh2 < fitH - 1e-6) {
				fitW *= nh2 / fitH;
				fitH = nh2;
				continue;
			}
		}
		break;
	}
	// Shadow under the points that touch the ground.
	var gx = (ib.minX + ib.maxX) / 2, gy = bottomNdc, gw = (ib.maxX - ib.minX) * 0.25;
	var gp = sp.ground;
	if (gp && gp.length >= 3) {
		var camY = D * SIN_E, camZ = D * COS_E;
		var ca = Math.cos(alpha), sa = Math.sin(alpha);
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
			gw = Math.max((gmaxX - gminX) * 0.5, (ib.maxX - ib.minX) * 0.16);
		}
	}
	sp.fit = {
		key: key,
		D: D,
		ox: ox,
		alpha: alpha,
		yLook: D * SIN_E - D * COS_E * Math.tan(alpha),
		minX: ib.minX,
		maxX: ib.maxX,
		gx: gx,
		gy: gy,
		gw: gw
	};
	return sp.fit;
}

// Shadow of one model on the pitch plane, computed from its own ground
// points (feet, paws, tail) with the shared fullscreen camera. Returns the
// screen position of the shadow centre and its half width, in layout px of
// the field (x from its left, y from its top).
function fullShadow(sp, ox, mScale, slotRel, feetRel, vwL, vhL) {
	var cx = vwL / 2, cy = vhL / 2;
	var side = sp.back ? FULL_SIDE.near : FULL_SIDE.far;
	var gp = sp.ground;
	var minX = Infinity, maxX = -Infinity, sumY = 0, n = 0;
	if (gp && gp.length >= 3) {
		for (var i = 0; i < gp.length; i += 3) {
			// Camera sits at (-ox, FULL_CAM_H, side.Z) in the model's frame and
			// looks down the pitch (-Z) by FULL_ELEV degrees.
			var vx = gp[i] * mScale + ox;
			var vy = gp[i + 1] * mScale - FULL_CAM_H;
			var vz = gp[i + 2] * mScale - side.Z;
			var depth = -vy * FULL_SIN - vz * FULL_COS;
			if (depth < 0.05) continue;
			var px = cx + FULL_F * vx / depth;
			var py = cy - FULL_F * (vy * FULL_COS - vz * FULL_SIN) / depth;
			if (px < minX) minX = px;
			if (px > maxX) maxX = px;
			sumY += py;
			n++;
		}
	}
	var hw = (sp.extent ? sp.extent.w / FIT_PAD : 1.2) * mScale * side.ppm * 0.5;
	if (!n || !isFinite(minX)) return { x: slotRel, y: feetRel, rx: Math.max(hw * 0.62, 8) };
	var span = Math.max(maxX - minX, 1);
	return {
		x: (minX + maxX) / 2,
		y: sumY / n,
		rx: Math.max(span * 0.55, hw * 0.62, 8)
	};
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
		var stage = img.closest ? img.closest('.innerbattle') : null;
		if (!stage || !stage.offsetWidth || !stage.offsetHeight) {
			if (sp.canvas.style.display !== 'none') sp.canvas.style.display = 'none';
			return;
		}
		var srec = bgStages.get(stage);
		if (!srec || !srec.layout) {
			if (sp.canvas.style.display !== 'none') sp.canvas.style.display = 'none';
			return;
		}
		var field = srec.layout.field;
		var sr = stage.getBoundingClientRect();
		var scl = sr.width / stage.offsetWidth;
		var scly = sr.height / stage.offsetHeight;
		if (!scl || !isFinite(scl)) scl = 1;
		if (!scly || !isFinite(scly)) scly = 1;
		// Viewport: the battlefield between the side cards, above the message
		// bar. Both sprites of a stage draw on the same viewport, so a moving
		// model is never cut by its own canvas.
		var view = {
			left: sr.left + field.left * scl,
			top: sr.top + field.top * scly,
			right: sr.left + field.right * scl,
			bottom: sr.top + field.bottom * scly
		};
		var vw = view.right - view.left, vh = view.bottom - view.top;
		if (vw < 6 || vh < 6) {
			if (sp.canvas.style.display !== 'none') sp.canvas.style.display = 'none';
			return;
		}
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
		// Horizontal slot of the sprite (stage layout px). It is latched so the
		// model stays on its spot while the 2D sprite plays a move animation;
		// a lasting move (doubles slot change) is followed after two seconds.
		// (Layout px, no transforms: CSS shifts of 2D sprites must not move the
		// 3D slot.)
		var rawCx = img.offsetLeft + img.offsetWidth / 2;
		if (sp.slotCx === null || sp.slotCx === undefined) sp.slotCx = rawCx;
		if (Math.abs(rawCx - sp.slotCx) > 45) {
			if (!sp.slotMoveAt) sp.slotMoveAt = now;
			else if (now - sp.slotMoveAt > 2000) { sp.slotCx = rawCx; sp.slotMoveAt = 0; sp.fit = null; }
		} else if (sp.slotMoveAt) sp.slotMoveAt = 0;
		// Fullscreen battle: the near Pokémon stands on the near side of the
		// pitch and the far one on the far side, both further apart than
		// Showdown's 2D slots. Doubles and FFA slots spread out from there.
		var slotX = sp.slotCx;
		if (srec.layout.full) {
			// Doubles / FFA: Showdown stacks the 2D sprites of one side on the
			// same spot, so the slot comes from the order of the side's sprites
			// in the stage (a, b, ...): partners sit side by side around the
			// near / far base slot.
			var simgs = stage.querySelectorAll('img[src*="/sprites/"]');
			var nNear = 0, nFar = 0, kNear = 0, kFar = 0, mi = 0, mf = 0;
			for (var si = 0; si < simgs.length; si++) {
				var sim = simgs[si];
				var ssrc = sim.getAttribute('src') || '';
				if (/(ani-back|gen5-back|back-shiny|trainers-back)/i.test(ssrc)) {
					if (sim === sp.img) kNear = mi;
					mi++; nNear++;
				} else {
					if (sim === sp.img) kFar = mf;
					mf++; nFar++;
				}
			}
			if (sp.back) slotX = FULL_NEAR_X + (kNear - (nNear - 1) / 2) * FULL_SLOT_STEP;
			else slotX = FULL_FAR_X + (kFar - (nFar - 1) / 2) * FULL_SLOT_STEP;
		}
		if (sp.mixer) sp.mixer.update(dt);
		// Size the model from its real height in metres (the pack is in
		// metres): small Pokémon are lifted to the minimum, very big ones are
		// held at the top of the slot.
		var rawH = sp.extent ? sp.extent.h / FIT_PAD : 1.5;
		var crowd = srec.layout.crowd || 1;
		var full = !!srec.layout.full;
		var fSide = full ? (sp.back ? FULL_SIDE.near : FULL_SIDE.far) : null;
		var sizeFrac;
		if (sp.back) sizeFrac = Math.max(SIZE_NEAR_MIN, Math.min(SIZE_NEAR_MAX, rawH * SIZE_NEAR_PER_M));
		else sizeFrac = Math.max(SIZE_FAR_MIN, Math.min(SIZE_FAR_MAX, rawH * (full ? fSide.ppm / 360 : SIZE_FAR_PER_M)));
		var targetH = sizeFrac * field.h * crowd * SIZE_PAD;
		var targetW = SIZE_MAX_W * field.h * crowd * SIZE_PAD;
		var vwL = field.right - field.left, vhL = field.bottom - field.top;
		var feetRel = (sp.back ? ARENA_NEAR_Y : ARENA_FAR_Y) * field.h - field.top;
		var solve = null;
		var fShadow = null;
		if (full) {
			// Fullscreen battle: one shared camera for the whole field. The
			// model is placed on the pitch at the depth of its side and at the
			// sideway position of its slot, and drawn with that camera from the
			// camera's place in the world, so near and far Pokémon, their
			// shadows and the stadium behind them agree in perspective.
			var natural = rawH * fSide.ppm; // height at scale 1, layout px
			var mScale = targetH / natural;
			// Wide Pokémon (wings, long bodies) are scaled down so they stay
			// inside their own half of the field.
			var natW = (sp.extent ? sp.extent.w / FIT_PAD : rawH) * fSide.ppm * mScale;
			if (natW > targetW) mScale *= targetW / natW;
			if (sp.holder) sp.holder.scale.setScalar(mScale);
			var slotRel = slotX - field.left;
			var ox = (slotRel - vwL / 2) * fSide.D / FULL_F; // world X of the anchor (camera at X = 0)
			sp.camera.fov = 2 * Math.atan((vhL / 2) / FULL_F) * 180 / Math.PI;
			sp.camera.aspect = pw / ph;
			sp.camera.position.set(-ox, FULL_CAM_H, fSide.Z);
			sp.camera.lookAt(-ox, FULL_CAM_H - 10 * FULL_SIN, fSide.Z - 10 * FULL_COS);
			sp.camera.updateProjectionMatrix();
			fShadow = fullShadow(sp, ox, mScale, slotRel, feetRel, vwL, vhL);
		} else {
			solve = solveSprite(sp, vwL, vhL, feetRel, slotX - field.left, targetH, targetW);
			sp.camera.aspect = pw / ph;
			sp.camera.position.set(solve.ox, solve.D * SIN_E, solve.D * COS_E);
			sp.camera.lookAt(solve.ox, solve.yLook, 0);
			sp.camera.updateProjectionMatrix();
		}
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
		if (full) {
			// Shadow lies on the pitch plane (flatter the lower the camera),
			// with a darker spot right under the feet.
			var fpx = pw / vwL;
			var frx = Math.max(fShadow.rx * fpx, 2.5);
			var fry = Math.max(frx * FULL_SIN * 1.15, 2);
			var fshX = fShadow.x * fpx;
			var fshY = fShadow.y * fpx;
			var fbelow = Math.max(ph - fshY, 3);
			if (fry > fbelow) fry = fbelow;
			var passes = [[1, 1, 0.55, 0.3], [0.62, 0.72, 0.5, 0.22]];
			for (var pi = 0; pi < passes.length; pi++) {
				sh.save();
				sh.translate(fshX, fshY);
				sh.scale(frx * passes[pi][0], Math.max(fry * passes[pi][1], 1.5));
				var sg = sh.createRadialGradient(0, 0, 0.1, 0, 0, 1);
				sg.addColorStop(0, 'rgba(0,0,0,' + passes[pi][2] + ')');
				sg.addColorStop(0.55, 'rgba(0,0,0,' + passes[pi][3] + ')');
				sg.addColorStop(1, 'rgba(0,0,0,0)');
				sh.fillStyle = sg;
				sh.beginPath();
				sh.arc(0, 0, 1, 0, Math.PI * 2);
				sh.fill();
				sh.restore();
			}
		} else {
			var rx = Math.max((solve.maxX - solve.minX) * pw * 0.2125, solve.gw * pw * 0.45, 2.5);
			var ry = Math.max(rx * 0.26, 2);
			var shX = (1 + solve.gx) / 2 * pw;
			var shY = (1 - solve.gy) / 2 * ph;
			var below = Math.max(ph - shY, 3);
			if (ry > below) ry = below;
			sh.save();
			sh.translate(shX, shY);
			sh.scale(rx, ry);
			var sg2 = sh.createRadialGradient(0, 0, 0.1, 0, 0, 1);
			sg2.addColorStop(0, 'rgba(0,0,0,0.55)');
			sg2.addColorStop(0.55, 'rgba(0,0,0,0.3)');
			sg2.addColorStop(1, 'rgba(0,0,0,0)');
			sh.fillStyle = sg2;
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
