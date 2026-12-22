"use client";

import styles from "./ProfileCardFooter.module.css";
import {applyLikeFormat} from "@/app/_components/template/likeCountFormat";
import {useSession} from "next-auth/react";
import {useRouter} from "next/navigation";
import {useRef, useState, useTransition} from "react";
import {ProfileLikeView} from "../template/ProfileLike";
import useConfirm from "@/hooks/useConfirm";
import type {UseImageDataURL} from "@/hooks/useImageDataURL";
import {useScrollLock} from "@/hooks/useScrollLock";
import {setCharacterLike} from "@/app/template/[uuid]/characterLike";
import {RETRY_LATER_MESSAGE} from "@/app/retryMessage";
import {ActionButton, LinkButton} from "@/components/ui/button";
import ProfileCardCapture from "./ProfileCardCapture";
import CardDownloadDialog from "./CardDownloadDialog";
import {DEFAULT_CARD_DOWNLOAD_OPTION, loadCardDownloadOption, saveCardDownloadOption, type CardDownloadOption} from "./cardDownloadOption";
import {CardCharacter, toCharFileName} from "./cardCharacter";
import {toPng} from "html-to-image";

interface ProfileCardFooterProps {
	uuid: string;
	/** 비공개 프로필은 좋아요와 링크 복사를 그리지 않는다. */
	shareable: boolean;
	like: ProfileLikeView | null;
	character: CardCharacter;
	imageDataURL: UseImageDataURL;
}

interface Message {
	status: "normal" | "success" | "error";
	value: string;
}

