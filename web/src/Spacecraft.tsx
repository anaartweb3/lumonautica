import { useLayoutEffect, useRef, useState } from "react";
import { Ship } from "./Art.tsx";
import { shortest } from "./game.ts";

type Point = { x: number; y: number; d: number };
type Props = {
	points: Point[];
	paths: number[];
	current: number | null;
	preview: number | null;
	moving: boolean;
};
function dock(p: Point) {
	return { x: p.x + p.d * 0.65, y: p.y - p.d * 0.5 };
}
// Approach the lane from orbit, then peel off towards the next docking point.
function position(a: Point, b: Point, t: number) {
	const start = dock(a),
		end = dock(b);
	const along = (x: number, y: number, u: number, v: number) =>
		(1 - t) ** 3 * x + 3 * t * (1 - t) * ((1 - t) * u + t * v) + t ** 3 * y;
	return {
		x: along(start.x, end.x, a.x * 0.68 + b.x * 0.32, b.x * 0.68 + a.x * 0.32),
		y: along(start.y, end.y, a.y * 0.68 + b.y * 0.32, b.y * 0.68 + a.y * 0.32),
	};
}
export function Spacecraft({ points, paths, current, preview, moving }: Props) {
	const previous = useRef(current);
	const [leg, setLeg] = useState<{ a: number; b: number; t: number } | null>(
		null,
	);
	const graph = paths.join(",");
	useLayoutEffect(() => {
		const start = preview === null ? previous.current : (current ?? 0);
		const end = preview ?? current;
		previous.current = current;
		setLeg(null);
		if (start === null || end === null || start === end || !moving) return;
		const stops = shortest(graph.split(",").map(Number), start, end);
		if (stops.length < 2) return;
		let frame = 0,
			last = 0,
			elapsed = -420;
		function tick(now: number) {
			if (last) elapsed += Math.min(70, now - last);
			last = now;
			const step = Math.max(0, elapsed) / 1550,
				i = Math.floor(step);
			if (i + 1 >= stops.length) {
				setLeg(null);
				return;
			}
			const t = Math.min(1, (step - i) * 1.13);
			setLeg({ a: stops[i], b: stops[i + 1], t: t * t * (3 - 2 * t) });
			frame = requestAnimationFrame(tick);
		}
		setLeg({ a: stops[0], b: stops[1], t: 0 });
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [current, preview, moving, graph]);
	const a = points[leg?.a ?? preview ?? current ?? 0];
	const b = leg ? points[leg.b] : a;
	if (!a || !b) return null;
	const t = leg?.t ?? 0;
	const location = leg ? position(a, b, t) : dock(a);
	const next = position(a, b, t + 0.001);
	const heading =
		leg && t < 1
			? 90 +
				(Math.atan2(next.y - location.y, next.x - location.x) * 180) / Math.PI
			: 38;
	return (
		<div
			className={`craft${leg ? " flying" : ""}`}
			aria-hidden="true"
			style={{
				left: location.x,
				top: location.y,
				width: Math.max(26, (a.d + (b.d - a.d) * t) * 0.32),
			}}
		>
			<div className="heading" style={{ transform: `rotate(${heading}deg)` }}>
				<Ship />
			</div>
		</div>
	);
}
