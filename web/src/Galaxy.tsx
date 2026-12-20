import {
	useEffectEvent,
	useEffect,
	useRef,
	useState,
	type PointerEvent as ReactPointer,
} from "react";
import { type Atlas, type Status, shortest } from "./game.ts";
import { Control, Icon, Ship } from "./Art.tsx";
const desktop = [
	[32, 51, 150],
	[15, 26, 93],
	[48, 19, 108],
	[64, 48, 120],
	[84, 25, 82],
	[77, 76, 88],
];
const mobile = [
	[28, 42, 90],
	[20, 18, 55],
	[72, 16, 63],
	[72, 53, 69],
	[82, 34, 48],
	[38, 72, 54],
];
type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const home = { x: 0, y: 0, z: 1 };
type Props = {
	atlas: Atlas;
	status: Status | null;
	selected: number | null;
	select: (id: number) => void;
	list: () => void;
	help: () => void;
	scope: string;
};
export function Galaxy({
	atlas,
	status,
	selected,
	select,
	list,
	help,
	scope,
}: Props) {
	const area = useRef<HTMLDivElement>(null);
	const [size, resize] = useState({ w: innerWidth, h: innerHeight - 76 });
	const { w, h } = size;
	const small = w < 720;
	const [view, setView] = useState(home);
	const [hover, setHover] = useState<number | null>(null);
	const [drag, dragging] = useState(false);
	const fingers = useRef(new Map<number, Point>());
	const moved = useRef(false);
	const current = status?.location.planet ?? 0;
	const previous = useRef<number | null>(null);
	const [waypoint, moveShip] = useState<number | null>(null);
	const paths = atlas.paths;
	const confirmed = status?.location.planet ?? null;
	useEffect(() => {
		const origin = previous.current;
		previous.current = confirmed;
		moveShip(null);
		if (
			origin === null ||
			confirmed === null ||
			origin === confirmed ||
			matchMedia("(prefers-reduced-motion: reduce)").matches
		)
			return;
		const stops = shortest(paths, origin, confirmed).slice(1);
		const timers = stops.map((id, i) =>
			setTimeout(() => moveShip(id), i * 640),
		);
		return () => {
			for (const t of timers) clearTimeout(t);
		};
	}, [confirmed, paths]);
	const target = selected ?? hover;
	const path = target === null ? [] : shortest(atlas.paths, current, target);
	const [newIds, setNew] = useState<number[]>([]);
	useEffect(() => {
		const key = `observed:${scope}`;
		const old = Number(localStorage.getItem(key) ?? 6);
		setNew(atlas.planets.slice(Math.max(6, old)).map((p) => p.id));
		localStorage.setItem(key, String(atlas.planets.length));
	}, [atlas.planets, scope]);
	function clamp(p: typeof home) {
		return {
			x: Math.min(w * p.z * 0.68, Math.max(-w * p.z * 0.68, p.x)),
			y: Math.min(h * p.z * 0.68, Math.max(-h * p.z * 0.68, p.y)),
			z: p.z,
		};
	}
	function zoom(factor: number, x = 0, y = 0) {
		setView((v) => {
			const z = Math.max(0.65, Math.min(3, v.z * factor));
			return clamp({
				x: x - ((x - v.x) * z) / v.z,
				y: y - ((y - v.y) * z) / v.z,
				z,
			});
		});
	}
	const scrollMap = useEffectEvent((ev: WheelEvent) =>
		zoom(
			Math.exp(-ev.deltaY * 0.0015),
			ev.clientX - w / 2,
			ev.clientY - (area.current?.getBoundingClientRect().top ?? 0) - h / 2,
		),
	);
	useEffect(() => {
		const el = area.current;
		if (!el) return;
		const obs = new ResizeObserver(() =>
			resize({ w: el.clientWidth, h: el.clientHeight }),
		);
		obs.observe(el);
		function wheel(ev: WheelEvent) {
			ev.preventDefault();
			scrollMap(ev);
		}
		el.addEventListener("wheel", wheel, { passive: false });
		return () => {
			obs.disconnect();
			el.removeEventListener("wheel", wheel);
		};
	}, []);
	function pointer(e: ReactPointer) {
		const map = fingers.current;
		const q = { x: e.clientX, y: e.clientY },
			p = map.get(e.pointerId);
		if (e.type === "pointerdown") {
			if (map.size === 0) moved.current = false;
			map.set(e.pointerId, q);
			return;
		}
		if (!p) return;
		if (e.type !== "pointermove") {
			map.delete(e.pointerId);
			if (!map.size) dragging(false);
			return;
		}
		if (!moved.current && distance(p, q) < 5) return;
		moved.current = true;
		dragging(true);
		e.currentTarget.setPointerCapture(e.pointerId);
		const other = [...map.values()].find((t) => t !== p);
		if (other) {
			zoom(distance(q, other) / Math.max(1, distance(p, other)));
		} else
			setView((v) => clamp({ ...v, x: v.x + q.x - p.x, y: v.y + q.y - p.y }));
		map.set(e.pointerId, q);
	}
	const pts = atlas.planets.map((p, i) => {
		const [x, y, d] = (small ? mobile : desktop)[i] ?? [
			10 + ((i - 6) % 6) * 15,
			65 + Math.floor((i - 6) / 6) * 13,
			53,
		];
		const scale = small
			? Math.min(1.2, w / 390, h / 680)
			: Math.max(0.63, Math.min(1.45, w / 1350, h / 780));
		return {
			x: w / 2 + (x / 100 - 0.5) * w * view.z + view.x,
			y: h / 2 + (y / 100 - 0.5) * h * view.z + view.y,
			d: d * scale * view.z,
			p,
		};
	});
	const focus = pts[waypoint ?? current];
	const active = atlas.quests.filter((q) => q.active).length;
	const remaining = status
		? atlas.quests.filter(
				(q) => q.active && !status.claimed.some((a) => a.rule.id === q.id),
			).length
		: active;
	return (
		<main
			className={`galaxy${drag ? " dragging" : ""}`}
			aria-label="Galaxy"
			onKeyDown={(e) => {
				if (e.key === "+" || e.key === "=") zoom(1.25);
				if (e.key === "-") zoom(0.8);
				if (e.key === "Home") setView(home);
				const shift = (
					{
						ArrowUp: [0, 50],
						ArrowDown: [0, -50],
						ArrowLeft: [50, 0],
						ArrowRight: [-50, 0],
					} as Record<string, number[]>
				)[e.key];
				if (shift) {
					e.preventDefault();
					setView((v) => clamp({ ...v, x: v.x + shift[0], y: v.y + shift[1] }));
				}
			}}
		>
			<div
				className="sky"
				style={{
					transform: `translate(${view.x * 0.03}px,${view.y * 0.03}px) scale(${1 + view.z * 0.035})`,
				}}
			/>
			<div
				className="field"
				ref={area}
				onPointerDown={pointer}
				onPointerMove={pointer}
				onPointerUp={pointer}
				onPointerCancel={pointer}
				onPointerLeave={(e) => {
					if (!e.currentTarget.hasPointerCapture(e.pointerId)) pointer(e);
				}}
			>
				<svg className="lines" width="100%" height="100%" aria-hidden="true">
					{pts.map(({ p, x, y }, i) =>
						pts.map((b, j) => {
							if (i >= j || !(atlas.paths[i] & (1 << j))) return null;
							const lit = path.some(
								(a, k) =>
									(a === i && path[k + 1] === j) ||
									(a === j && path[k + 1] === i),
							);
							return (
								<g key={`${p.id}-${b.p.id}`} className={lit ? "lit" : ""}>
									<line x1={x} y1={y} x2={b.x} y2={b.y} />
									<path
										d="M-4 0 0-4 4 0 0 4Z"
										style={{
											transform: `translate(${(x + b.x) / 2}px,${(y + b.y) / 2}px)`,
										}}
									/>
								</g>
							);
						}),
					)}
				</svg>
				{pts.map(({ p, x, y, d }) => (
					<button
						type="button"
						key={p.id}
						onFocus={(e) => {
							if (e.currentTarget.matches(":focus-visible")) {
								setHover(p.id);
								if (x < 50 || x > w - 50 || y < 50 || y > h - 100)
									setView((v) => ({
										...v,
										x: v.x + w / 2 - x,
										y: v.y + h / 2 - y,
									}));
							}
						}}
						onBlur={() => setHover(null)}
						onMouseEnter={() => setHover(p.id)}
						onMouseLeave={() => setHover(null)}
						className={`world${p.id === current ? " current" : ""}${newIds.includes(p.id) ? " reveal" : ""}${target === p.id ? " target" : ""}`}
						aria-label={
							p.name +
							(p.id === current
								? status
									? ", current location"
									: ", starting planet"
								: "") +
							(p.id ? ", preview" : ", quests")
						}
						style={{ left: x, top: y, width: d, height: d }}
						onClick={(e) => {
							if (!moved.current || !e.detail) select(p.id);
						}}
					>
						<img
							className="texture"
							src={`/world-${p.art}.webp`}
							alt=""
							draggable="false"
						/>
						<span className="reticle" />
						<span className="label">
							{p.name}
							<small>
								{p.id === current ? (
									<>
										<Icon name="pin" size={12} />
										{status ? "You are here" : "Start here"}
									</>
								) : !p.active ? (
									"Inactive"
								) : p.id ? (
									"Preview"
								) : (
									"Home port"
								)}
							</small>
						</span>
					</button>
				))}
				{focus && (
					<div
						className="craft"
						style={{
							left: focus.x + focus.d * 0.65,
							top: focus.y - focus.d * 0.5,
							width: Math.max(27, focus.d * 0.34),
						}}
					>
						<Ship />
					</div>
				)}
			</div>
			<div className="map-title">
				<h1>Stellar Galaxy</h1>
				<p>
					{atlas.planets.length} planets <b>·</b> {active} active quests
				</p>
			</div>
			<button type="button" className="float destination" onClick={list}>
				<Icon name="list" />
				Planet list
			</button>
			<button type="button" className="float log" onClick={() => select(0)}>
				<span className="log-icon">
					<Icon name="flag" size={23} />
				</span>
				<span>
					<small>Mission log</small>
					<strong>
						{remaining === 0
							? "Exploration complete"
							: status?.earned.length
								? "Claim your XP"
								: status
									? "Genesis quests"
									: "Begin at Genesis"}
					</strong>
				</span>
				<Icon name="chevron" />
			</button>
			<div className="hints">
				<span>Drag to pan</span>
				<i />
				Scroll to zoom
				<i />
				Select a planet
			</div>
			<div className="float tools">
				<Control
					title="Zoom out"
					icon="minus"
					disabled={view.z <= 0.65}
					onClick={() => zoom(0.8)}
				/>
				<output>{Math.round(view.z * 100)}%</output>
				<Control
					title="Zoom in"
					icon="plus"
					disabled={view.z >= 3}
					onClick={() => zoom(1.25)}
				/>
				<Control
					title="Recenter map"
					icon="focus"
					onClick={() => setView(home)}
				/>
			</div>
			<div className="float guide">
				<Control title="How to play" icon="help" onClick={help} />
			</div>
		</main>
	);
}
