import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./fren.css";

const greetings = [
	"Hey, fren!",
	"I come in peas.",
	"Nice ship!",
	"See you in orbit!",
	"Got any moon cheese?",
];
const visitMs = 5200;

// Keep the clock here so a visit never re-renders the planet canvases.
export function Fren({
	active,
	view,
}: {
	active: boolean;
	view: { x: number; y: number; z: number };
}) {
	const [visit, setVisit] = useState<number | null>(null);
	const next = useRef(0);
	const due = useRef(0);
	useEffect(() => {
		if (!active) {
			setVisit(null);
			return;
		}
		let timer: number;
		function rest() {
			clearTimeout(timer);
			setVisit(null);
			if (document.hidden) return;
			// Give the player a few quiet seconds after a pan or closing a panel.
			const delay = Math.max(4200, due.current - performance.now());
			timer = window.setTimeout(() => {
				setVisit(next.current++);
				due.current =
					performance.now() + visitMs + 45000 + Math.random() * 40000;
				timer = window.setTimeout(rest, visitMs);
			}, delay);
		}
		rest();
		document.addEventListener("visibilitychange", rest);
		window.addEventListener("resize", rest);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", rest);
			window.removeEventListener("resize", rest);
		};
	}, [active, view]);

	if (!active || visit === null) return null;
	return <Visit visit={visit} />;
}

