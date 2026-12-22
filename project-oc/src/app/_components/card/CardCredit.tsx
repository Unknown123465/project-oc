import styles from "./ProfileCard.module.css";
import type {CardCharacter} from "./cardCharacter";

interface CardCreditProps {
	character: Pick<CardCharacter, "charArtist" | "creator">;
}

/** 카드 왼쪽 아래의 그린 이와 프로필 제작자. 오른쪽 아래의 사이트 이름과 같은 줄에 놓인다. */
export default function CardCredit({character}: CardCreditProps) {
	const {charArtist, creator} = character;

	if (!charArtist?.trim() && !creator?.trim()) {
		return null;
	}

	return (
		<div className={styles.credit}>
			{charArtist?.trim() ? <p>그린 이: {charArtist}</p> : null}

			{creator?.trim() ? <p>프로필 제작자: {creator}</p> : null}
		</div>
	);
}
