// Only the prefiltered surface and fixed geometry are shared. Each canvas owns
// its frame, rotation and lifetime, even when the portrait and map use one size.
export type Projection = {
	w: number;
	pixels: Uint8ClampedArray;
	coordinates: Uint32Array;
	light: Float32Array;
	alpha: Uint8ClampedArray;
};

function bytes(p: Projection) {
	return (
		p.pixels.byteLength +
		p.coordinates.byteLength +
		p.light.byteLength +
		p.alpha.byteLength
	);
}

export function createProjectionCache(byteLimit: number) {
	const recent = new Map<string, Projection>();
	let used = 0;
	return (art: number, size: number, build: () => Projection | undefined) => {
		const key = `${art}/${size}`;
		const hit = recent.get(key);
		if (hit) {
			recent.delete(key);
			recent.set(key, hit);
			return hit;
		}
		const projection = build();
		if (!projection) return;
		const cost = bytes(projection);
		if (cost > byteLimit) return projection;
		// Map iteration starts with the least recently used projection.
		for (const [oldKey, old] of recent) {
			if (used + cost <= byteLimit) break;
			recent.delete(oldKey);
			used -= bytes(old);
		}
		recent.set(key, projection);
		used += cost;
		return projection;
	};
}
