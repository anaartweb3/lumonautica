import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTexture } from "./artwork.ts";
import { createProjectionCache } from "./projectionCache.ts";

// Art slots are permanent, even when a planet's display name is edited.
const worlds = [
	["#80e5ff", -0.24, 76],
	["#c39aff", -0.24, 65],
	["#72f590", -0.32, 48],
	["#ff91c8", -0.24, 56],
	["#84ffee", -0.24, 63],
	["#ff9b69", 0.39, 43],
	["#66caff", 0.21, 86],
	["#ffda80", -0.24, 71],
	["#60f3ed", -0.48, 58],
	["#91fff4", 0.27, 73],
	["#ffac59", -0.62, 42],
] as const;
const posterRows = Math.ceil(worlds.length / 3);
export const theme = (art: number) =>
	({
		"--accent": worlds[art]?.[0] ?? "#b8a2ff",
	}) as CSSProperties;

// Zoom and opening the planet panel often alternate between the same sizes.
const projectionFor = createProjectionCache(16 * 1024 * 1024);

// Match the tilted axes and fixed light in tools/atlas.cpp.
function project(source: HTMLImageElement, art: number, size: number) {
	const map = document.createElement("canvas");
	// Prefilter small planets to avoid shimmering as fine details rotate.
	const w = Math.min(source.naturalWidth, size * 2);
	const h = w / 2;
	map.width = w;
	map.height = h;
	const input = map.getContext("2d");
	if (!input || !w || !h) return;
	input.imageSmoothingQuality = "high";
	input.drawImage(source, 0, 0, w, h);
	const pixels = input.getImageData(0, 0, w, h).data;
	const alpha = new Uint8ClampedArray(size * size);
	const coordinates = new Uint32Array(size * size);
	const light = new Float32Array(size * size);
	const [, slope] = worlds[art];
	const axis = Math.hypot(1, slope);
	for (let i = 0; i < coordinates.length; i++) {
		const x = (2 * ((i % size) + 0.5)) / size - 1,
			y = (2 * (Math.floor(i / size) + 0.5)) / size - 1;
		const r2 = x * x + y * y;
		if (r2 >= 1) continue;
		const z = Math.sqrt(1 - r2);
		const u = (x + y * slope) / axis,
			v = (y - x * slope) / axis;
		const column = Math.round(w * (0.5 + Math.atan2(u, z) / (2 * Math.PI)));
		const row = Math.min(h - 1, Math.round(h * (0.5 + Math.asin(v) / Math.PI)));
		coordinates[i] = row * w + column;
		const shadow = Math.hypot(u - 0.04, (v + 0.27 * z) * 4.6);
		const ring =
			(art === 2 || art === 5) && v < 0 && shadow > 1.18 && shadow < 1.9;
		const sun = Math.max(0, 0.13 - 0.68 * x - 0.55 * y + 0.43 * z);
		light[i] = 0.09 + Math.min(1, sun) ** 0.66 * (ring ? 0.495 : 0.99);
		// Leave the illuminated atmospheric rim of the poster visible.
		alpha[i] = 255 * Math.min(1, z * z * 9);
	}
	return { w, pixels, coordinates, light, alpha };
}

function renderer(
	canvas: HTMLCanvasElement,
	source: HTMLImageElement,
	art: number,
) {
	const context = canvas.getContext("2d");
	if (!context) return;
	const size = canvas.width;
	const projection = projectionFor(art, size, () => project(source, art, size));
	if (!projection) return;
	const { w, pixels, coordinates, light, alpha } = projection;
	const period = worlds[art][2];
	const frame = context.createImageData(size, size);
	const out = frame.data;
	for (let i = 0; i < alpha.length; i++) out[i * 4 + 3] = alpha[i];
	return (time: number) => {
		const shift = w + (time * w) / (period * 1000),
			offset = Math.floor(shift) % w,
			frac = shift % 1;
		for (let i = 0; i < coordinates.length; i++) {
			const k = light[i];
			if (!k) continue;
			const pos = coordinates[i],
				col = ((pos % w) + offset) % w;
			const a = (pos - (pos % w) + col) * 4,
				b = col === w - 1 ? a + 4 - w * 4 : a + 4;
			for (let j = 0; j < 3; j++)
				out[i * 4 + j] =
					(pixels[a + j] * (1 - frac) + pixels[b + j] * frac) * k +
					(j === 2 ? 16 : 4);
		}
		context.putImageData(frame, 0, 0);
	};
}

