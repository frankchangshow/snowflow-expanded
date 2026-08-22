import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    CACHE_COUNT,
    CLAIM_RADIUS,
    placeCaches,
    distToSegment,
    SliceState,
} from "./logic.js";

describe("placeCaches", () => {
    it("puts the first cache along the opening yaw", () => {
        const yaw = 2.4;
        const d0 = 20;
        const caches = placeCaches(0, 0, yaw, [d0, 24, 28]);
        assert.equal(caches.length, CACHE_COUNT);
        assert.ok(Math.abs(caches[0].x - Math.sin(yaw) * d0) < 1e-9);
        assert.ok(Math.abs(caches[0].z - Math.cos(yaw) * d0) < 1e-9);
        assert.equal(caches[0].claimed, false);
    });

    it("keeps the three caches apart", () => {
        const caches = placeCaches(0, 0, 0, [20, 24, 28]);
        const d01 = Math.hypot(caches[0].x - caches[1].x, caches[0].z - caches[1].z);
        const d12 = Math.hypot(caches[1].x - caches[2].x, caches[1].z - caches[2].z);
        const d20 = Math.hypot(caches[2].x - caches[0].x, caches[2].z - caches[0].z);
        assert.ok(d01 > 30);
        assert.ok(d12 > 30);
        assert.ok(d20 > 30);
    });
});

describe("distToSegment", () => {
    it("is zero at an endpoint and at the midpoint", () => {
        assert.equal(distToSegment(0, 0, 4, 0, 0, 0), 0);
        assert.equal(distToSegment(0, 0, 4, 0, 4, 0), 0);
        assert.equal(distToSegment(0, 0, 4, 0, 2, 0), 0);
    });

    it("measures a perpendicular graze", () => {
        assert.ok(Math.abs(distToSegment(0, 0, 4, 0, 2, 1.5) - 1.5) < 1e-9);
    });
});

describe("SliceState", () => {
    it("claims on a walk-in and does not double-claim", () => {
        const s = new SliceState({ yaw: 0, distances: [10, 10, 10] });
        const c0 = s.caches[0];
        const ev = s.update(0.016, c0.x, c0.z);
        assert.equal(ev.claimed, 0);
        assert.equal(s.claimedCount, 1);
        const ev2 = s.update(0.016, c0.x, c0.z);
        assert.equal(ev2.claimed, -1);
        assert.equal(s.claimedCount, 1);
        assert.equal(s.state, "play");
    });

    it("claims a surf that skips over the disc between frames", () => {
        const s = new SliceState({ yaw: 0, distances: [10, 40, 40], claimRadius: CLAIM_RADIUS });
        const c0 = s.caches[0];
        s.update(0.016, c0.x - 4, c0.z);
        const ev = s.update(0.016, c0.x + 4, c0.z);
        assert.equal(ev.claimed, 0);
    });

    it("wins when the last cache is claimed", () => {
        const s = new SliceState({ yaw: 0, distances: [8, 8, 8] });
        for (let i = 0; i < 3; i++) {
            const c = s.caches[i];
            s.update(0.016, c.x, c.z);
        }
        assert.equal(s.state, "won");
        assert.equal(s.claimedCount, 3);
    });

    it("loses when the timer hits zero with caches left", () => {
        const s = new SliceState({ yaw: 0, roundSeconds: 1 });
        const ev = s.update(1.05, 0, 0);
        assert.equal(ev.lost, true);
        assert.equal(s.state, "lost");
        assert.equal(s.timeLeft, 0);
    });

    it("does not claim after a loss", () => {
        const s = new SliceState({ yaw: 0, distances: [5, 5, 5], roundSeconds: 0.01 });
        s.update(0.02, 0, 0);
        assert.equal(s.state, "lost");
        const ev = s.update(0.016, s.caches[0].x, s.caches[0].z);
        assert.equal(ev.claimed, -1);
        assert.equal(s.claimedCount, 0);
    });

    it("reset restores a fresh playable round", () => {
        const s = new SliceState({ yaw: 1.1, distances: [12, 14, 16] });
        s.update(10, s.caches[0].x, s.caches[0].z);
        s.reset({ yaw: 1.1, distances: [12, 14, 16] });
        assert.equal(s.state, "play");
        assert.equal(s.claimedCount, 0);
        assert.equal(s.timeLeft, s.roundSeconds);
        assert.equal(s.caches.length, 3);
    });

    it("points nearestUnclaimed at the closest live cache", () => {
        const s = new SliceState({ yaw: 0, distances: [20, 24, 28] });
        const n = s.nearestUnclaimed(0, 0);
        assert.ok(n);
        assert.equal(n.index, 0);
        assert.ok(Math.abs(n.dist - 20) < 1e-9);
        s.caches[0].claimed = true;
        const n2 = s.nearestUnclaimed(0, 0);
        assert.ok(n2);
        assert.ok(n2.index !== 0);
    });
});
