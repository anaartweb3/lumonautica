import { useRef, useState } from "react";
import { type Act, lumonautNameError } from "./game.ts";

export function RegistrationForm({
	act,
	playable,
}: {
	act: Act;
	playable: boolean;
}) {
	const input = useRef<HTMLInputElement>(null);
	const [name, setName] = useState("");
	const [touched, setTouched] = useState(false);
	const problem = lumonautNameError(name);
	const error = touched ? problem : "";
	const suggestion = name.trim().replace(/\s+/g, "_");
	return (
		<form
			noValidate
			onSubmit={(e) => {
				e.preventDefault();
				if (problem) {
					setTouched(true);
					input.current?.focus();
					return;
				}
				if (playable) act("register", name);
			}}
		>
			<div className="name-field">
				<label htmlFor="lumonaut-name">
					Permanent Lumonaut name
					<span className="name-count" aria-hidden="true">
						{Array.from(name).length}/30
					</span>
				</label>
				<input
					ref={input}
					id="lumonaut-name"
					required
					name="username"
					value={name}
					autoCapitalize="none"
					autoCorrect="off"
					spellCheck={false}
					placeholder="First_Lumonaut"
					aria-invalid={!!error}
					aria-describedby="name-rules name-error"
					onChange={(e) => {
						setTouched(true);
						setName(e.target.value);
					}}
				/>
				<span id="name-rules">3–30 characters. Use A–Z, a–z, 0–9 or _.</span>
				<span id="name-error" aria-live="polite">
					{error}
				</span>
				{suggestion !== name && !lumonautNameError(suggestion) && (
					<button
						type="button"
						className="name-suggestion"
						onClick={() => {
							setName(suggestion);
							input.current?.focus();
						}}
					>
						Use {suggestion}
					</button>
				)}
			</div>
			<p>
				Your address, name, location and game activity will be public on-chain.
			</p>
			<button type="submit" className="primary" disabled={!playable || !!error}>
				Register Lumonaut
			</button>
		</form>
	);
}
