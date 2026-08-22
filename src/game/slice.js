/**
 * The playable slice — light three ice caches before the cold closes.
 *
 * Everything you see is already in the demo: the Crystallise prisms, the ice
 * channel of the deformation buffer, the spell-light pool, the spray field.
 * This file only decides *where* they stand and *why*. No meshes, no textures,
 * no second material.
 *
 * The HUD is the one new surface. It is type, not chrome — the same frost
 * palette as the boot screen — because a panel over this frame would be the
 * first thing a critic called a wreck.
 */

import { SliceState, CACHE_DISTANCES } from "./logic.js";
import { input } from "../core/input.js";
import { angleDelta } from "../character/controller.js";

const CAIRN_LIFE = 900;
const HUD_CSS = `
#slice {
  position: fixed; inset: 0; z-index: 45;
  pointer-events: none;
  font-family: ui-sans-serif, "Inter", "Segoe UI", system-ui, sans-serif;
  color: #dbe6f2;
  opacity: 0;
  transition: opacity 700ms ease;
}
#slice.show { opacity: 1; }

#slice .mast {
  position: absolute; top: 28px; left: 50%;
  transform: translateX(-50%);
  text-align: center;
  text-shadow: 0 1px 16px rgba(0, 0, 0, 0.75);
}
#slice .kicker {
  font-size: 10px; font-weight: 400;
  letter-spacing: 0.34em; text-indent: 0.34em;
  text-transform: uppercase; color: rgba(219, 230, 242, 0.52);
}
#slice .title {
  margin-top: 0.55em;
  font-size: clamp(15px, 1.7vw, 20px); font-weight: 300;
  letter-spacing: 0.28em; text-indent: 0.28em;
  text-transform: uppercase; color: #e6eff8;
}
#slice .count {
  margin-top: 0.7em;
  font-size: 13px; font-weight: 400;
  letter-spacing: 0.18em;
  font-variant-numeric: tabular-nums;
  color: #8fc4e8;
}
#slice .clock {
  margin-top: 0.25em;
  font-size: 12px; letter-spacing: 0.16em;
  font-variant-numeric: tabular-nums;
  color: rgba(219, 230, 242, 0.72);
}
#slice .clock.late { color: #e8b04f; }
#slice .clock.out { color: #e8734f; }

#slice .end {
  position: absolute; top: 42%; left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  text-shadow: 0 2px 28px rgba(0, 0, 0, 0.85);
  display: none;
}
#slice.over .end { display: block; }
#slice.over .mast { opacity: 0.35; }
#slice .end b {
  display: block;
  font-size: clamp(22px, 3.2vw, 36px); font-weight: 200;
  letter-spacing: 0.42em; text-indent: 0.42em;
  text-transform: uppercase;
}
#slice .end i {
  display: block; margin-top: 1.1em;
  font-style: normal; font-size: 10px;
  letter-spacing: 0.28em; text-transform: uppercase;
  color: rgba(219, 230, 242, 0.5);
}

#slice .way {
  position: absolute; left: 50%; bottom: 72px;
  transform: translateX(-50%);
  display: flex; flex-direction: column; align-items: center; gap: 8px;
}
#slice.over .way { display: none; }
#slice .ring {
  width: 56px; height: 56px; border-radius: 50%;
  border: 1px solid rgba(143, 196, 232, 0.22);
  background: rgba(7, 11, 18, 0.18);
  position: relative;
}
#slice .pip {
  position: absolute; left: 50%; top: 5px;
  width: 5px; height: 5px; margin-left: -2.5px;
  border-radius: 50%;
  background: #8fc4e8;
  box-shadow: 0 0 10px rgba(143, 196, 232, 0.85);
  transform-origin: 50% 23px;
}
#slice .range {
  font-size: 10px; letter-spacing: 0.2em; text-transform: uppercase;
  font-variant-numeric: tabular-nums;
  color: rgba(219, 230, 242, 0.48);
  text-shadow: 0 1px 12px rgba(0, 0, 0, 0.8);
}

#slice .flash { animation: sliceFlash 520ms ease; }
@keyframes sliceFlash {
  from { color: #eaf4ff; text-shadow: 0 0 18px rgba(143, 196, 232, 0.8); }
  to   { color: #8fc4e8; text-shadow: 0 1px 16px rgba(0, 0, 0, 0.75); }
}
`;

export class GameSlice {
    /**
     * @param {{
     *   terrain: import("../terrain/terrain.js").Terrain,
     *   character: import("../character/controller.js").CharacterController,
     *   spells: import("../spells/spellSystem.js").SpellSystem,
     *   spray: import("../vfx/particles.js").SprayField,
     *   rig: import("../core/camera.js").CameraRig,
     * }} ctx
     */
    constructor(ctx) {
        this.terrain = ctx.terrain;
        this.character = ctx.character;
        this.spells = ctx.spells;
        this.spray = ctx.spray;
        this.rig = ctx.rig;

        this.logic = new SliceState({
            originX: 0,
            originZ: 0,
            yaw: this.rig.yaw,
            distances: CACHE_DISTANCES,
        });

        this._live = false;
        /** Clock is frozen until the player clicks or takes a step. */
        this._armed = false;
        this._time = 0;
        this._burstT = 0;
        this._burstX = 0;
        this._burstY = 0;
        this._burstZ = 0;

        this.spells.extraLights = (lights) => this._lights(lights);
        this._buildHud();
    }

