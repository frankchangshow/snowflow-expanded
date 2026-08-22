/**
 * Playable-slice rules. No renderer, no DOM.
 *
 * The demo already walks, looks, plants feet and casts. What it did not have
 * was a reason to do any of that — no goal, no fail, no win. This file is
 * only that: three caches, a timer, a claim radius, a restart.
 *
 * Kept pure so the win/fail path can be judged without a GPU, and so the
 * frame loop never has to allocate to ask "did we just claim one".
 */

export const CACHE_COUNT = 3;
export const CLAIM_RADIUS = 2.55;
export const ROUND_SECONDS = 75;
/** Metres from the player at round start, one per cache. */
export const CACHE_DISTANCES = [20, 24, 28];

/**
 * Place caches on a ring around the origin, the first one along `yaw` so the
 * opening camera already faces a goal.
 *
 * @param {number} originX
 * @param {number} originZ
 * @param {number} yaw radians, same convention as the camera
 * @param {number[]} [distances]
 */
export function placeCaches(originX, originZ, yaw, distances) {
    const d = distances || CACHE_DISTANCES;
    const n = d.length;
    const caches = new Array(n);
    const step = (Math.PI * 2) / n;
    for (let i = 0; i < n; i++) {
        const a = yaw + step * i;
        caches[i] = {
            x: originX + Math.sin(a) * d[i],
            z: originZ + Math.cos(a) * d[i],
            claimed: false,
        };
    }
    return caches;
}

/**
 * Distance from point (ax, az) to the segment (px,pz) → (qx,qz).
 * Surfing at 19 m/s can skip over a disc between frames; the segment is
 * what the player actually travelled.
 */
export function distToSegment(px, pz, qx, qz, ax, az) {
    const abx = qx - px;
    const abz = qz - pz;
    const apx = ax - px;
    const apz = az - pz;
    const ab2 = abx * abx + abz * abz;
    let t = 0;
    if (ab2 > 1e-8) t = (apx * abx + apz * abz) / ab2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const dx = px + abx * t - ax;
    const dz = pz + abz * t - az;
    return Math.hypot(dx, dz);
}

export class SliceState {
    /**
     * @param {{
     *   originX?: number,
     *   originZ?: number,
     *   yaw?: number,
     *   distances?: number[],
     *   roundSeconds?: number,
     *   claimRadius?: number,
     * }} [opts]
     */
    constructor(opts) {
        this.roundSeconds = opts && opts.roundSeconds != null ? opts.roundSeconds : ROUND_SECONDS;
        this.claimRadius = opts && opts.claimRadius != null ? opts.claimRadius : CLAIM_RADIUS;
        /** @type {"play"|"won"|"lost"} */
        this.state = "play";
        this.timeLeft = this.roundSeconds;
        /** @type {{x:number,z:number,claimed:boolean}[]} */
        this.caches = [];
        this._originX = 0;
        this._originZ = 0;
        this._yaw = 0;
        this._distances = CACHE_DISTANCES;
        this._px = 0;
        this._pz = 0;
        this._hasPrev = false;
        this.reset(opts);
    }

    /**
     * @param {{
     *   originX?: number,
     *   originZ?: number,
     *   yaw?: number,
     *   distances?: number[],
     * }} [opts]
     */
    reset(opts) {
        const o = opts || {};
        this._originX = o.originX != null ? o.originX : 0;
        this._originZ = o.originZ != null ? o.originZ : 0;
        this._yaw = o.yaw != null ? o.yaw : 2.4;
        this._distances = o.distances || CACHE_DISTANCES;
        this.state = "play";
        this.timeLeft = this.roundSeconds;
        this.caches = placeCaches(this._originX, this._originZ, this._yaw, this._distances);
        this._hasPrev = false;
        this._px = this._originX;
        this._pz = this._originZ;
    }

    get claimedCount() {
        let n = 0;
        for (let i = 0; i < this.caches.length; i++) {
            if (this.caches[i].claimed) n++;
        }
        return n;
    }

    get total() {
        return this.caches.length;
    }

    /**
     * @param {number} px
     * @param {number} pz
     * @returns {{index:number, dist:number, x:number, z:number}|null}
     */
    nearestUnclaimed(px, pz) {
        let best = -1;
        let bestD = Infinity;
        for (let i = 0; i < this.caches.length; i++) {
            const c = this.caches[i];
            if (c.claimed) continue;
            const d = Math.hypot(c.x - px, c.z - pz);
            if (d < bestD) {
                bestD = d;
                best = i;
            }
        }
        if (best < 0) return null;
        const c = this.caches[best];
        return { index: best, dist: bestD, x: c.x, z: c.z };
    }

    /**
     * @param {number} dt seconds
     * @param {number} px player x
     * @param {number} pz player z
     * @returns {{claimed:number, won:boolean, lost:boolean}}
     */
    update(dt, px, pz) {
        const events = { claimed: -1, won: false, lost: false };
        if (this.state !== "play") {
            this._px = px;
            this._pz = pz;
            return events;
        }

        this.timeLeft -= dt;
        if (this.timeLeft < 0) this.timeLeft = 0;

        const prevX = this._hasPrev ? this._px : px;
        const prevZ = this._hasPrev ? this._pz : pz;
        this._px = px;
        this._pz = pz;
        this._hasPrev = true;

        const r = this.claimRadius;
        for (let i = 0; i < this.caches.length; i++) {
            const c = this.caches[i];
            if (c.claimed) continue;
            const d = distToSegment(prevX, prevZ, px, pz, c.x, c.z);
            if (d <= r) {
                c.claimed = true;
                events.claimed = i;
                break;
            }
        }

        if (this.claimedCount >= this.caches.length) {
            this.state = "won";
            events.won = true;
        } else if (this.timeLeft <= 0) {
            this.state = "lost";
            events.lost = true;
        }

        return events;
    }
}