function Visit({ visit }: { visit: number }) {
	const perch = useRef<HTMLDivElement>(null);
	const greeting = visit % 2 === 0 && greetings[(visit / 2) % greetings.length];
	const wave = visit % 4 === 0 || visit % 4 === 3;
	// Take a single snapshot at arrival. Never measure in an animation loop.
	useLayoutEffect(() => {
		const el = perch.current;
		const map = el?.parentElement;
		const tools = map?.querySelector(".tools")?.getBoundingClientRect();
		if (!el || !map || !tools) return;
		const area = map.getBoundingClientRect();
		const { width, height } = el.getBoundingClientRect();
		const obstacles = Array.from(
			map.querySelectorAll(
				".world, .label, .craft, .map-title, .float, .hints",
			),
			(item) => item.getBoundingClientRect(),
		).filter((r) => r.width);
		const clear = (x: number, y: number, w: number, h: number) =>
			obstacles.every(
				(r) =>
					r.left >= x + w || r.right <= x || r.top >= y + h || r.bottom <= y,
			);
		const vertical = tools.height > tools.width;
		const right = vertical
			? tools.left - 10
			: Math.min(tools.right + 18, area.right - 12);
		const bottom = vertical ? area.bottom : tools.top;
		const left = right - width;
		const dock = clear(left, bottom - height - 4, width, height + 4);
		// On crowded maps, or for a silent peek, find a gap along the left edge.
		if (!dock || !greeting) {
			for (let y = area.top + 112; y + width < area.bottom; y += 8) {
				if (!clear(area.left, y - 4, height + 4, width + 8)) continue;
				el.classList.add("fren-side");
				el.style.top = `${y - area.top}px`;
				return;
			}
			if (!dock) {
				el.hidden = true;
				return;
			}
		}
		const bubble = el.querySelector<HTMLElement>(".fren-bubble");
		if (bubble) {
			const w = bubble.offsetWidth + 10;
			const h = bubble.offsetHeight + 10;
			if (!clear(left - w, bottom - h, w, h)) {
				if (clear(right - w, bottom - height - h, w, h))
					el.classList.add("fren-overhead");
				else bubble.hidden = true;
			}
		}
		el.style.right = `${area.right - right}px`;
		el.style.bottom = `${area.bottom - bottom}px`;
	}, [greeting]);
	return (
		<div className="fren" ref={perch} aria-hidden="true">
			{greeting && <span className="fren-bubble">{greeting}</span>}
			<div className="fren-perch">
				<svg viewBox="0 0 196 156" className={wave ? "fren-wave" : "fren-peek"}>
					<title>Fren</title>
					<defs>
						<radialGradient id="fren-skin" cx=".38" cy=".24" r=".79">
							<stop stopColor="#d8ff87" />
							<stop offset=".46" stopColor="#8af875" />
							<stop offset=".82" stopColor="#41dc92" />
							<stop offset="1" stopColor="#1caa96" />
						</radialGradient>
						<radialGradient id="fren-eye" cx=".46" cy=".36" r=".69">
							<stop stopColor="#050928" />
							<stop offset=".58" stopColor="#101437" />
							<stop offset=".84" stopColor="#423e98" />
							<stop offset="1" stopColor="#74eaff" />
						</radialGradient>
						<linearGradient id="fren-suit" x2="0" y2="1">
							<stop stopColor="#fff" />
							<stop offset=".55" stopColor="#d2e1ff" />
							<stop offset="1" stopColor="#7585df" />
						</linearGradient>
						<path id="fren-star" d="M0-8Q1-1 7 0 1 1 0 8-1 1-7 0-1-1 0-8" />
					</defs>

					{/* Flight suit and star pin */}
					<g stroke="#191d47" strokeWidth="3">
						<path fill="url(#fren-suit)" d="M32 169Q34 116 89 116T146 169Z" />
						<path
							fill="#5547bb"
							d="M49 120Q89 131 129 120L122 137Q89 151 56 137Z"
						/>
						<circle cx="89" cy="151" r="13" fill="#7460e5" />
					</g>
					<use href="#fren-star" x="89" y="151" fill="white" />

					<g className="fren-head">
						{[false, true].map((flip) => (
							<g
								key={String(flip)}
								transform={flip ? "translate(178 0) scale(-1 1)" : undefined}
							>
								<g className="fren-antenna">
									<path
										d="M68 44Q67 27 52 17"
										fill="none"
										stroke="#52db91"
										strokeWidth="6"
									/>
									<circle
										cx="50"
										cy="16"
										r="9"
										fill="url(#fren-skin)"
										stroke="#d5ffa9"
										strokeWidth="1.5"
									/>
									<ellipse cx="48" cy="13" rx="3" ry="2" fill="white" />
								</g>
								<path
									d="M36 77Q20 77 9 67Q10 100 39 100"
									fill="#57e590"
									stroke="#a0ffc4"
									strokeWidth="2"
								/>
								<path d="M34 84L17 78Q23 92 37 94" fill="#19a989" />
							</g>
						))}
						<path
							d="M89 32C50 32 28 54 28 85C28 115 61 133 89 133S150 115 150 85C150 54 128 32 89 32Z"
							fill="url(#fren-skin)"
							stroke="#aaffca"
							strokeWidth="2.5"
						/>
						<path d="M41 63Q54 36 93 37Q58 40 41 63" fill="#efffc0" />
						<g fill="#46c47c">
							<circle cx="89" cy="50" r="3.5" />
							<circle cx="80" cy="53" r="2" />
							<circle cx="98" cy="53" r="2" />
						</g>
						{[61, 117].map((x) => (
							<g
								key={x}
								transform={`translate(${x} 85) rotate(${x < 89 ? -12 : 12})`}
							>
								<ellipse cy="21" rx="10" ry="4.5" fill="#ffb098" />
								<g className="fren-eye">
									<ellipse
										rx="18"
										ry="21"
										fill="url(#fren-eye)"
										stroke="#102443"
										strokeWidth="2"
									/>
									<path d="M-14-6Q-9-24 9-14Q-6-15-14-6" fill="#978aff" />
									<ellipse cx="-5" cy="-7" rx="5.6" ry="6.3" fill="white" />
									<use href="#fren-star" x="7" y="5" fill="#c6fcff" />
									<circle cx="-8" cy="10" r="2" fill="#90dbff" />
								</g>
							</g>
						))}
						<path
							d="M79 107Q89 112 99 107C98 123 80 123 79 107Z"
							fill="#261941"
							stroke="#261941"
							strokeWidth="2.5"
							strokeLinejoin="round"
						/>
						<path d="M83 115Q89 111 95 115Q89 122 83 115" fill="#ff819d" />
					</g>

					{/* Fingers curled over the controls */}
					<g fill="url(#fren-skin)" stroke="#146566" strokeWidth="1.7">
						<rect x="22" y="142" width="13" height="24" rx="6.5" />
						<rect x="44" y="142" width="13" height="24" rx="6.5" />
						<rect x="32" y="138" width="15" height="26" rx="7.5" />
					</g>
					{wave && (
						<g className="fren-arm">
							<path
								d="M121 175Q124 143 149 126L177 133Q170 161 151 176"
								fill="url(#fren-suit)"
								stroke="#242751"
								strokeWidth="3"
							/>
							<path
								d="M145 132C121 115 139 98 145 111L144 92C144 83 155 83 156 92L158 103L163 83C166 74 177 77 175 87L170 105L180 95C187 89 195 99 188 106L173 126L170 141Z"
								fill="url(#fren-skin)"
								stroke="#1b665f"
								strokeWidth="2.5"
								strokeLinejoin="round"
							/>
							<path
								d="M145 111Q157 112 155 122"
								stroke="#2cac78"
								strokeWidth="3"
								strokeLinecap="round"
								fill="none"
							/>
							<rect
								x="138"
								y="126"
								width="39"
								height="13"
								rx="6.5"
								transform="rotate(18 157 133)"
								fill="#8f7aff"
								stroke="#2b2863"
								strokeWidth="3"
							/>
						</g>
					)}
					<g fill="#cbffac" className="fren-sparks">
						<use href="#fren-star" x="19" y="47" />
						<use href="#fren-star" x="158" y="24" />
						<circle cx="172" cy="34" r="2.5" />
					</g>
				</svg>
			</div>
		</div>
	);
}
