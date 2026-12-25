import { useRef, useState } from "react";
import { Icon } from "./Art.tsx";
import {
	type Act,
	type Atlas,
	guildCapacity,
	guildDescriptionError,
	guildDescriptionLimit,
	guildFee,
	guildNameError,
} from "./game.ts";

type Props = {
	config: NonNullable<Atlas["settings"]>;
	playable: boolean;
	act: Act;
	cancel: () => void;
};

export function GuildForm({ config, playable, act, cancel }: Props) {
	const input = useRef<HTMLInputElement>(null);
	const [name, setName] = useState("");
	const [touched, setTouched] = useState(false);
	const [description, setDescription] = useState("");
	const [open, setOpen] = useState(false);
	const nameError = touched ? guildNameError(name) : "";
	const descriptionError = guildDescriptionError(description);
	const free = BigInt(config.fee) === 0n;

	return (
		<form
			className="guild-form"
			noValidate
			onSubmit={(e) => {
				e.preventDefault();
				if (guildNameError(name)) {
					setTouched(true);
					input.current?.focus();
					return;
				}
				if (playable && !descriptionError)
					act(
						"create_guild",
						name,
						description,
						open,
						config.fee,
						config.recipient,
					);
			}}
		>
			<p className="guild-capacity">
				<Icon name="Guild" />
				Up to {guildCapacity} members, including you as leader.
			</p>
			<div className="name-field">
				<label htmlFor="guild-name">
					Guild name
					<span className="name-count" aria-hidden="true">
						{Array.from(name).length}/30
					</span>
				</label>
				<input
					ref={input}
					id="guild-name"
					required
					autoComplete="off"
					autoCorrect="off"
					spellCheck={false}
					placeholder="First Guild"
					value={name}
					aria-invalid={!!nameError}
					aria-describedby="guild-name-help guild-name-error"
					onChange={(e) => {
						setTouched(true);
						setName(e.target.value);
					}}
				/>
				<span id="guild-name-help">
					3–30 characters. Use A–Z, a–z, 0–9, _ and single spaces between words.
					Names must be unique regardless of case.
				</span>
				<span className="field-error" id="guild-name-error" aria-live="polite">
					{nameError}
				</span>
			</div>
			<div className="name-field">
				<label htmlFor="guild-description">
					Description (optional)
					<span className="name-count" aria-hidden="true">
						{Array.from(description).length}/{guildDescriptionLimit}
					</span>
				</label>
				<textarea
					id="guild-description"
					rows={3}
					placeholder="What brings your crew together?"
					value={description}
					maxLength={guildDescriptionLimit}
					aria-invalid={!!descriptionError}
					aria-describedby="guild-description-help guild-description-error"
					onChange={(e) => setDescription(e.target.value)}
				/>
				<span id="guild-description-help">
					One paragraph, up to {guildDescriptionLimit} characters. Public on
					Testnet.
				</span>
				<span
					className="field-error"
					id="guild-description-error"
					aria-live="polite"
				>
					{descriptionError}
				</span>
			</div>
			<fieldset className="recruitment" aria-describedby="recruitment-help">
				<legend>Recruitment</legend>
				<div>
					<label>
						<input
							type="radio"
							name="recruitment"
							checked={!open}
							onChange={() => setOpen(false)}
						/>
						By application
					</label>
					<label>
						<input
							type="radio"
							name="recruitment"
							checked={open}
							onChange={() => setOpen(true)}
						/>
						Open
					</label>
				</div>
				<p id="recruitment-help" aria-live="polite">
					{open
						? "Players at level 2 or higher can join immediately without approval."
						: "Players can apply from level 2. You or a moderator can approve or reject each request."}
				</p>
			</fieldset>
			<div className="guild-fee">
				<strong>
					Testnet creation fee <span>{guildFee(config.fee)}</span>
				</strong>
				<p>
					{!free && "This one-time, nonrefundable fee helps discourage spam. "}
					Network fees apply separately.
				</p>
			</div>
			<div className="guild-actions">
				<button type="button" onClick={cancel}>
					Cancel
				</button>
				<button
					type="submit"
					className="primary"
					disabled={!playable || !!nameError || !!descriptionError}
				>
					Review guild creation
				</button>
			</div>
		</form>
	);
}