    /** Plant the cairns after warm-up has cleared the crystal pool. */
    begin() {
        this._live = true;
        this.logic.reset({
            originX: this.character.position.x,
            originZ: this.character.position.z,
            yaw: this.rig.yaw,
            distances: CACHE_DISTANCES,
        });
        this._plantAll();
        this._armed = false;
        this.el.classList.add("show");
        this._paint(true);
    }

    /**
     * @param {number} dt
     */
    update(dt) {
        if (!this._live) return;
        this._time += dt;
        if (this._burstT > 0) this._burstT = Math.max(0, this._burstT - dt);

        if (input.restartPressed) {
            this._restart();
            return;
        }

        if (!this._armed) {
            if (input.locked || input.moving) this._armed = true;
            else {
                this._paint(false);
                return;
            }
        }

        const p = this.character.position;
        const ev = this.logic.update(dt, p.x, p.z);
        if (ev.claimed >= 0) this._onClaim(ev.claimed);
        this._paint(false);
    }

    _restart() {
        const ch = this.character;
        ch.position.set(0, 0, 0);
        ch.velocity.set(0, 0, 0);
        ch.position.y = this.terrain.heightAt(0, 0);
        this.logic.reset({
            originX: 0,
            originZ: 0,
            yaw: this.rig.yaw,
            distances: CACHE_DISTANCES,
        });
        this._burstT = 0;
        this.spells.crystals.clear();
        this._plantAll();
        // Still locked after R: the clock starts. Unlocked: wait for a click.
        this._armed = !!input.locked;
        this.el.classList.remove("over");
        this._endTitle.textContent = "";
        this._paint(true);
    }

    _onClaim(index) {
        const c = this.logic.caches[index];
        const y = this.terrain.heightAt(c.x, c.z);
        this._burstT = 0.85;
        this._burstX = c.x;
        this._burstY = y;
        this._burstZ = c.z;
        this.rig.addTrauma(0.09);
        this._claimMark(c.x, y, c.z);
        this._flash();
    }

    _plantAll() {
        const caches = this.logic.caches;
        for (let i = 0; i < caches.length; i++) {
            const c = caches[i];
            this._plantCairn(c.x, c.z, i);
        }
    }

    /**
     * A compact landmark: one chest-and-a-half spike, a mid ring, a low
     * outer ring. Small enough that three of them plus a player Crystallise
     * still fit in the 96-prism pool.
     */
    _plantCairn(x, z, seed) {
        const terrain = this.terrain;
        const crystals = this.spells.crystals;
        const deform = terrain.deform;
        const y = terrain.heightAt(x, z);

        deform.brush(x, z, 1.85, 0.11, 0.20, 0.82, 1.0, seed * 1.7, 1.15, 0.8);
        for (let k = 0; k < 3; k++) {
            const a = seed * 2.1 + k * 2.094;
            const d = 1.15 + (k % 2) * 0.35;
            deform.brush(
                x + Math.cos(a) * d, z + Math.sin(a) * d,
                0.5, 0.04, 0.09, 0.45, 0.7, a, 1.4, 0.9
            );
        }

        crystals.plant(x, y - 0.08, z, 0.04, 1, -0.03, 2.55, 0.22, 0.7, CAIRN_LIFE);

        for (let i = 0; i < 6; i++) {
            const a = seed * 0.7 + i * (Math.PI / 3);
            const r = 0.58;
            const cx = x + Math.cos(a) * r;
            const cz = z + Math.sin(a) * r;
            const cy = terrain.heightAt(cx, cz) - 0.05;
            const h = 1.15 + ((i + seed) % 3) * 0.14;
            crystals.plant(
                cx, cy, cz,
                Math.cos(a) * 0.18, 1, Math.sin(a) * 0.18,
                h, 0.13, 0.55 + i * 0.04, CAIRN_LIFE
            );
        }

        for (let i = 0; i < 6; i++) {
            const a = seed * 0.7 + i * (Math.PI / 3) + 0.26;
            const r = 1.18;
            const cx = x + Math.cos(a) * r;
            const cz = z + Math.sin(a) * r;
            const cy = terrain.heightAt(cx, cz) - 0.04;
            crystals.plant(
                cx, cy, cz,
                Math.cos(a) * 0.32, 1, Math.sin(a) * 0.32,
                0.48 + (i % 2) * 0.16, 0.10, 0.65, CAIRN_LIFE
            );
        }
    }

