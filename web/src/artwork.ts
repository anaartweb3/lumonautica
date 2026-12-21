import { useCallback, useSyncExternalStore, type CSSProperties } from "react";

// Map, portrait and list share the same finite set of local textures. Never put
// a partially downloaded WebP on screen. Undefined is pending, null is failed.
type Texture = HTMLImageElement | null;
const decoded = new Map<string, Texture>();
const loading = new Map<string, Promise<void>>();

function request(src: string, priority: "low" | "high") {
	const pending = loading.get(src);
	if (pending) return pending;
	const image = new Image();
	image.fetchPriority = priority;
	image.src = src;
	const task = image
		.decode()
		.then(
			() => {
				decoded.set(src, image);
			},
			() => {
				decoded.set(src, null);
			},
		)
		.finally(() => loading.delete(src));
	loading.set(src, task);
	return task;
}

export function useTexture(
	src: string | null,
	priority: "low" | "high" = "low",
) {
	const subscribe = useCallback(
		(refresh: () => void) => {
			let active = true;
			if (src && !decoded.has(src)) {
				void request(src, priority).then(() => {
					if (active) refresh();
				});
			}
			return () => {
				active = false;
			};
		},
		[src, priority],
	);
	return useSyncExternalStore(subscribe, () =>
		src ? decoded.get(src) : undefined,
	);
}

export function useSky() {
	const first = useTexture("/first-sky.webp", "high");
	const full = useTexture(first === undefined ? null : "/deep-sky.webp");
	const sky = full || first;
	return sky ? ({ "--sky": `url("${sky.src}")` } as CSSProperties) : {};
}
