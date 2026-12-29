import {
	useEffectEvent,
	useEffect,
	useRef,
	useState,
	type PointerEvent as ReactPointer,
} from "react";
import {
	type Atlas,
	type Status,
	type questProgress,
	shortest,
} from "./game.ts";
import { Globe, theme } from "./Globe.tsx";
import { useSky } from "./artwork.ts";
import { Spacecraft } from "./Spacecraft.tsx";
import { Fren } from "./Fren.tsx";
import { CompletedLabel, Control, Icon } from "./Art.tsx";
const desktop = [
	[33, 44, 153],
	[18, 24, 101],
	[46, 16, 110],
	[62, 46, 125],
	[81, 23, 98],
	[80, 68, 96],
	[18, 68, 106],
	[46, 72, 114],
	[64, 16, 105],
	[92, 45, 99],
	[8, 46, 99],
];
const mobile = [
	[34, 47, 83],
	[17, 17, 57],
	[48, 15, 64],
	[61, 43, 66],
	[83, 35, 52],
	[81, 72, 50],
	[17, 70, 62],
	[49, 73, 62],
	[81, 17, 60],
	[85, 53, 54],
	[13, 35, 54],
];

const stars = Array.from({ length: 54 }, (_, i) => ({
	left: `${(i * 41.42) % 100}%`,
	top: `${(i * i * 23.93 + 12) % 100}%`,
	animationDelay: `-${(i * 2.35) % 6}s`,
	animationDuration: `${3 + (i % 5)}s`,
}));
type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const home = { x: 0, y: 0, z: 1 };
type Props = {
	preview: number | null;
	endPreview: () => void;
	moving: boolean;
	showFren: boolean;
	toggleMotion?: () => void;
	atlas: Atlas;
	progress: ReturnType<typeof questProgress>;
	startupMessage: string | null;
	status: Status | null;
	selected: number | null;
	select: (id: number) => void;
	list: () => void;
	help: () => void;
	scope: string;
};
export function Galaxy({
	preview,
	endPreview,
	moving,
	showFren,
	toggleMotion,
	atlas,
	progress,
	startupMessage,
	status,
	selected,
	select,
	list,
	help,
	scope,
}: Props) {
	const area = useRef<HTMLDivElement>(null);
	const sky = useSky();
	const [size, resize] = useState({ w: innerWidth, h: innerHeight - 76 });
	const { w, h } = size;
	const small = w <= 720 && h > w;
	const [view, setView] = useState(home);
	const [hover, setHover] = useState<number | null>(null);
	const [drag, dragging] = useState(false);
	const fingers = useRef(new Map<number, Point>());
	const moved = useRef(false);
	const current = status?.location.planet ?? 0;
	useEffect(() => {
		if (preview === null) return;
		setView(home);
		setHover(null);
	}, [preview]);
	const target = preview ?? selected ?? hover;
	const path = target === null ? [] : shortest(atlas.paths, current, target);
	const [newIds, setNew] = useState<number[]>([]);
	useEffect(() => {
		const key = `observed:${scope}`;
		const old = Number(localStorage.getItem(key) ?? desktop.length);
		setNew(atlas.planets.slice(Math.max(0, old)).map((p) => p.id));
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
	function pointer(e: ReactPointer<HTMLDivElement>) {
		const map = fingers.current;
		const q = { x: e.clientX, y: e.clientY },
			p = map.get(e.pointerId);
		if (e.type === "pointerdown") {
			if (map.size === 0) moved.current = false;
			map.set(e.pointerId, q);
			return;
		}
		if (!p) {
			if (moving && e.type === "pointermove" && e.pointerType === "mouse") {
				const rect = e.currentTarget.getBoundingClientRect();
				e.currentTarget.style.setProperty(
					"--sx",
					`${((q.x - rect.left) / w - 0.5) * -34}px`,
				);
				e.currentTarget.style.setProperty(
					"--sy",
					`${((q.y - rect.top) / h - 0.5) * -28}px`,
				);
			}
			return;
		}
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
			10 + ((i - desktop.length) % 6) * 15,
			65 + Math.floor((i - desktop.length) / 6) * 13,
			53,
		];
		const scale = small
			? Math.min(1.2, w / 390, h / 680)
			: Math.min(1.45, Math.max(0.56, w / 1350), h / 660);
		return {
			x: w / 2 + (x / 100 - 0.5) * w * view.z + view.x,
			y: h / 2 + (y / 100 - 0.5) * h * view.z + view.y,
			d: d * scale * view.z,
			quests:
				p.active && !startupMessage ? progress.planets.get(p.id) : undefined,
			p,
		};
	});

	return (
		<main
			className={`galaxy${moving ? "" : " still"}${drag ? " dragging" : ""}`}
			aria-label="Galaxy"
			onKeyDown={(e) => {
				if (e.key === "Escape") endPreview();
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
					...sky,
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
				<div
					className="stars"
					aria-hidden="true"
					style={{ translate: `${view.x * 0.08}px ${view.y * 0.08}px` }}
				>
					{stars.map((star) => (
						<i key={star.left} style={star} />
					))}
					<span className="meteor" />
					<span className="meteor second" />
				</div>
				<svg className="lines" width="100%" height="100%" aria-hidden="true">
					{pts.map(({ p, x, y }, i) =>
						pts.map((b, j) => {
							if (i >= j || !(atlas.paths[i] & (1 << j))) return null;
							const step = path.findIndex(
								(a, k) =>
									(a === i && path[k + 1] === j) ||
									(a === j && path[k + 1] === i),
							);
							return (
								<g
									key={`${p.id}-${b.p.id}`}
									className={
										step < 0 ? "" : path[step] === i ? "lit" : "lit reverse"
									}
									style={theme(pts[target ?? 0]?.p.art ?? 0)}
								>
									<line x1={x} y1={y} x2={b.x} y2={b.y} />
									{!(small && i === 0 && j === 6) && (
										<path
											d="M-4 0 0-4 4 0 0 4Z"
											style={{
												transform: `translate(${(x + b.x) / 2}px,${(y + b.y) / 2}px)`,
											}}
										/>
									)}
								</g>
							);
						}),
					)}
				</svg>
				{pts.map(({ p, x, y, d, quests }) => (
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
							(quests === "completed"
								? ", quests completed"
								: !p.id || quests
									? ", quests"
									: startupMessage
										? ""
										: ", preview")
						}
						style={{ ...theme(p.art), left: x, top: y, width: d, height: d }}
						onClick={(e) => {
							if (!moved.current || !e.detail) select(p.id);
						}}
					>
						<Globe art={p.art} diameter={d} moving={moving} />
						{[0, 3, 7].includes(p.art) && (
							<span className={`orbit moon-${p.art}`} aria-hidden="true">
								<i />
							</span>
						)}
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
								) : p.id === hover &&
									path.length > 1 &&
									selected === null &&
									preview === null ? (
									<>
										{path.length - 1} {path.length === 2 ? "hop" : "hops"} ·{" "}
										{(path.length - 1) * 5} energy
									</>
								) : startupMessage ? null : quests === "completed" ? (
									<CompletedLabel />
								) : p.id ? (
									quests ? (
										"Quest available"
									) : p.id === 6 ? (
										"Technical"
									) : p.id === 7 ? (
										"Diplomatic"
									) : (
										"Preview"
									)
								) : (
									"Home port"
								)}
							</small>
						</span>
					</button>
				))}
				<Spacecraft
					points={pts}
					paths={atlas.paths}
					moving={moving}
					preview={preview}
					current={status?.location.planet ?? null}
				/>
			</div>
			<div className="map-title">
				<h1>Stellar Galaxy</h1>
				<p>
					{atlas.planets.length} planets <b>·</b>{" "}
					{startupMessage
						? "Quests pending"
						: `${progress.active} active quests`}
				</p>
			</div>
			{toggleMotion && (
				<div className="float motion">
					<Control
						title={moving ? "Pause motion" : "Resume motion"}
						icon={moving ? "pause" : "play"}
						onClick={toggleMotion}
					/>
				</div>
			)}
			<button
				type="button"
				className="float destination"
				aria-label="Planet list"
				onClick={list}
			>
				<Icon name="list" />
				Planet list
			</button>
			{preview !== null ? (
				<div
					className="float log flight"
					style={theme(pts[preview]?.p.art ?? 0)}
				>
					<Icon name="route" size={23} />
					<span role="status">
						<small>Flight preview</small>
						<strong>{path.map((i) => pts[i].p.name).join(" → ")}</strong>
					</span>
					<Control title="End preview" icon="close" onClick={endPreview} />
				</div>
			) : (
				<button type="button" className="float log" onClick={() => select(0)}>
					<span className="log-icon">
						<Icon name={startupMessage ? "refresh" : "flag"} size={23} />
					</span>
					<span>
						<small>Mission log</small>
						<strong aria-live="polite">
							{startupMessage ??
								(progress.complete
									? "Exploration complete"
									: status?.earned.length
										? "Rewards ready"
										: status
											? "Genesis quests"
											: "Begin at Genesis")}
						</strong>
					</span>
					<Icon name="chevron" />
				</button>
			)}
			{preview === null && (
				<div className="hints">
					<span>Drag to pan</span>
					<i />
					Scroll to zoom
					<i />
					Select a planet
				</div>
			)}
			<Fren
				active={
					showFren && moving && !startupMessage && preview === null && !drag
				}
				view={view}
			/>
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