    _claimMark(x, y, z) {
        const terrain = this.terrain;
        const crystals = this.spells.crystals;
        const deform = terrain.deform;
        const spray = this.spray;

        deform.brush(x, z, 2.1, 0.16, 0.28, 0.9, 1.0, this._time, 1.1, 0.7);

        for (let i = 0; i < 5; i++) {
            const a = this._time + i * 1.256;
            const r = 0.85 + i * 0.12;
            const cx = x + Math.cos(a) * r;
            const cz = z + Math.sin(a) * r;
            crystals.plant(
                cx, terrain.heightAt(cx, cz) - 0.04, cz,
                Math.cos(a) * 0.22, 1, Math.sin(a) * 0.22,
                1.35, 0.11, 0.28, 48
            );
        }

        if (spray) {
            for (let i = 0; i < 36; i++) {
                const a = (i / 36) * Math.PI * 2 + this._time;
                const s = 1.1 + (i % 5) * 0.45;
                spray.emit(
                    x, y + 0.18, z,
                    Math.cos(a) * s, 1.4 + (i % 4) * 0.7, Math.sin(a) * s,
                    0.035 + (i % 3) * 0.012, 1.15, 0.25, 1.35
                );
            }
        }
    }

    /**
     * One reserved glow on the nearest live cache, plus a short claim pulse.
     * Declared after the spells so a cast still looks like a cast; if the
     * four-slot pool is full the ice geometry is the marker.
     * @param {import("../spells/spellLights.js").SpellLights} lights
     */
    _lights(lights) {
        if (!this._live) return;
        const p = this.character.position;

        if (this._burstT > 0) {
            const k = this._burstT / 0.85;
            lights.add(
                this._burstX, this._burstY + 0.7, this._burstZ,
                11, 0.58, 0.84, 1.0, 9.5 * k
            );
        }

        if (this.logic.state !== "play") return;
        const n = this.logic.nearestUnclaimed(p.x, p.z);
        if (!n) return;
        const y = this.terrain.heightAt(n.x, n.z);
        const pulse = 0.72 + 0.28 * Math.sin(this._time * 2.15);
        lights.add(n.x, y + 0.85, n.z, 8.8, 0.52, 0.80, 1.0, 2.6 * pulse);
    }

    _buildHud() {
        const style = document.createElement("style");
        style.textContent = HUD_CSS;
        document.head.appendChild(style);

        const el = document.createElement("div");
        el.id = "slice";
        el.innerHTML =
            "<div class=\"mast\">" +
                "<div class=\"kicker\">a walk on the field</div>" +
                "<div class=\"title\">light the caches</div>" +
                "<div class=\"count\"></div>" +
                "<div class=\"clock\"></div>" +
            "</div>" +
            "<div class=\"end\"><b></b><i>R to walk it again</i></div>" +
            "<div class=\"way\">" +
                "<div class=\"ring\"><div class=\"pip\"></div></div>" +
                "<div class=\"range\"></div>" +
            "</div>";
        document.body.appendChild(el);

        this.el = el;
        this._count = el.querySelector(".count");
        this._clock = el.querySelector(".clock");
        this._endTitle = el.querySelector(".end b");
        this._pip = el.querySelector(".pip");
        this._range = el.querySelector(".range");
        this._countText = "";
        this._clockText = "";
        this._rangeText = "";
    }

    _flash() {
        this._count.classList.remove("flash");
        void this._count.offsetWidth;
        this._count.classList.add("flash");
    }

    /** @param {boolean} force */
    _paint(force) {
        const logic = this.logic;
        const count = logic.claimedCount + " / " + logic.total;
        if (force || count !== this._countText) {
            this._countText = count;
            this._count.textContent = count;
        }

        const t = logic.timeLeft;
        const clock = !this._armed && logic.state === "play"
            ? "click to begin"
            : formatClock(t);
        if (force || clock !== this._clockText) {
            this._clockText = clock;
            this._clock.textContent = clock;
        }
        this._clock.classList.toggle("late", this._armed && logic.state === "play" && t <= 20 && t > 8);
        this._clock.classList.toggle("out", logic.state !== "play" || (this._armed && t <= 8));

        if (logic.state === "won") {
            this.el.classList.add("over");
            this._endTitle.textContent = "the field is marked";
            return;
        }
        if (logic.state === "lost") {
            this.el.classList.add("over");
            this._endTitle.textContent = "the drift closed";
            return;
        }

        this.el.classList.remove("over");
        const p = this.character.position;
        const n = logic.nearestUnclaimed(p.x, p.z);
        if (!n) return;

        const bearing = Math.atan2(n.x - p.x, n.z - p.z);
        const rel = angleDelta(this.rig.yaw, bearing);
        this._pip.style.transform = "rotate(" + (rel * 180 / Math.PI) + "deg)";

        const range = Math.round(n.dist) + " m";
        if (force || range !== this._rangeText) {
            this._rangeText = range;
            this._range.textContent = range;
        }
    }
}

function formatClock(t) {
    const s = Math.max(0, Math.ceil(t));
    const m = (s / 60) | 0;
    const r = s % 60;
    return m + ":" + (r < 10 ? "0" : "") + r;
}
