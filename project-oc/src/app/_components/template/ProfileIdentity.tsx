import styles from "./ProfileIdentity.module.css";
import type {TemplateCharacter} from "./CharacterProfile";

interface ProfileIdentityProps {
	character: Pick<TemplateCharacter, "charName" | "charMessage" | "charArtist" | "creator">;
	centered?: boolean;
}

export default function ProfileIdentity({character, centered = false}: ProfileIdentityProps) {
	const {charArtist, creator} = character;

	return (
		<header className={`${styles.identity} ${centered ? styles.centered : ""}`}>
			<p className={styles.eyebrow}>Character profile</p>

			<h1>{character.charName}</h1>

			<p>{character.charMessage}</p>

			{charArtist !== null || creator !== null ? (
				<div className={styles.credit}>
					{charArtist !== null ? <p>그린 이: {charArtist}</p> : null}

					{creator !== null ? <p>프로필 제작자: {creator}</p> : null}
				</div>
			) : null}
		</header>
	);
}