export default function ProfileCardFooter({uuid, shareable, like, character, imageDataURL}: ProfileCardFooterProps) {
	const {start, component} = useConfirm({confirmLabel: "로그인", cancelLabel: "닫기", blockHooks: false});

	const session = useSession();
	const router = useRouter();

	const [isPending, startTransition] = useTransition();

	const [scrollLock, setScrollLock] = useState<boolean>(false);

	const [count, setCount] = useState<number>(like?.count ?? 0);
	const [liked, setLiked] = useState<boolean>(like?.liked ?? false);
	const [isSending, setIsSending] = useState<boolean>(false);
	const [isDownloading, setIsDownloading] = useState<boolean>(false);

	const [message, setMessage] = useState<Message>({
		status: "normal",
		value: "",
	});

	const [downloadOpen, setDownloadOpen] = useState<boolean>(false);
	const [downloadOption, setDownloadOption] = useState<CardDownloadOption>(DEFAULT_CARD_DOWNLOAD_OPTION);

	const captureRef = useRef<HTMLDivElement>(null);

	const hasArtist: boolean = character.charArtist !== null;
	const hasCreator: boolean = character.creator !== null;

	/* 이름을 뺄 수 있는 건 프로필 제작자뿐이다. 체크박스를 누를 때마다 화면 밖 저장용 카드가 바로 바뀌므로
	   다운로드를 누른 시점에는 고른 대로 그려져 있다. 화면에 보이는 카드는 그대로 둔다. */
	const captureCharacter: CardCharacter = character.isOwner
		? {...character, charArtist: downloadOption.artist ? character.charArtist : null, creator: downloadOption.creator ? character.creator : null}
		: character;

	useScrollLock(scrollLock);

	const sendLike = async () => {
		if (!session.data) {
			setScrollLock(true);
			setIsSending(true);

			const result = await start("로그인이 필요해요", "좋아요는 로그인한 뒤에 누를 수 있어요.");

			setScrollLock(false);
			setIsSending(false);

			if (result) {
				router.push(`/login?link=template&uuid=${uuid}`);
			}

			return;
		}

		startTransition(async () => {
			try {
				setMessage({
					status: "normal",
					value: "",
				});

				const result = await setCharacterLike(uuid);

				if (result.success) {
					startTransition(() => {
						setCount(result.count);
						setLiked(result.result === "insert");
					});

					setMessage({
						status: "normal",
						value: "",
					});
				} else {
					throw new Error(result.reason);
				}
			} catch (err) {
				const reason: string = err instanceof Error ? err.message : "";

				switch (reason) {
					case "not-logged-in":
						setMessage({
							status: "error",
							value: "로그인이 풀렸어요. 다시 로그인한 뒤 눌러 주세요.",
						});
						break;

					case "character-not-found":
					case "fk-error":
						setMessage({
							status: "error",
							value: "프로필을 찾을 수 없어요. 삭제됐거나 비공개로 바뀌었을 수 있어요.",
						});
						break;

					case "attempt-self-like":
						setMessage({
							status: "error",
							value: "내 프로필에는 좋아요를 누를 수 없어요.",
						});
						break;

					case "db-error":
						setMessage({
							status: "error",
							value: `좋아요를 ${liked ? "취소하지" : "보내지"} 못했어요. 잠시 후 다시 눌러 주세요.`,
						});
						break;

					case "not-a-uuid":
						setMessage({
							status: "error",
							value: "프로필 주소가 올바르지 않아요. 링크를 다시 확인해 주세요.",
						});
						break;

					case "attempt-try-twice":
					case "no-delete-row":
						/* 처리는 됐지만 개수를 다시 세지 못한 경우라 화면이 실제 상태와 다를 수 있다. */
						setMessage({
							status: "error",
							value: "좋아요 상태를 확인하지 못했어요. 새로고침해 주세요.",
						});
						break;

					default:
						/* 서버 액션 요청 자체가 실패한 경우(네트워크 끊김, 429 등). 사유 문자열이 아니라 오류 메시지가 들어온다. */
						setMessage({
							status: "error",
							value: `좋아요를 ${liked ? "취소하지" : "보내지"} 못했어요. ${RETRY_LATER_MESSAGE}`,
						});
				}
			}
		});
	};

	const copyLink = async () => {
		try {
			setMessage({
				status: "normal",
				value: "링크를 복사하는 중이에요. 조금만 기다려 주세요.",
			});

			const link: string = `${location.origin}/template/${uuid}/card`;

			await navigator.clipboard.writeText(link);

			setMessage({
				status: "success",
				value: "링크가 복사되었어요. 원하는 곳에 붙여 넣으면 돼요.",
			});
		} catch {
			setMessage({
				status: "error",
				value: "링크 복사에 실패했어요. 클립보드 권한을 허용한 뒤, 다시 시도해 주세요.",
			});
		}
	};

	const saveAsPNG = async () => {
		try {
			setIsDownloading(true);
			setMessage({
				status: "normal",
				value: "PNG로 변환 중이에요. 조금만 기다려 주세요.",
			});

			const captureTag: HTMLDivElement | null = captureRef.current;

			if (captureTag === null) {
				throw new Error("프로필 카드를 불러오지 못했어요. 다시 시도해 주세요.");
			} else if (imageDataURL.status !== "success" || imageDataURL.url === null) {
				throw new Error("캐릭터 이미지를 불러오지 못했어요. 새로고침 후 시도해 주세요.");
			}

			const captureURL: string = await toPng(captureTag, {
				cacheBust: false,
				pixelRatio: 1.5,
			});

			const anchorTag: HTMLAnchorElement = document.createElement("a");

			anchorTag.href = captureURL;
			anchorTag.download = toCharFileName(character.charName);

			anchorTag.click();

			setMessage({
				status: "success",
				value: "프로필 카드를 다운로드하고 있어요.",
			});
		} catch (err) {
			if (err instanceof Error) {
				setMessage({
					status: "error",
					value: err.message,
				});
			}
		} finally {
			setIsDownloading(false);
		}
	};

	const optionChange = (name: keyof CardDownloadOption, value: boolean) => {
		setDownloadOption((prev) => ({...prev, [name]: value}));
	};

	const downloadStart = () => {
		/* 고를 이름이 없으면 모달을 띄울 이유가 없어 바로 저장한다. */
		if (!character.isOwner || (!hasArtist && !hasCreator)) {
			saveAsPNG();

			return;
		}

		/* 저장하지 않고 닫은 선택은 남기지 않는다. 열 때마다 마지막으로 다운로드한 선택에서 시작한다. */
		setDownloadOption(loadCardDownloadOption());
		setDownloadOpen(true);
	};

	const downloadWithOption = () => {
		saveCardDownloadOption(downloadOption);
		setDownloadOpen(false);
		saveAsPNG();
	};

	let likeComponent;

	if (shareable && like !== null && !like.isOwner) {
		likeComponent = (
			<>
				<button type="button" className={`${styles.like} ${styles.button}`} disabled={isSending || isPending} aria-pressed={liked} onClick={sendLike}>
					<i className={liked ? "bi bi-heart-fill" : "bi bi-heart"} aria-hidden="true"></i>

					<span>좋아요</span>

					<strong>{applyLikeFormat(count)}</strong>
				</button>

				{component}
			</>
		);
	} else if (shareable && like?.isOwner) {
		likeComponent = (
			<>
				<div className={`${styles.like} ${styles.owner}`}>
					<i className="bi bi-heart-fill" aria-hidden="true"></i>

					<span>좋아요</span>

					<strong>{applyLikeFormat(count)}</strong>
				</div>
			</>
		);
	}

	return (
		<>
			<footer className={styles.footer}>
				<div className={styles.note}>
					<p>{shareable ? "카드는 1920 x 1080 PNG로 저장돼요." : "비공개 프로필이라 좋아요와 링크 공유가 없어요. 저장한 카드는 직접 보관해 주세요."}</p>

					{message.value || imageDataURL.message ? (
						<p
							className={`${styles.message} ${imageDataURL.message && message.status === "error" ? styles.error : styles[message.status]}`}
							role={message.status === "error" || imageDataURL.message ? "alert" : undefined}
						>
							{message.value || imageDataURL.message}
						</p>
					) : null}
				</div>

				<div className={styles.actions}>
					{likeComponent}

					{shareable ? (
						<ActionButton className={styles.ui_button} onClick={copyLink}>
							<i className="bi bi-link-45deg" aria-hidden="true"></i>
							링크 복사
						</ActionButton>
					) : null}

					<LinkButton href={`/template/${uuid}`} styleType="simple" className={styles.ui_button}>
						전체 프로필
					</LinkButton>

					<ActionButton
						styleType="attention"
						className={styles.ui_button}
						disabled={isDownloading || imageDataURL.status !== "success"}
						onClick={downloadStart}
						ariaHasPopup={character.isOwner && (hasArtist || hasCreator) ? "dialog" : undefined}
					>
						<i className="bi bi-download" aria-hidden="true"></i>
						PNG 저장
					</ActionButton>
				</div>
			</footer>

			<CardDownloadDialog
				open={downloadOpen}
				onClose={() => setDownloadOpen(false)}
				option={downloadOption}
				optionChange={optionChange}
				hasArtist={hasArtist}
				hasCreator={hasCreator}
				onDownload={downloadWithOption}
			/>

			{imageDataURL.status === "success" ? <ProfileCardCapture captureRef={captureRef} character={captureCharacter} imageDataURL={imageDataURL} /> : null}
		</>
	);
}