export function Globe({
	art,
	diameter,
	moving,
	interactive = false,
}: {
	art: number;
	diameter: number;
	moving: boolean;
	interactive?: boolean;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const angle = useRef(0);
	const turn = useRef(0);
	const repaint = useRef<(() => void) | null>(null);
	const [turned, setTurned] = useState(false);
	const live = moving || turned;
	const sheet = useTexture("/first-worlds.webp", "high");
	// Each cell in the three-column sheet contains a 200px planet, rings included.
	// Only fetch the large poster when useful or when the sheet failed.
	const large = useTexture(
		sheet === null || (sheet && diameter * window.devicePixelRatio > 200)
			? `/world-${art}.webp`
			: null,
	);
	const ringed = art === 2 || art === 5;
	const animate = live && !!(sheet || large);
	const surface = useTexture(animate ? `/surface-${art}.webp` : null);
	const rings = useTexture(animate && ringed ? `/rings-${art}.webp` : null);
	// Bound work even when zoomed, and avoid reprojecting on every wheel tick.
	const size = diameter > 145 ? 288 : diameter > 78 ? 192 : 128;
	useEffect(() => {
		const node = canvas.current;
		if (!node || !surface || (ringed && !rings) || !worlds[art]) return;
		node.width = size;
		node.height = size;
		let draw: ReturnType<typeof renderer>;
		try {
			draw = renderer(node, surface, art);
		} catch {
			// A browser may restrict canvas readback. Keep the complete poster.
			return;
		}
		if (!draw) return;
		let visible = false,
			handle = 0,
			last = 0;
		function paint() {
			draw?.(angle.current + turn.current);
		}
		function tick(now: number) {
			if (!last || now - last >= 48) {
				if (last) angle.current += Math.min(100, now - last);
				last = now;
				paint();
			}
			handle = requestAnimationFrame(tick);
		}
		function update() {
			cancelAnimationFrame(handle);
			last = 0;
			if (visible && draw && moving && !document.hidden)
				handle = requestAnimationFrame(tick);
		}
		const observer = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
			update();
		});
		observer.observe(node);
		document.addEventListener("visibilitychange", update);
		repaint.current = paint;
		paint();
		node.dataset.painted = "true";
		return () => {
			delete node.dataset.painted;
			repaint.current = null;
			cancelAnimationFrame(handle);
			observer.disconnect();
			document.removeEventListener("visibilitychange", update);
		};
	}, [art, moving, size, surface, ringed, rings]);
	return (
		<>
			<span className="globe" aria-hidden="true" data-art={art}>
				{large ? (
					<img className="texture" src={large.src} alt="" draggable="false" />
				) : sheet ? (
					<span
						className="poster"
						style={{
							backgroundImage: `url("${sheet.src}")`,
							backgroundSize: `300% ${posterRows * 100}%`,
							backgroundPosition: `${(art % 3) * 50}% ${(Math.floor(art / 3) * 100) / (posterRows - 1)}%`,
						}}
					/>
				) : (
					<span className="planet-fallback" />
				)}
				{live && (
					<>
						<canvas ref={canvas} />
						{rings && (
							<img
								className="texture rings"
								src={rings.src}
								alt=""
								draggable="false"
							/>
						)}
					</>
				)}
			</span>
			{interactive && (
				<label className="rotation">
					<input
						aria-label="Rotate planet"
						type="range"
						min={-180}
						max={180}
						defaultValue={0}
						step={2}
						onChange={(event) => {
							turn.current =
								(event.currentTarget.valueAsNumber / 360) *
								worlds[art][2] *
								1000;
							setTurned(true);
							repaint.current?.();
						}}
					/>
					<span>↔ Drag to rotate</span>
				</label>
			)}
		</>
	);
}
