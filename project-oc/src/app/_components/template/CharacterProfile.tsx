import styles from "./CharacterProfile.module.css";
import ProfileActions from "./ProfileActions";
import ProfileCover from "./ProfileCover";
import ProfileIdentity from "./ProfileIdentity";
import ProfileFacts, {toProfileFacts} from "./ProfileFacts";
import ProfileBlocks from "./ProfileBlocks";
import Comments from "./Comments";
import ProfileLike, {type ProfileLikeView} from "./ProfileLike";
import type {IframeHeight} from "@/app/create/musicEmbed";
import {CharacterView} from "@/app/template/[uuid]/getCharacter";
import {PUBLIC_MODE_PUBLIC} from "@/app/create/r2";
import {LinkButton} from "@/components/ui/button";
import {CommentFromTemplate} from "@/app/template/[uuid]/commentMessage";

export type ProfileLayout = "h" | "v" | "s";
export type ImageFrame = "square" | "circle";

export interface TemplateCharacter {
	charName: string;
	charMessage: string;
	charProfileLayout: ProfileLayout;
	charImageFrame: ImageFrame;
	charImage: string;
	charColor: string;
	charKind: string | null;
	charAge: string | null;
	charBirthday: string | null;
	charHeight: string | null;
	charMbti: string | null;
	charBirthplace: string | null;
	charLike: string | null;
	charHate: string | null;
	charPersonality: string | null;
	charTmi: string[];
	charMusic: {href: string; embedSrc: string; height: IframeHeight} | null;
	aiUsed: boolean;
	charArtist: string | null;
	/** 프로필 제작자 이름. 제작자가 공개하지 않았으면 null이다. */
	creator: string | null;
	isOwner: boolean;
}

interface CharacterProfileProps {
	nonce: string | undefined;
	uuid: string;
	character: CharacterView;
	comments: CommentFromTemplate[] | null;
	/** 비공개 프로필은 좋아요를 받지 않아 null이다. */
	like: ProfileLikeView | null;
	/** 비공개 프로필은 공유할 수 없다. */
	shareable: boolean;
	serverNow: number;
	isOwner: boolean;
	autoplayMusic: boolean;
}

export default function CharacterProfile({nonce, uuid, character, comments, like, shareable, serverNow, isOwner, autoplayMusic}: CharacterProfileProps) {
	const layout: ProfileLayout = character.charProfileLayout;

	const alt: string = `${character.charName} 캐릭터 일러스트`;

	let cover;
	let sheet;

	const aiUsedFlag = character.aiUsed ? (
		<p className={styles.ai_disclosure} role="note">
			<strong>AI 이미지 안내</strong>

			<span>AI를 사용한 이미지입니다.</span>
		</p>
	) : null;

	const content = (
		<>
			<ProfileIdentity character={character} centered={layout === "s"} />

			<ProfileFacts character={character} />

			<ProfileBlocks character={character} autoplayMusic={autoplayMusic} />
		</>
	);

	if (layout === "h") {
		cover = <ProfileCover layout={layout} imageSrc={character.charImage} alt={alt} color={character.charColor} unoptimized={character.charPublicMode !== PUBLIC_MODE_PUBLIC} />;

		sheet = (
			<>
				{cover}

				<div className={styles.inner}>
					{aiUsedFlag}

					{content}
				</div>
			</>
		);
	} else if (layout === "v") {
		cover = <ProfileCover layout={layout} imageSrc={character.charImage} alt={alt} color={character.charColor} unoptimized={character.charPublicMode !== PUBLIC_MODE_PUBLIC} />;

		sheet = (
			<div className={styles.inner}>
				<div className={styles.hero_grid}>
					{cover}

					<div>
						{aiUsedFlag}

						{content}
					</div>
				</div>
			</div>
		);
	} else {
		cover = <ProfileCover layout={layout} imageSrc={character.charImage} alt={alt} color={character.charColor} unoptimized={character.charPublicMode !== PUBLIC_MODE_PUBLIC} />;

		sheet = (
			<div className={styles.inner}>
				{cover}

				<div className={styles.ai_disclosure_wrap}>{aiUsedFlag}</div>

				{content}
			</div>
		);
	}

	return (
		<>
			<main className={styles.main}>
				<ProfileActions
					nonce={nonce}
					uuid={uuid}
					charName={character.charName}
					charMessage={character.charMessage}
					kakaoDetail={{
						creator: character.creator,
						facts: toProfileFacts(character).map(({label, value}) => ({label, value})),
						likeCount: like === null ? null : like.count,
					}}
					shareable={shareable}
					imageSrc={character.charImage}
					isPublic={character.charPublicMode === PUBLIC_MODE_PUBLIC}
					isOwner={isOwner}
				/>

				<article className={styles.sheet}>
					{sheet}

					<div className={styles.reaction}>
						{like !== null ? <ProfileLike uuid={uuid} like={like} /> : null}

						<LinkButton href={`/template/${uuid}/card`} className={styles.card_link_button} styleType="simple">
							프로필 카드 보기
						</LinkButton>
					</div>
				</article>

				<Comments uuid={uuid} comments={comments} isOwner={like?.isOwner ?? false} isPrivate={!shareable} serverNow={serverNow} />
			</main>
		</>
	);
}
