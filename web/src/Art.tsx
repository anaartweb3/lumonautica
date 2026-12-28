import type { ReactNode } from "react";
const paths = {
	warning:
		"M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3ZM12 9v4.5M12 17h.01",
	play: "M6 4v16l13-8Z",
	pause: "M8 5v14m8-14v14",
	Galaxy:
		"M15 12a3 3 0 1 1-3-3c5 0 7 3 6 7s-7 7-13 3M5 19C0 13 3 5 9 4m0 0c6-3 13 2 12 9",
	Guild: "M12 2 3 6v6q0 6 9 10 9-4 9-10V6ZM12 7l-4 5 4 4 4-4Z",
	crown: "M3 6l5 4 4-7 4 7 5-4-2 10H5L3 6Zm3 14h12",
	Leaderboard:
		"M7 3h10v7a5 5 0 0 1-10 0ZM7 5H3c0 6 2 7 4 7m10-7h4c0 6-2 7-4 7m-5 3v6m-5 0h10",
	Profile: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0",
	visitors:
		"M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21a7 6 0 0 1 14 0M16 4a4 4 0 0 1 0 8m2 3a6 6 0 0 1 4 6",
	wallet:
		"M20 9V7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h15v-5M21 11h-5a2 2 0 0 0 0 4h5Z",
	list: "M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1",
	close: "M6 6l12 12M6 18 18 6",
	plus: "M12 4v16M4 12h16",
	minus: "M4 12h16",
	focus: "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM1 12h6m10 0h6M12 1v6m0 10v6",
	arrow: "M4 12h16m-6-6 6 6-6 6",
	chevron: "m9 6 6 6-6 6",
	more: "M5 12h.01M12 12h.01M19 12h.01",
	back: "M20 12H4m6-6-6 6 6 6",
	energy: "m14 2-11 12h8l-1 8 11-13h-8Z",
	flag: "M5 22V4q4-3 8-1t7 0v11q-3 2-7 0t-8 0",
	star: "M12 1l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z",
	help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.2",
	pin: "M12 22S4 15 4 10a8 8 0 0 1 16 0c0 5-8 12-8 12ZM15 10a3 3 0 1 0-6 0 3 3 0 0 0 6 0",
	external: "M13 4h7v7m0-7L10 14m0-9H4v15h15v-6",
	lock: "M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3",
	check: "M3 12l6 6L21 5",
	orbit:
		"M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM5 11Q-3 18 3 18C12 18 28 5 21 6h-3",
	route: "M3 19h12a3.5 3.5 0 1 0 0-7H9a3.5 3.5 0 1 1 0-7h12m-4-3 4 3-4 3",
	refresh: "M4 5v6h6M4 11a8 8 0 1 1 2 7",
};
export type IconName = keyof typeof paths;
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
	return (
		<svg
			aria-hidden="true"
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.75"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d={paths[name]} />
		</svg>
	);
}
export function CompletedLabel() {
	return (
		<span className="completed-label">
			<Icon name="check" size={13} />
			Completed
		</span>
	);
}
export function Control({
	title,
	icon,
	onClick,
	children,
	disabled = false,
}: {
	title: string;
	icon: IconName;
	onClick: () => void;
	children?: ReactNode;
	disabled?: boolean;
}) {
	return (
		<button
			type="button"
			className="control"
			disabled={disabled}
			title={title}
			aria-label={title}
			onClick={onClick}
		>
			<Icon name={icon} size={20} />
			{children}
		</button>
	);
}
export function Ship() {
	return (
		<svg viewBox="-45 -60 90 140" aria-hidden="true" className="ship">
			<defs>
				<linearGradient id="hull">
					<stop stopColor="#5c6e9a" />
					<stop offset=".45" stopColor="#ffffff" />
					<stop offset=".55" stopColor="#eef5ff" />
					<stop offset="1" stopColor="#7885c7" />
				</linearGradient>
				<linearGradient id="burn" x2="0" y2="1">
					<stop stopColor="#fff" />
					<stop offset=".25" stopColor="#67f6ff" />
					<stop offset="1" stopColor="#7773ff" stopOpacity="0" />
				</linearGradient>
			</defs>
			<path
				className="exhaust"
				d="M-7 25 0 77 7 25M-23 23l4 24 4-24M15 23l4 24 4-24"
				fill="url(#burn)"
			/>
			<path
				d="M-12 -10 -40 25 -40 31 -8 19 0 24 8 19 40 31 40 25 12-10Z"
				fill="url(#hull)"
			/>
			<path d="M-21 -10 -24 23h10ZM21-10 24 23H14Z" fill="#7770ce" />
			<path
				d="M0-57C-6-42-14 3-11 18L-6 28H6L11 18C14 3 6-42 0-57"
				fill="url(#hull)"
			/>
			<path d="M0-36 -6-5 0-9 6-5Z" fill="#1e3467" />
			<path d="M0-31 -3-12 0-15 3-12Z" fill="#68dfff" />
			<path d="M-8 15 0 5 8 15 6 25H-6Z" fill="#4a5184" />
		</svg>
	);
}
export function Avatar({ seed }: { seed: string }) {
	const n = Array.from(`v1${seed}`).reduce(
		(a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0,
		2166136261,
	);
	return (
		<svg
			className="avatar"
			aria-hidden="true"
			viewBox="0 0 8 8"
			style={{ background: `hsl(${n % 360} 55% 22%)` }}
		>
			{Array.from({ length: 18 }, (_, i) =>
				(n >> i) & 1 ? (
					<path
						fill={`hsl(${((n % 360) + 40) % 360} 92% 78%)`}
						key={i.toString()}
						d={`M${1 + (i % 3)} ${1 + Math.floor(i / 3)}h1v1h-1zM${6 - (i % 3)} ${1 + Math.floor(i / 3)}h1v1h-1z`}
					/>
				) : null,
			)}
		</svg>
	);
}
